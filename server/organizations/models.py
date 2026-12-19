import uuid

from django.conf import settings
from django.db import models


class Organization(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending onboarding"
        ACTIVE = "ACTIVE", "Active"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="organization")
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
    organization = models.OneToOneField(Organization, on_delete=models.CASCADE, related_name="onboarding_profile")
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
            models.CheckConstraint(
                condition=models.Q(status__in=["INCOMPLETE", "COMPLETE"]),
                name="onboarding_status_valid",
            ),
        ]
