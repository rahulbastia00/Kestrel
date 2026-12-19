import aiohttp
import logging
from datetime import datetime, timedelta, timezone as datetime_timezone

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from core.middleware import correlation_id
from meetings import livekit
from meetings.models import Meeting, RoomLifecycleJob
from organizations.models import Organization

logger = logging.getLogger(__name__)
MAX_ATTEMPTS = 8
STALE_CLAIM = timedelta(minutes=2)
RECONCILE_GRACE = timedelta(minutes=10)


def _claim_job():
    now = timezone.now()
    stale_before = now - STALE_CLAIM
    for organization_id in Organization.objects.values_list("pk", flat=True):
        exhausted_meetings = []
        claimed_job_id = None
        with transaction.atomic():
            jobs = RoomLifecycleJob.objects.for_organization(organization_id)
            stale_jobs = jobs.select_for_update(skip_locked=True).filter(
                status=RoomLifecycleJob.Status.PROCESSING,
                claimed_at__lte=stale_before,
                attempts__gte=MAX_ATTEMPTS,
            )
            for job in stale_jobs:
                job.status = RoomLifecycleJob.Status.FAILED
                job.last_error_code = "max_attempts_exhausted"
                job.save(update_fields=["status", "last_error_code", "updated_at"])
                if job.action == RoomLifecycleJob.Action.CREATE_ROOM:
                    exhausted_meetings.append(job.meeting_id)

            job = (
                jobs.select_for_update(skip_locked=True)
                .filter(available_at__lte=now, attempts__lt=MAX_ATTEMPTS)
                .filter(Q(status=RoomLifecycleJob.Status.PENDING) | Q(
                    status=RoomLifecycleJob.Status.PROCESSING,
                    claimed_at__lte=stale_before,
                ))
                .order_by("available_at", "created_at")
                .first()
            )
            if job is not None:
                job.status = RoomLifecycleJob.Status.PROCESSING
                job.claimed_at = now
                job.attempts += 1
                job.save(update_fields=["status", "claimed_at", "attempts", "updated_at"])
                claimed_job_id = job.pk
        for meeting_id in exhausted_meetings:
            with transaction.atomic():
                meeting = Meeting.objects.for_organization(organization_id).select_for_update().filter(pk=meeting_id).first()
                if meeting is not None and meeting.status not in {Meeting.Status.CANCELED, Meeting.Status.ENDED}:
                    meeting.status = Meeting.Status.FAILED
                    meeting.save(update_fields=["status", "updated_at"])
        if claimed_job_id is not None:
            return organization_id, claimed_job_id
    return None


def process_next_room_job():
    claimed = _claim_job()
    if claimed is None:
        return False
    organization_id, job_id = claimed
    job = RoomLifecycleJob.objects.for_organization(organization_id).select_related("meeting").get(pk=job_id)
    meeting = job.meeting
    correlation_token = correlation_id.set(str(job.correlation_id) if job.correlation_id else "-")
    try:
        if job.action == RoomLifecycleJob.Action.CREATE_ROOM:
            if meeting.status != Meeting.Status.CANCELED:
                livekit.ensure_room(meeting.room_name)
        else:
            livekit.delete_room(meeting.room_name)
    except livekit.LiveKitConfigurationError:
        _finish_failure(organization_id, job_id, error_code="livekit_not_configured", retryable=False)
        return True
    except Exception as error:
        status_code = getattr(error, "status", None)
        retryable = (
            status_code == 429
            or (isinstance(status_code, int) and status_code >= 500)
            or isinstance(error, (TimeoutError, OSError, aiohttp.ClientError))
        )
        if status_code == 429:
            error_code = "http_429"
        elif isinstance(status_code, int) and status_code >= 500:
            error_code = "http_5xx"
        else:
            error_code = "livekit_api_error"
        _finish_failure(
            organization_id,
            job_id,
            error_code=error_code,
            retryable=retryable,
        )
        logger.warning("room_lifecycle_failed job_id=%s error_type=%s", job_id, type(error).__name__)
        return True
    finally:
        correlation_id.reset(correlation_token)
    _finish_success(organization_id, job_id)
    return True


def _finish_failure(organization_id, job_id, *, error_code, retryable):
    job_ref = RoomLifecycleJob.objects.for_organization(organization_id).values("meeting_id").get(pk=job_id)
    with transaction.atomic():
        meeting = Meeting.objects.for_organization(organization_id).select_for_update().get(pk=job_ref["meeting_id"])
        job = RoomLifecycleJob.objects.for_organization(organization_id).select_for_update().get(pk=job_id)
        if job.action == RoomLifecycleJob.Action.CREATE_ROOM and meeting.status in {Meeting.Status.CANCELED, Meeting.Status.ENDED}:
            job.status = RoomLifecycleJob.Status.FAILED
            job.last_error_code = "meeting_canceled" if meeting.status == Meeting.Status.CANCELED else "meeting_ended"
            job.save(update_fields=["status", "last_error_code", "updated_at"])
            return
        if retryable and job.attempts < MAX_ATTEMPTS:
            delay_seconds = min(900, 5 * (2 ** (job.attempts - 1)))
            job.status = RoomLifecycleJob.Status.PENDING
            job.available_at = timezone.now() + timedelta(seconds=delay_seconds)
        else:
            job.status = RoomLifecycleJob.Status.FAILED
            if job.action == RoomLifecycleJob.Action.CREATE_ROOM and meeting.status not in {Meeting.Status.CANCELED, Meeting.Status.ENDED}:
                meeting.status = Meeting.Status.FAILED
                meeting.save(update_fields=["status", "updated_at"])
        job.last_error_code = error_code
        job.save(update_fields=["status", "available_at", "last_error_code", "updated_at"])


def _finish_success(organization_id, job_id):
    job_ref = RoomLifecycleJob.objects.for_organization(organization_id).values("meeting_id").get(pk=job_id)
    with transaction.atomic():
        meeting = Meeting.objects.for_organization(organization_id).select_for_update().get(pk=job_ref["meeting_id"])
        job = RoomLifecycleJob.objects.for_organization(organization_id).select_for_update().get(pk=job_id)
        job.status = RoomLifecycleJob.Status.COMPLETED
        job.last_error_code = ""
        job.save(update_fields=["status", "last_error_code", "updated_at"])
        if job.action == RoomLifecycleJob.Action.CREATE_ROOM:
            if meeting.status in {Meeting.Status.CANCELED, Meeting.Status.ENDED} or meeting.ends_at <= timezone.now():
                RoomLifecycleJob.objects.for_organization(meeting.organization_id).get_or_create(
                    meeting=meeting,
                    action=RoomLifecycleJob.Action.DELETE_ROOM,
                    defaults={
                        "idempotency_key": f"meeting:{meeting.pk}:delete-room",
                        "available_at": timezone.now(),
                    },
                )
                if meeting.status != Meeting.Status.CANCELED:
                    meeting.status = Meeting.Status.ENDED
                    meeting.save(update_fields=["status", "updated_at"])
            else:
                meeting.status = Meeting.Status.READY
                meeting.save(update_fields=["status", "updated_at"])
        else:
            if meeting.status != Meeting.Status.CANCELED:
                meeting.status = Meeting.Status.ENDED
                meeting.save(update_fields=["status", "updated_at"])


def reconcile_rooms():
    now = timezone.now()
    remote_rooms = livekit.list_rooms()
    remote_by_name = {room.name: room for room in remote_rooms if room.name.startswith("kstl-")}
    organization_ids = Meeting.objects.values_list("organization_id", flat=True).distinct()
    local_meetings = {}
    for organization_id in organization_ids:
        for meeting in Meeting.objects.for_organization(organization_id).exclude(
            status__in=[Meeting.Status.CANCELED, Meeting.Status.ENDED],
        ).iterator():
            local_meetings[meeting.room_name] = meeting
    deleted = 0
    for room_name, room in remote_by_name.items():
        meeting = local_meetings.get(room_name)
        if meeting is None:
            created_at = datetime.fromtimestamp(room.creation_time, tz=datetime_timezone.utc)
            if created_at <= now - RECONCILE_GRACE:
                livekit.delete_room(room_name)
                deleted += 1
            continue
        if meeting.ends_at <= now:
            continue
        desired_status = Meeting.Status.ACTIVE if room.num_participants else Meeting.Status.READY
        if meeting.status != desired_status:
            with transaction.atomic():
                locked = Meeting.objects.for_organization(meeting.organization_id).select_for_update().get(pk=meeting.pk)
                if locked.status not in {Meeting.Status.CANCELED, Meeting.Status.ENDED}:
                    locked.status = desired_status
                    locked.save(update_fields=["status", "updated_at"])
    for room_name, meeting in local_meetings.items():
        if meeting.ends_at <= now or (room_name not in remote_by_name and meeting.status == Meeting.Status.ACTIVE):
            with transaction.atomic():
                locked = Meeting.objects.for_organization(meeting.organization_id).select_for_update().get(pk=meeting.pk)
                if locked.status not in {Meeting.Status.CANCELED, Meeting.Status.ENDED} and locked.ends_at <= now:
                    locked.status = Meeting.Status.ENDED
                    locked.save(update_fields=["status", "updated_at"])
                    RoomLifecycleJob.objects.for_organization(locked.organization_id).filter(
                        meeting=locked,
                        action=RoomLifecycleJob.Action.CREATE_ROOM,
                        status=RoomLifecycleJob.Status.PENDING,
                    ).update(status=RoomLifecycleJob.Status.FAILED, last_error_code="meeting_ended", updated_at=now)
                    if room_name in remote_by_name:
                        RoomLifecycleJob.objects.for_organization(locked.organization_id).get_or_create(
                            meeting=locked,
                            action=RoomLifecycleJob.Action.DELETE_ROOM,
                            defaults={
                                "idempotency_key": f"meeting:{locked.pk}:delete-room",
                                "available_at": now,
                            },
                        )
                elif locked.status == Meeting.Status.ACTIVE and room_name not in remote_by_name:
                    locked.status = Meeting.Status.ENDED
                    locked.save(update_fields=["status", "updated_at"])
    return {"rooms_seen": len(remote_by_name), "stale_rooms_deleted": deleted}
