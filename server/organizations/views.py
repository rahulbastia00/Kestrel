import secrets
from datetime import timedelta
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.authentication import SignedBearerAuthentication
from core.models import AuditLog
from notifications.outbox import enqueue_email
from organizations.models import Group, Invitation, Membership, Organization
from organizations.permissions import HasOrganizationTenant
from organizations.serializers import (
    AcceptInvitationSerializer, GroupSerializer, InvitationSerializer,
    InviteBatchSerializer, MembershipRoleSerializer, MembershipSerializer,
)


def _lock_super_admin(request):
    organization = Organization.objects.select_for_update().get(pk=request.organization_id)
    actor_membership = Membership.objects.for_organization(organization.pk).select_for_update().filter(
        pk=request.membership.pk, user_id=request.user.pk,
        role=Membership.Role.SUPER_ADMIN, status=Membership.Status.ACTIVE,
    ).first()
    if actor_membership is None:
        raise PermissionDenied()
    request.membership = actor_membership
    return organization


def _enqueue_invite_email(request, invitation, token):
    invite_query = urlencode({
        "invitation_id": invitation.pk,
        "organization_id": invitation.organization_id,
        "token": token,
    })
    invite_url = f"{settings.APP_BASE_URL}/invite?{invite_query}"
    delivery_key = f"invite:{invitation.pk}:{invitation.email}"
    if invitation.resend_count:
        delivery_key = f"{delivery_key}:resend:{invitation.resend_count}"
    return enqueue_email(
        idempotency_key=delivery_key,
        recipient=invitation.email,
        subject="You are invited to Kestrel",
        html=f"<p>You have been invited to join an organization.</p><p><a href=\"{invite_url}\">Accept invitation</a></p>",
        organization=invitation.organization,
        request_id=getattr(request, "correlation_id", None),
    )


class OrganizationView(APIView):
    authentication_classes = [SignedBearerAuthentication]
    permission_classes = [IsAuthenticated, HasOrganizationTenant]

    def paginate_queryset(self, queryset):
        from rest_framework.pagination import PageNumberPagination
        pager = PageNumberPagination()
        pager.page_size = 25
        self._pager = pager
        return pager.paginate_queryset(queryset, self.request, view=self)

    def get_paginated_response(self, data):
        return self._pager.get_paginated_response(data)


class GroupListCreateView(OrganizationView):
    def get(self, request):
        groups = Group.objects.for_organization(request.organization_id).order_by("name")
        page = self.paginate_queryset(groups)
        return self.get_paginated_response(GroupSerializer(page, many=True).data)

    def post(self, request):
        serializer = GroupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            organization = _lock_super_admin(request)
            if Group.objects.for_organization(organization.pk).filter(name=serializer.validated_data["name"]).exists():
                raise ValidationError({"name": "A group with this name already exists."})
            group = serializer.save(organization=organization)
            AuditLog.objects.create(actor=request.user, org=organization, action="group.created",
                target_type="Group", target_id=str(group.pk), request_id=getattr(request, "correlation_id", None))
        return Response(GroupSerializer(group).data, status=status.HTTP_201_CREATED)


class InvitationListCreateView(OrganizationView):
    def get(self, request):
        invitations = Invitation.objects.for_organization(request.organization_id).prefetch_related("groups").order_by("-created_at", "-pk")
        page = self.paginate_queryset(invitations)
        return self.get_paginated_response(InvitationSerializer(page, many=True).data)

    def post(self, request):
        serializer = InviteBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            organization = _lock_super_admin(request)
            group_ids = serializer.validated_data["group_ids"]
            groups = list(Group.objects.for_organization(organization.pk).filter(pk__in=group_ids))
            if len(groups) != len(group_ids):
                raise ValidationError({"group_ids": "One or more groups do not exist in this organization."})
            results = []
            for email in serializer.validated_data["emails"]:
                results.append(self._invite(request, email, groups))
        return Response({"results": results}, status=status.HTTP_200_OK)

    def _invite(self, request, email, groups):
        token = secrets.token_urlsafe(32)
        expires_at = timezone.now() + timedelta(days=7)
        try:
            with transaction.atomic():
                expired = Invitation.objects.select_for_update().filter(
                    organization_id=request.organization_id, email=email,
                    status=Invitation.Status.PENDING, expires_at__lte=timezone.now(),
                )
                expired.update(status=Invitation.Status.EXPIRED, updated_at=timezone.now())
                invitation = Invitation.objects.create(
                    organization_id=request.organization_id,
                    email=email,
                    token_hash=make_password(token),
                    created_by=request.membership,
                    expires_at=expires_at,
                )
                invitation.groups.set(groups)
                delivery = _enqueue_invite_email(request, invitation, token)
                AuditLog.objects.create(actor=request.user, org=invitation.organization, action="invitation.created",
                    target_type="Invitation", target_id=str(invitation.pk), request_id=getattr(request, "correlation_id", None))
            return {"email": email, "status": "QUEUED", "invitation_id": str(invitation.pk), "delivery_status": delivery.status}
        except IntegrityError:
            existing = Invitation.objects.for_organization(request.organization_id).filter(
                email=email, status=Invitation.Status.PENDING,
            ).first()
            return {"email": email, "status": "ALREADY_INVITED", "invitation_id": str(existing.pk) if existing else None}


class InvitationResendView(OrganizationView):
    def post(self, request, invitation_id):
        with transaction.atomic():
            organization = _lock_super_admin(request)
            invitation = (
                Invitation.objects.for_organization(organization.pk)
                .select_for_update()
                .prefetch_related("groups")
                .filter(pk=invitation_id)
                .first()
            )
            if invitation is None:
                return Response({"detail": "Invitation not found."}, status=404)
            if invitation.status in (Invitation.Status.ACCEPTED, Invitation.Status.REVOKED):
                raise ValidationError({"detail": "Only pending or expired invitations can be resent."})
            token = secrets.token_urlsafe(32)
            invitation.token_hash = make_password(token)
            invitation.expires_at = timezone.now() + timedelta(days=7)
            invitation.status = Invitation.Status.PENDING
            invitation.resend_count += 1
            try:
                with transaction.atomic():
                    invitation.save(update_fields=[
                        "token_hash", "expires_at", "status", "resend_count", "updated_at",
                    ])
            except IntegrityError:
                raise ValidationError(
                    {"detail": "A pending invitation already exists for this email."}
                ) from None
            delivery = _enqueue_invite_email(request, invitation, token)
            AuditLog.objects.create(actor=request.user, org=organization, action="invitation.resent",
                target_type="Invitation", target_id=str(invitation.pk), request_id=getattr(request, "correlation_id", None))
        data = InvitationSerializer(invitation).data
        data["delivery_status"] = delivery.status
        return Response(data, status=status.HTTP_200_OK)


class InvitationRevokeView(OrganizationView):
    def post(self, request, invitation_id):
        from notifications.models import EmailDelivery
        with transaction.atomic():
            organization = _lock_super_admin(request)
            invitation = (
                Invitation.objects.for_organization(organization.pk)
                .select_for_update()
                .prefetch_related("groups")
                .filter(pk=invitation_id)
                .first()
            )
            if invitation is None:
                return Response({"detail": "Invitation not found."}, status=404)
            if invitation.status == Invitation.Status.ACCEPTED:
                raise ValidationError({"detail": "Accepted invitations cannot be revoked."})
            if invitation.status != Invitation.Status.REVOKED:
                invitation.status = Invitation.Status.REVOKED
                invitation.save(update_fields=["status", "updated_at"])
                EmailDelivery.objects.for_organization(organization.pk).filter(
                    idempotency_key__startswith=f"invite:{invitation.pk}:",
                    status=EmailDelivery.Status.PENDING,
                ).update(status=EmailDelivery.Status.FAILED, last_error_code="invitation_revoked")
                AuditLog.objects.create(actor=request.user, org=organization, action="invitation.revoked",
                    target_type="Invitation", target_id=str(invitation.pk), request_id=getattr(request, "correlation_id", None))
        return Response(InvitationSerializer(invitation).data, status=status.HTTP_200_OK)


class MembershipRoleView(OrganizationView):
    def patch(self, request, membership_id):
        serializer = MembershipRoleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            organization = _lock_super_admin(request)
            membership = Membership.objects.for_organization(organization.pk).select_for_update().filter(pk=membership_id).first()
            if membership is None:
                return Response({"detail": "Membership not found."}, status=404)
            role = serializer.validated_data["role"]
            if membership.role == Membership.Role.SUPER_ADMIN and role != Membership.Role.SUPER_ADMIN:
                count = Membership.objects.for_organization(organization.pk).filter(
                    role=Membership.Role.SUPER_ADMIN, status=Membership.Status.ACTIVE,
                ).count()
                if count <= 1:
                    raise ValidationError({"role": "An organization must retain an active super admin."})
            membership.role = role
            membership.save(update_fields=["role", "updated_at"])
            AuditLog.objects.create(actor=request.user, org=organization, action="membership.role_changed",
                target_type="Membership", target_id=str(membership.pk), request_id=getattr(request, "correlation_id", None))
        return Response({"id": str(membership.pk), "role": membership.role})


class MembershipListView(OrganizationView):
    def get(self, request):
        memberships = Membership.objects.for_organization(request.organization_id).select_related("user").prefetch_related("groups").order_by("created_at", "pk")
        page = self.paginate_queryset(memberships)
        return self.get_paginated_response(MembershipSerializer(page, many=True).data)


class AcceptInvitationView(APIView):
    authentication_classes = [SignedBearerAuthentication]
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AcceptInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        with transaction.atomic():
            invitation = Invitation.objects.select_for_update().filter(
                pk=values["invitation_id"], organization_id=values["organization_id"],
                email=request.user.email.lower(), status=Invitation.Status.PENDING,
                expires_at__gt=timezone.now(),
            ).first()
            if invitation is None or not check_password(values["invite_token"], invitation.token_hash):
                raise ValidationError({"invitation": "Invalid or expired invitation."})
            organization = Organization.objects.select_for_update().get(pk=invitation.organization_id)
            membership, created = Membership.objects.get_or_create(
                organization=organization, user=request.user, defaults={"role": Membership.Role.MEMBER},
            )
            invitation_groups = list(invitation.groups.all())
            if invitation_groups:
                membership.groups.add(*invitation_groups)
            invitation.status = Invitation.Status.ACCEPTED
            invitation.accepted_at = timezone.now()
            invitation.save(update_fields=["status", "accepted_at", "updated_at"])
            from organizations.models import OnboardingProfile
            OnboardingProfile.objects.get_or_create(organization=organization, user=request.user)
            AuditLog.objects.create(actor=request.user, org=organization, action="invitation.accepted",
                target_type="Invitation", target_id=str(invitation.pk), request_id=getattr(request, "correlation_id", None))
        return Response({"organization_id": str(organization.pk), "membership_id": str(membership.pk)}, status=201 if created else 200)
