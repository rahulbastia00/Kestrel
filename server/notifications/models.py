import uuid

from django.db import models


class EmailDeliveryQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(organization_id=organization_id)


class EmailDelivery(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        PROCESSING = "PROCESSING", "Processing"
        SENT = "SENT", "Sent"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", null=True, blank=True, on_delete=models.CASCADE)
    idempotency_key = models.CharField(max_length=256, unique=True)
    recipient = models.EmailField()
    payload_ciphertext = models.TextField()
    correlation_id = models.UUIDField(null=True, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    attempts = models.PositiveSmallIntegerField(default=0)
    available_at = models.DateTimeField()
    claimed_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    last_error_code = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = EmailDeliveryQuerySet.as_manager()

    class Meta:
        indexes = [
            models.Index(fields=["status", "available_at"]),
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "status"]),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(attempts__gte=0, attempts__lte=8), name="email_delivery_attempts_in_range"),
            models.CheckConstraint(
                condition=models.Q(status__in=["PENDING", "PROCESSING", "SENT", "FAILED"]),
                name="email_delivery_status_valid",
            ),
        ]
