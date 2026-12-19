from django.test import TestCase

from core.models import AuditLog


class AuditLogBehaviorTests(TestCase):
    def test_audit_entries_cannot_be_updated_or_deleted(self):
        entry = AuditLog.objects.create(
            action="auth.email_verified",
            target_type="User",
            target_id="42",
        )

        with self.assertRaises(TypeError):
            AuditLog.objects.filter(pk=entry.pk).update(action="rewritten")
        with self.assertRaises(TypeError):
            AuditLog.objects.filter(pk=entry.pk).delete()
        with self.assertRaises(TypeError):
            entry.delete()
