import uuid

from django.conf import settings
from django.db import models
from django.db.models.functions import Lower


class MeetingQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class Meeting(models.Model):
    class Type(models.TextChoices):
        INSTANT = "INSTANT", "Instant"
        SCHEDULED = "SCHEDULED", "Scheduled"

    class Status(models.TextChoices):
        PROVISIONING = "PROVISIONING", "Provisioning"
        SCHEDULED = "SCHEDULED", "Scheduled"
        READY = "READY", "Ready"
        ACTIVE = "ACTIVE", "Active"
        ENDED = "ENDED", "Ended"
        CANCELED = "CANCELED", "Canceled"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="meetings")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_meetings")
    meeting_type = models.CharField(max_length=16, choices=Type.choices)
    status = models.CharField(max_length=16, choices=Status.choices)
    allow_guests = models.BooleanField(default=False)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    agenda = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = MeetingQuerySet.as_manager()

    @property
    def room_name(self):
        return f"kstl-{self.pk.hex}"

    class Meta:
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
            models.Index(fields=["organization", "starts_at"]),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(meeting_type__in=["INSTANT", "SCHEDULED"]), name="meeting_type_valid"),
            models.CheckConstraint(condition=models.Q(status__in=["PROVISIONING", "SCHEDULED", "READY", "ACTIVE", "ENDED", "CANCELED", "FAILED"]), name="meeting_status_valid"),
            models.CheckConstraint(condition=models.Q(ends_at__gt=models.F("starts_at")), name="meeting_end_after_start"),
        ]


class MeetingGuestCapabilityQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class MeetingGuestCapability(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="meeting_guest_capabilities")
    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="guest_capabilities")
    name = models.CharField(max_length=160)
    email = models.EmailField()
    token_hash = models.CharField(max_length=256)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = MeetingGuestCapabilityQuerySet.as_manager()

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        self.name = self.name.strip()
        super().save(*args, **kwargs)

    class Meta:
        constraints = [
            models.UniqueConstraint("meeting", Lower("email"), name="meeting_guest_email_unique_ci"),
        ]
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "expires_at"]),
        ]


class MeetingParticipantSnapshotQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class MeetingParticipantSnapshot(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="meeting_participant_snapshots")
    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="participant_snapshots")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="meeting_snapshots")
    guest_capability = models.ForeignKey(MeetingGuestCapability, null=True, blank=True, on_delete=models.PROTECT, related_name="participant_snapshots")
    name = models.CharField(max_length=160, blank=True)
    email = models.EmailField()
    created_at = models.DateTimeField(auto_now_add=True)

    objects = MeetingParticipantSnapshotQuerySet.as_manager()

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(models.Q(user__isnull=False, guest_capability__isnull=True) | models.Q(user__isnull=True, guest_capability__isnull=False)),
                name="meeting_snapshot_has_member_or_guest",
            ),
            models.UniqueConstraint("meeting", Lower("email"), name="meeting_snapshot_email_unique_ci"),
            models.UniqueConstraint(fields=["meeting", "user"], condition=models.Q(user__isnull=False), name="meeting_snapshot_user_unique"),
        ]
        indexes = [
            models.Index(fields=["organization", "meeting"]),
            models.Index(fields=["organization", "created_at"]),
        ]


class RoomLifecycleJobQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class RoomLifecycleJob(models.Model):
    class Action(models.TextChoices):
        CREATE_ROOM = "CREATE_ROOM", "Create room"
        DELETE_ROOM = "DELETE_ROOM", "Delete room"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        PROCESSING = "PROCESSING", "Processing"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="room_lifecycle_jobs")
    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="room_lifecycle_jobs")
    action = models.CharField(max_length=16, choices=Action.choices)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    idempotency_key = models.CharField(max_length=256, unique=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    available_at = models.DateTimeField()
    claimed_at = models.DateTimeField(null=True, blank=True)
    last_error_code = models.CharField(max_length=64, blank=True)
    correlation_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = RoomLifecycleJobQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["meeting", "action"], name="room_job_meeting_action_unique"),
            models.CheckConstraint(condition=models.Q(action__in=["CREATE_ROOM", "DELETE_ROOM"]), name="room_job_action_valid"),
            models.CheckConstraint(condition=models.Q(status__in=["PENDING", "PROCESSING", "COMPLETED", "FAILED"]), name="room_job_status_valid"),
            models.CheckConstraint(condition=models.Q(attempts__gte=0, attempts__lte=8), name="room_job_attempts_in_range"),
        ]
        indexes = [
            models.Index(fields=["status", "available_at"]),
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]
