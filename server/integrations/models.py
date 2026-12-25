import uuid

from django.db import models


class IntegrationConnectionQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class IntegrationConnection(models.Model):
    class Provider(models.TextChoices):
        GITHUB = "GITHUB", "GitHub"
        JIRA = "JIRA", "Jira"

    class HealthStatus(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        RATE_LIMITED = "RATE_LIMITED", "Rate limited"
        NEEDS_REAUTH = "NEEDS_REAUTH", "Needs reauthorization"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="integration_connections",
    )
    provider = models.CharField(max_length=16, choices=Provider.choices)
    status = models.CharField(
        max_length=16,
        choices=HealthStatus.choices,
        default=HealthStatus.NEEDS_REAUTH,
    )
    enabled = models.BooleanField(default=True)
    composio_connected_account_id = models.CharField(max_length=255, blank=True)
    composio_auth_config_id = models.CharField(max_length=255, blank=True)
    composio_user_id = models.CharField(max_length=255, blank=True)
    last_checked_at = models.DateTimeField(null=True, blank=True)
    last_error_code = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = IntegrationConnectionQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "provider"],
                name="integration_org_provider_unique",
            ),
            models.CheckConstraint(
                condition=models.Q(provider__in=["GITHUB", "JIRA"]),
                name="integration_provider_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["ACTIVE", "RATE_LIMITED", "NEEDS_REAUTH"]),
                name="integration_health_valid",
            ),
        ]
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]
