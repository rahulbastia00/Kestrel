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
        invitations = Invitation.objects.for_organization(request.organization_id).order_by("-created_at", "-pk")
        page = self.paginate_queryset(invitations)
        return self.get_paginated_response(InvitationSerializer(page, many=True).data)

    def post(self, request):
        serializer = InviteBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            _lock_super_admin(request)
            group_id = serializer.validated_data.get("group_id")
            if group_id and not Group.objects.for_organization(request.organization_id).filter(pk=group_id).exists():
                raise ValidationError({"group_id": "Group does not exist in this organization."})
            results = []
            for email in serializer.validated_data["emails"]:
                results.append(self._invite(request, email, group_id))
        return Response({"results": results}, status=status.HTTP_200_OK)

    def _invite(self, request, email, group_id):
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
                    group_id=group_id,
                    expires_at=expires_at,
                )
                invite_query = urlencode({
                    "invitation_id": invitation.pk,
                    "organization_id": invitation.organization_id,
                    "token": token,
                })
                invite_url = f"{settings.APP_BASE_URL}/invite?{invite_query}"
                delivery = enqueue_email(
                    idempotency_key=f"invite:{invitation.pk}:{email}",
                    recipient=email,
                    subject="You are invited to Kestrel",
                    html=f"<p>You have been invited to join an organization.</p><p><a href=\"{invite_url}\">Accept invitation</a></p>",
                    organization=invitation.organization,
                    request_id=getattr(request, "correlation_id", None),
                )
                AuditLog.objects.create(actor=request.user, org=invitation.organization, action="invitation.created",
                    target_type="Invitation", target_id=str(invitation.pk), request_id=getattr(request, "correlation_id", None))
            return {"email": email, "status": "QUEUED", "invitation_id": str(invitation.pk), "delivery_status": delivery.status}
        except IntegrityError:
            existing = Invitation.objects.for_organization(request.organization_id).filter(
                email=email, status=Invitation.Status.PENDING,
            ).first()
            return {"email": email, "status": "ALREADY_INVITED", "invitation_id": str(existing.pk) if existing else None}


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
            if invitation.group_id:
                membership.groups.add(invitation.group_id)
            invitation.status = Invitation.Status.ACCEPTED
            invitation.accepted_at = timezone.now()
            invitation.save(update_fields=["status", "accepted_at", "updated_at"])
            from organizations.models import OnboardingProfile
            OnboardingProfile.objects.get_or_create(organization=organization, user=request.user)
            AuditLog.objects.create(actor=request.user, org=organization, action="invitation.accepted",
                target_type="Invitation", target_id=str(invitation.pk), request_id=getattr(request, "correlation_id", None))
        return Response({"organization_id": str(organization.pk), "membership_id": str(membership.pk)}, status=201 if created else 200)
