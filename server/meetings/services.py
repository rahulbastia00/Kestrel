import secrets
from html import escape
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError

from core.models import AuditLog
from meetings.models import (
    Meeting, MeetingGuestCapability, MeetingParticipantSnapshot, RoomLifecycleJob,
)
from notifications.outbox import enqueue_email
from organizations.models import Membership, Organization, OnboardingProfile


class LiveKitNotConfigured(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "LiveKit token signing is not configured."
    default_code = "livekit_not_configured"


@transaction.atomic
def create_meeting(request, *, values):
    organization = Organization.objects.select_for_update().filter(pk=request.organization_id).first()
    if organization is None:
        raise NotFound("Organization not found.")
    host_membership = Membership.objects.for_organization(organization.pk).select_for_update().filter(
        pk=request.membership.pk, user_id=request.user.pk, status=Membership.Status.ACTIVE,
    ).first()
    if host_membership is None:
        raise PermissionDenied()

    meeting_type = values["meeting_type"]
    starts_at = values["starts_at"]
    ends_at = values["ends_at"]
    initial_status = Meeting.Status.PROVISIONING if meeting_type == Meeting.Type.INSTANT else Meeting.Status.SCHEDULED
    meeting = Meeting.objects.create(
        organization=organization,
        created_by=request.user,
        meeting_type=meeting_type,
        status=initial_status,
        allow_guests=values["allow_guests"],
        starts_at=starts_at,
        ends_at=ends_at,
        agenda=values["agenda"],
    )
    meeting = Meeting.objects.for_organization(organization.pk).select_for_update().get(pk=meeting.pk)

    participant_ids = set(values["participant_membership_ids"])
    participant_ids.add(host_membership.pk)
    memberships = list(
        Membership.objects.for_organization(organization.pk).select_for_update()
        .select_related("user").filter(pk__in=participant_ids, status=Membership.Status.ACTIVE)
        .order_by("pk")
    )
    if {membership.pk for membership in memberships} != participant_ids:
        raise ValidationError({"participant_membership_ids": "Participants must be active members of this organization."})

    snapshots = []
    for membership in memberships:
        profile = OnboardingProfile.objects.for_organization(organization.pk).filter(user_id=membership.user_id).first()
        snapshots.append(MeetingParticipantSnapshot(
            organization=organization,
            meeting=meeting,
            user=membership.user,
            name=profile.name if profile and profile.name else membership.user.email.split("@", 1)[0],
            email=membership.user.email,
        ))
    MeetingParticipantSnapshot.objects.bulk_create(snapshots)

    guest_links = []
    for guest in values["guests"]:
        if any(snapshot.email.lower() == guest["email"] for snapshot in snapshots):
            raise ValidationError({"guests": "A guest email already belongs to a meeting member."})
        token = secrets.token_urlsafe(32)
        capability = MeetingGuestCapability.objects.create(
            organization=organization,
            meeting=meeting,
            name=guest["name"],
            email=guest["email"],
            token_hash=make_password(token),
            expires_at=ends_at + timedelta(hours=2),
        )
        MeetingParticipantSnapshot.objects.create(
            organization=organization,
            meeting=meeting,
            guest_capability=capability,
            name=capability.name,
            email=capability.email,
        )
        guest_links.append({
            "capability_id": str(capability.pk),
            "email": capability.email,
            "guest_url": (
                f"{settings.APP_BASE_URL}/meeting/guest?organization_id={organization.pk}"
                f"&capability_id={capability.pk}#token={token}"
            ),
        })

    available_at = starts_at if meeting_type == Meeting.Type.SCHEDULED else timezone.now()
    RoomLifecycleJob.objects.create(
        organization=organization,
        meeting=meeting,
        action=RoomLifecycleJob.Action.CREATE_ROOM,
        idempotency_key=f"meeting:{meeting.pk}:create-room",
        available_at=available_at,
        correlation_id=getattr(request, "correlation_id", None),
    )
    AuditLog.objects.create(
        actor=request.user,
        org=organization,
        action="meeting.created",
        target_type="Meeting",
        target_id=str(meeting.pk),
        request_id=getattr(request, "correlation_id", None),
    )
    return meeting, guest_links


@transaction.atomic
def invite_meeting_participants(request, *, meeting, values):
    organization = Organization.objects.select_for_update().get(pk=request.organization_id)
    meeting = Meeting.objects.for_organization(organization.pk).select_for_update().get(pk=meeting.pk)
    membership = Membership.objects.for_organization(organization.pk).select_for_update().filter(
        user_id=request.user.pk, status=Membership.Status.ACTIVE,
    ).first()
    if membership is None or (
        meeting.created_by_id != request.user.pk and membership.role != Membership.Role.SUPER_ADMIN
    ):
        raise PermissionDenied()
    if meeting.status not in {Meeting.Status.READY, Meeting.Status.ACTIVE}:
        raise ValidationError({"meeting": "Participants can only be invited to a ready or active meeting."})

    membership_ids = set(values["participant_membership_ids"])
    memberships = list(
        Membership.objects.for_organization(organization.pk).select_for_update()
        .select_related("user").filter(pk__in=membership_ids, status=Membership.Status.ACTIVE)
        .order_by("pk")
    )
    if {item.pk for item in memberships} != membership_ids:
        raise ValidationError({"participant_membership_ids": "Participants must be active organization members."})

    existing_emails = set(
        email.lower()
        for email in MeetingParticipantSnapshot.objects.for_organization(organization.pk)
        .filter(meeting=meeting).values_list("email", flat=True)
    )
    snapshots = []
    for item in memberships:
        if item.user.email.lower() in existing_emails:
            continue
        profile = OnboardingProfile.objects.for_organization(organization.pk).filter(user_id=item.user_id).first()
        snapshots.append(MeetingParticipantSnapshot(
            organization=organization,
            meeting=meeting,
            user=item.user,
            name=profile.name if profile and profile.name else item.user.email.split("@", 1)[0],
            email=item.user.email,
        ))
        existing_emails.add(item.user.email.lower())

    guest_links = []
    for guest in values["guests"]:
        email = guest["email"].lower()
        if email in existing_emails:
            raise ValidationError({"guests": "A participant with this email is already invited."})
        token = secrets.token_urlsafe(32)
        capability = MeetingGuestCapability.objects.create(
            organization=organization,
            meeting=meeting,
            name=guest["name"],
            email=email,
            token_hash=make_password(token),
            expires_at=meeting.ends_at + timedelta(hours=2),
        )
        snapshots.append(MeetingParticipantSnapshot(
            organization=organization,
            meeting=meeting,
            guest_capability=capability,
            name=capability.name,
            email=capability.email,
        ))
        guest_links.append({
            "capability_id": str(capability.pk),
            "email": capability.email,
            "guest_url": (
                f"{settings.APP_BASE_URL}/meeting/guest?organization_id={organization.pk}"
                f"&capability_id={capability.pk}#token={token}"
            ),
        })
        existing_emails.add(email)

    if len(existing_emails) > 100:
        raise ValidationError("A meeting cannot exceed 100 participants.")
    MeetingParticipantSnapshot.objects.bulk_create(snapshots)
    for snapshot in snapshots:
        if snapshot.user_id:
            join_url = f"{settings.APP_BASE_URL}/meetings/{meeting.pk}"
            enqueue_email(
                idempotency_key=f"meeting:{meeting.pk}:participant:{snapshot.pk}:invite",
                recipient=snapshot.email,
                subject=f"You've been invited to {meeting.agenda or 'a Kestrel meeting'}",
                html=(
                    f"<p>You have been invited to a Kestrel meeting.</p>"
                    f'<p><a href="{escape(join_url, quote=True)}">Open meeting details</a></p>'
                ),
                organization=organization,
                request_id=getattr(request, "correlation_id", None),
            )
        else:
            guest_url = next(
                link["guest_url"] for link in guest_links if link["email"] == snapshot.email
            )
            enqueue_email(
                idempotency_key=f"meeting:{meeting.pk}:guest:{snapshot.guest_capability_id}:invite",
                recipient=snapshot.email,
                subject=f"You've been invited to {meeting.agenda or 'a Kestrel meeting'}",
                html=(
                    f"<p>You have been invited to a Kestrel meeting.</p>"
                    f'<p><a href="{escape(guest_url, quote=True)}">Join the meeting</a></p>'
                ),
                organization=organization,
                request_id=getattr(request, "correlation_id", None),
            )
    AuditLog.objects.create(
        actor=request.user,
        org=organization,
        action="meeting.participants_invited",
        target_type="Meeting",
        target_id=str(meeting.pk),
        request_id=getattr(request, "correlation_id", None),
    )
    meeting.refresh_from_db()
    return meeting, guest_links


def _check_meeting_joinable(meeting):
    now = timezone.now()
    if meeting.status not in {Meeting.Status.READY, Meeting.Status.ACTIVE}:
        raise ValidationError({"meeting": "The meeting room is not ready."}, code="room_not_ready")
    if not (meeting.starts_at <= now < meeting.ends_at):
        raise ValidationError({"meeting": "The meeting is outside its join window."}, code="meeting_not_joinable")


def _mint_room_jwt(*, identity, room_name, name):
    if not settings.LIVEKIT_API_KEY or not settings.LIVEKIT_API_SECRET:
        raise LiveKitNotConfigured()
    ttl_seconds = settings.LIVEKIT_TOKEN_TTL_SECONDS
    if ttl_seconds < 60 or ttl_seconds > 900:
        raise LiveKitNotConfigured("LiveKit token TTL must be between 60 and 900 seconds.")
    from livekit import api

    token = api.AccessToken(settings.LIVEKIT_API_KEY, settings.LIVEKIT_API_SECRET).with_identity(identity)
    if name:
        token = token.with_name(name)
    return (
        token.with_ttl(timedelta(seconds=ttl_seconds))
        .with_grants(api.VideoGrants(
            room_join=True,
            room=room_name,
            can_publish=True,
            can_subscribe=True,
            can_publish_data=False,
        ))
        .to_jwt()
    )


@transaction.atomic
def mint_member_room_token(*, organization_id, meeting_id, user):
    meeting = Meeting.objects.for_organization(organization_id).select_for_update().filter(pk=meeting_id).first()
    if meeting is None:
        raise NotFound("Meeting not found.")
    membership = Membership.objects.for_organization(organization_id).select_for_update().filter(
        user_id=user.pk, status=Membership.Status.ACTIVE,
    ).first()
    snapshot = MeetingParticipantSnapshot.objects.for_organization(organization_id).select_for_update().filter(
        meeting_id=meeting.pk, user_id=user.pk,
    ).first()
    if membership is None or snapshot is None:
        raise PermissionDenied("The user is not an invited meeting participant.")
    _check_meeting_joinable(meeting)
    token = _mint_room_jwt(
        identity=f"participant-{snapshot.pk.hex}",
        room_name=meeting.room_name,
        name=snapshot.name or snapshot.email,
    )
    return token, settings.LIVEKIT_PUBLIC_URL, settings.LIVEKIT_TOKEN_TTL_SECONDS


@transaction.atomic
def mint_guest_room_token(*, organization_id, capability_id, raw_token):
    capability = MeetingGuestCapability.objects.for_organization(organization_id).select_for_update().filter(
        pk=capability_id,
    ).first()
    if capability is None or capability.revoked_at is not None or capability.expires_at <= timezone.now():
        raise PermissionDenied("Invalid or expired guest capability.")
    if not check_password(raw_token, capability.token_hash):
        raise PermissionDenied("Invalid or expired guest capability.")
    meeting = Meeting.objects.for_organization(organization_id).select_for_update().filter(
        pk=capability.meeting_id, allow_guests=True,
    ).first()
    if meeting is None:
        raise PermissionDenied("Invalid or expired guest capability.")
    _check_meeting_joinable(meeting)
    token = _mint_room_jwt(
        identity=f"guest-{capability.pk.hex}",
        room_name=meeting.room_name,
        name=capability.name or capability.email,
    )
    return token, settings.LIVEKIT_PUBLIC_URL, settings.LIVEKIT_TOKEN_TTL_SECONDS
