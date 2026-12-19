from django.conf import settings
from django.db import models


class AuditLogQuerySet(models.QuerySet):
    def for_organization(self, organization_id):
        if not organization_id:
            raise ValueError("organization_id is required")
        return self.filter(org_id=organization_id)

    def update(self, **kwargs):
        raise TypeError("Audit logs are append-only")

    def delete(self):
        raise TypeError("Audit logs are append-only")

    def bulk_update(self, objs, fields, batch_size=None):
        raise TypeError("Audit logs are append-only")


class AuditLog(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    org = models.ForeignKey("organizations.Organization", null=True, blank=True, on_delete=models.PROTECT)
    action = models.CharField(max_length=96)
    target_type = models.CharField(max_length=96)
    target_id = models.CharField(max_length=128)
    request_id = models.UUIDField(null=True, blank=True)
    timestamp = models.DateTimeField(auto_now_add=True)

    objects = AuditLogQuerySet.as_manager()

    class Meta:
        indexes = [
            models.Index(fields=["org", "timestamp"]),
            models.Index(fields=["org", "action"]),
        ]

    def save(self, *args, **kwargs):
        if self.pk and type(self).objects.filter(pk=self.pk).exists():
            raise TypeError("Audit logs are append-only")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise TypeError("Audit logs are append-only")
