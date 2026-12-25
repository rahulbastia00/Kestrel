import uuid

from django.conf import settings
from django.db import models


class Organization(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending onboarding"
        ACTIVE = "ACTIVE", "Active"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=160)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=~models.Q(name=""), name="org_name_nonempty"),
            models.CheckConstraint(
                condition=models.Q(status__in=["PENDING", "ACTIVE"]),
                name="organization_status_valid",
            ),
        ]
        indexes = [models.Index(fields=["status", "created_at"])]


class OnboardingProfileQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class OnboardingProfile(models.Model):
    class Status(models.TextChoices):
        INCOMPLETE = "INCOMPLETE", "Incomplete"
        COMPLETE = "COMPLETE", "Complete"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="onboarding_profiles")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="onboarding_profiles")
    name = models.CharField(max_length=160, blank=True)
    company_name = models.CharField(max_length=160, blank=True)
    avatar_url = models.URLField(max_length=2048, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.INCOMPLETE)
    terms_accepted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = OnboardingProfileQuerySet.as_manager()

    class Meta:
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]
        constraints = [
            models.UniqueConstraint(fields=["organization", "user"], name="onboarding_org_user_unique"),
            models.CheckConstraint(
                condition=models.Q(status__in=["INCOMPLETE", "COMPLETE"]),
                name="onboarding_status_valid",
            ),
        ]


class OrganizationScopedQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class Group(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        ARCHIVED = "ARCHIVED", "Archived"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="groups")
    name = models.CharField(max_length=80)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = OrganizationScopedQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["organization", "name"], name="group_org_name_unique"),
            models.CheckConstraint(condition=~models.Q(name=""), name="group_name_nonempty"),
            models.CheckConstraint(condition=models.Q(status__in=["ACTIVE", "ARCHIVED"]), name="group_status_valid"),
        ]
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]


class Membership(models.Model):
    class Role(models.TextChoices):
        SUPER_ADMIN = "SUPER_ADMIN", "Super admin"
        MEMBER = "MEMBER", "Member"

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        SUSPENDED = "SUSPENDED", "Suspended"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships")
    groups = models.ManyToManyField(Group, blank=True, related_name="memberships")
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.MEMBER)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = OrganizationScopedQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["organization", "user"], name="membership_org_user_unique"),
            models.CheckConstraint(condition=models.Q(role__in=["SUPER_ADMIN", "MEMBER"]), name="membership_role_valid"),
            models.CheckConstraint(condition=models.Q(status__in=["ACTIVE", "SUSPENDED"]), name="membership_status_valid"),
        ]
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]


class Invitation(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"
        REVOKED = "REVOKED", "Revoked"
        EXPIRED = "EXPIRED", "Expired"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="invitations")
    email = models.EmailField()
    token_hash = models.CharField(max_length=256)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    created_by = models.ForeignKey(Membership, on_delete=models.PROTECT, related_name="sent_invitations")
    groups = models.ManyToManyField(Group, blank=True, related_name="group_invitations")
    resend_count = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)

    objects = OrganizationScopedQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                "organization",
                models.functions.Lower("email"),
                condition=models.Q(status="PENDING"),
                name="invitation_pending_org_email_unique",
            ),
            models.CheckConstraint(condition=models.Q(status__in=["PENDING", "ACCEPTED", "REVOKED", "EXPIRED"]), name="invitation_status_valid"),
        ]
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        super().save(*args, **kwargs)
