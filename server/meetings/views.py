from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.authentication import SignedBearerAuthentication
from core.models import AuditLog
from meetings.models import Meeting, RoomLifecycleJob
from meetings.serializers import (
    GuestRoomTokenSerializer,
    MeetingCreateSerializer,
    MeetingInviteSerializer,
    MeetingRescheduleSerializer,
    MeetingSerializer,
)
from meetings.services import (
    create_meeting,
    invite_meeting_participants,
    mint_guest_room_token,
    mint_member_room_token,
)
from organizations.models import Membership, Organization
from organizations.permissions import HasOrganizationTenant


class MeetingTenantView(APIView):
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


class MeetingListCreateView(MeetingTenantView):
    def get(self, request):
        meetings = Meeting.objects.for_organization(request.organization_id).order_by("-starts_at", "-pk")
        page = self.paginate_queryset(meetings)
        return self.get_paginated_response(MeetingSerializer(page, many=True).data)

    def post(self, request):
        serializer = MeetingCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        meeting, guest_links = create_meeting(request, values=serializer.validated_data)
        return Response({
            **MeetingSerializer(meeting).data,
            "guest_capabilities": guest_links,
        }, status=status.HTTP_201_CREATED)


class MeetingDetailView(MeetingTenantView):
    def get(self, request, meeting_id):
        meeting = Meeting.objects.for_organization(request.organization_id).filter(pk=meeting_id).first()
        if meeting is None:
            return Response({"detail": "Meeting not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(MeetingSerializer(meeting).data)

    def post(self, request, meeting_id):
        meeting = Meeting.objects.for_organization(request.organization_id).filter(pk=meeting_id).first()
        if meeting is None:
            return Response({"detail": "Meeting not found."}, status=status.HTTP_404_NOT_FOUND)
        if meeting.created_by_id != request.user.pk and not Membership.objects.for_organization(
            request.organization_id,
        ).filter(
            user_id=request.user.pk,
            role=Membership.Role.SUPER_ADMIN,
            status=Membership.Status.ACTIVE,
        ).exists():
            raise PermissionDenied()
        serializer = MeetingInviteSerializer(
            data=request.data,
            context={"request": request, "meeting": meeting},
        )
        serializer.is_valid(raise_exception=True)
        meeting, guest_links = invite_meeting_participants(
            request,
            meeting=meeting,
            values=serializer.validated_data,
        )
        return Response({
            **MeetingSerializer(meeting).data,
            "guest_capabilities": guest_links,
        }, status=status.HTTP_201_CREATED)

    def patch(self, request, meeting_id):
        serializer = MeetingRescheduleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            organization = Organization.objects.select_for_update().filter(pk=request.organization_id).first()
            meeting = Meeting.objects.for_organization(request.organization_id).select_for_update().filter(
                pk=meeting_id,
            ).first()
            if organization is None or meeting is None:
                return Response({"detail": "Meeting not found."}, status=status.HTTP_404_NOT_FOUND)
            membership = Membership.objects.for_organization(organization.pk).select_for_update().filter(
                user_id=request.user.pk, status=Membership.Status.ACTIVE,
            ).first()
            if membership is None or (
                meeting.created_by_id != request.user.pk and membership.role != Membership.Role.SUPER_ADMIN
            ):
                raise PermissionDenied()
            if meeting.status != Meeting.Status.SCHEDULED:
                return Response(
                    {"detail": "Only scheduled meetings can be rescheduled."},
                    status=status.HTTP_409_CONFLICT,
                )
            job = RoomLifecycleJob.objects.for_organization(organization.pk).select_for_update().filter(
                meeting=meeting, action=RoomLifecycleJob.Action.CREATE_ROOM,
            ).first()
            if job is None or job.status != RoomLifecycleJob.Status.PENDING:
                return Response(
                    {"detail": "The room has started provisioning and can no longer be rescheduled."},
                    status=status.HTTP_409_CONFLICT,
                )
            meeting.starts_at = serializer.validated_data["starts_at"]
            meeting.ends_at = serializer.validated_data["ends_at"]
            meeting.save(update_fields=["starts_at", "ends_at", "updated_at"])
            job.available_at = meeting.starts_at
            job.save(update_fields=["available_at", "updated_at"])
            AuditLog.objects.create(
                actor=request.user,
                org=organization,
                action="meeting.rescheduled",
                target_type="Meeting",
                target_id=str(meeting.pk),
                request_id=getattr(request, "correlation_id", None),
            )
        return Response(MeetingSerializer(meeting).data)


class MeetingCancelView(MeetingTenantView):
    def post(self, request, meeting_id):
        with transaction.atomic():
            organization = Organization.objects.select_for_update().filter(pk=request.organization_id).first()
            meeting = Meeting.objects.for_organization(request.organization_id).select_for_update().filter(pk=meeting_id).first()
            if organization is None or meeting is None:
                return Response({"detail": "Meeting not found."}, status=status.HTTP_404_NOT_FOUND)
            membership = Membership.objects.for_organization(organization.pk).select_for_update().filter(
                user_id=request.user.pk, status=Membership.Status.ACTIVE,
            ).first()
            if membership is None or (meeting.created_by_id != request.user.pk and membership.role != Membership.Role.SUPER_ADMIN):
                raise PermissionDenied()
            previous_status = meeting.status
            if meeting.status not in {Meeting.Status.CANCELED, Meeting.Status.ENDED}:
                meeting.status = Meeting.Status.CANCELED
                meeting.save(update_fields=["status", "updated_at"])
                RoomLifecycleJob.objects.for_organization(organization.pk).filter(
                    meeting=meeting,
                    action=RoomLifecycleJob.Action.CREATE_ROOM,
                    status=RoomLifecycleJob.Status.PENDING,
                ).update(status=RoomLifecycleJob.Status.FAILED, last_error_code="meeting_canceled", updated_at=timezone.now())
                if previous_status in {Meeting.Status.READY, Meeting.Status.ACTIVE}:
                    RoomLifecycleJob.objects.get_or_create(
                        organization=organization,
                        meeting=meeting,
                        action=RoomLifecycleJob.Action.DELETE_ROOM,
                        defaults={
                            "idempotency_key": f"meeting:{meeting.pk}:delete-room",
                            "available_at": timezone.now(),
                        },
                    )
                AuditLog.objects.create(actor=request.user, org=organization, action="meeting.canceled",
                    target_type="Meeting", target_id=str(meeting.pk), request_id=getattr(request, "correlation_id", None))
        return Response(MeetingSerializer(meeting).data)


class MemberRoomTokenView(MeetingTenantView):
    def post(self, request, meeting_id):
        token, server_url, expires_in = mint_member_room_token(
            organization_id=request.organization_id,
            meeting_id=meeting_id,
            user=request.user,
        )
        return Response({"token": token, "url": server_url, "expires_in": expires_in})


class GuestRoomTokenView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = GuestRoomTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token, server_url, expires_in = mint_guest_room_token(
            organization_id=serializer.validated_data["organization_id"],
            capability_id=serializer.validated_data["capability_id"],
            raw_token=serializer.validated_data["token"],
        )
        return Response({"token": token, "url": server_url, "expires_in": expires_in})
