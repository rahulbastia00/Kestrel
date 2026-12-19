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
        COMPOSIO = "COMPOSIO", "Composio MCP stub"

    class HealthStatus(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        RATE_LIMITED = "RATE_LIMITED", "Rate limited"
        NEEDS_REAUTH = "NEEDS_REAUTH", "Needs reauthorization"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="integration_connections")
    provider = models.CharField(max_length=16, choices=Provider.choices)
    status = models.CharField(max_length=16, choices=HealthStatus.choices, default=HealthStatus.NEEDS_REAUTH)
    enabled = models.BooleanField(default=True)
    base_url = models.URLField(max_length=2048, blank=True)
    username = models.EmailField(blank=True)
    target_repo = models.CharField(max_length=256, blank=True)
    mcp_endpoint_ref = models.CharField(max_length=256, blank=True)
    encrypted_credentials = models.TextField(blank=True, editable=False)
    last_checked_at = models.DateTimeField(null=True, blank=True)
    last_error_code = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = IntegrationConnectionQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["organization", "provider"], name="integration_org_provider_unique"),
            models.CheckConstraint(condition=models.Q(provider__in=["GITHUB", "JIRA", "COMPOSIO"]), name="integration_provider_valid"),
            models.CheckConstraint(condition=models.Q(status__in=["ACTIVE", "RATE_LIMITED", "NEEDS_REAUTH"]), name="integration_health_valid"),
        ]
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]


class IntegrationProbeJobQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class IntegrationProbeJob(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        PROCESSING = "PROCESSING", "Processing"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="integration_probe_jobs")
    connection = models.ForeignKey(IntegrationConnection, on_delete=models.CASCADE, related_name="probe_jobs")
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    idempotency_key = models.CharField(max_length=256, unique=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    available_at = models.DateTimeField()
    claimed_at = models.DateTimeField(null=True, blank=True)
    last_error_code = models.CharField(max_length=64, blank=True)
    correlation_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = IntegrationProbeJobQuerySet.as_manager()

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(status__in=["PENDING", "PROCESSING", "COMPLETED", "FAILED"]), name="probe_job_status_valid"),
            models.CheckConstraint(condition=models.Q(attempts__gte=0, attempts__lte=8), name="probe_job_attempts_in_range"),
        ]
        indexes = [
            models.Index(fields=["status", "available_at"]),
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]
