from datetime import timedelta
from unittest.mock import patch

from cryptography.fernet import Fernet
from django.test import TestCase, override_settings
from django.utils import timezone

from accounts.models import User
from accounts.services import access_token_for
from organizations.models import Membership, Organization
from integrations.models import IntegrationConnection, IntegrationProbeJob
from integrations.secrets import decrypt_credentials
from integrations.services import process_next_probe


class IntegrationRouteBehaviorTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="integration-admin@example.com", is_active=True)
        self.user.email_verified_at = timezone.now()
        self.user.save(update_fields=["email_verified_at"])
        self.organization = Organization.objects.create(name="Integration tenant")
        Membership.objects.create(
            organization=self.organization, user=self.user, role=Membership.Role.SUPER_ADMIN,
        )
        self.auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(self.user)}",
            "HTTP_X_ORGANIZATION_ID": str(self.organization.pk),
        }

    def test_connection_list_route_requires_authentication(self):
        response = self.client.get("/api/organizations/integrations")

        self.assertEqual(response.status_code, 401)

    def test_composio_connection_is_a_config_health_stub(self):
        response = self.client.post(
            "/api/organizations/integrations",
            {"provider": "COMPOSIO", "enabled": True, "mcp_endpoint_ref": "mcp-workspace-17"},
            content_type="application/json", **self.auth,
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["status"], "ACTIVE")
        self.assertEqual(response.json()["mcp_endpoint_ref"], "mcp-workspace-17")

    @override_settings(INTEGRATION_FERNET_KEY=Fernet.generate_key().decode("ascii"))
    def test_github_credentials_are_encrypted_and_never_returned(self):
        token = "github-test-token-never-returned"
        response = self.client.post(
            "/api/organizations/integrations",
            {"provider": "GITHUB", "target_repo": "kestrel/private", "credentials": {"access_token": token}},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(response.status_code, 201, response.content)
        self.assertNotIn(token, response.content.decode())
        connection = IntegrationConnection.objects.get(organization=self.organization, provider="GITHUB")
        self.assertNotIn(token, connection.encrypted_credentials)
        self.assertEqual(decrypt_credentials(connection.encrypted_credentials)["access_token"], token)
        self.assertEqual(IntegrationProbeJob.objects.filter(organization=self.organization).count(), 1)

    def test_connections_are_isolated_by_organization(self):
        other = Organization.objects.create(name="Other tenant")
        connection = IntegrationConnection.objects.create(
            organization=other, provider=IntegrationConnection.Provider.COMPOSIO,
            mcp_endpoint_ref="other-tenant-ref", status=IntegrationConnection.HealthStatus.ACTIVE,
        )
        response = self.client.get(f"/api/organizations/integrations/{connection.pk}", **self.auth)
        self.assertEqual(response.status_code, 405)
        response = self.client.post(f"/api/organizations/integrations/{connection.pk}/probe", **self.auth)
        self.assertEqual(response.status_code, 404)

    @override_settings(INTEGRATION_FERNET_KEY=Fernet.generate_key().decode("ascii"))
    @patch("integrations.probes.probe_github")
    def test_manual_probe_requeues_a_completed_job(self, probe):
        response = self.client.post(
            "/api/organizations/integrations",
            {"provider": "GITHUB", "target_repo": "kestrel/private", "credentials": {"access_token": "token"}},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(response.status_code, 201)
        connection_id = response.json()["id"]
        self.assertTrue(process_next_probe())
        self.assertEqual(probe.call_count, 1)

        requeued = self.client.post(
            f"/api/organizations/integrations/{connection_id}/probe",
            {}, content_type="application/json", **self.auth,
        )

        self.assertEqual(requeued.status_code, 202)
        self.assertEqual(requeued.json()["status"], "PENDING")
        self.assertTrue(process_next_probe())
        self.assertEqual(probe.call_count, 2)
        job = IntegrationProbeJob.objects.get(organization=self.organization)
        self.assertEqual(job.status, IntegrationProbeJob.Status.COMPLETED)
        self.assertEqual(job.attempts, 1)

    @override_settings(INTEGRATION_FERNET_KEY=Fernet.generate_key().decode("ascii"))
    @patch("integrations.probes.probe_github")
    def test_successful_probe_marks_connection_active(self, probe):
        response = self.client.post(
            "/api/organizations/integrations",
            {"provider": "GITHUB", "target_repo": "kestrel/private", "credentials": {"access_token": "token"}},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(response.status_code, 201)
        self.assertTrue(process_next_probe())
        connection = IntegrationConnection.objects.get(organization=self.organization, provider="GITHUB")
        job = IntegrationProbeJob.objects.get(organization=self.organization)
        self.assertEqual(connection.status, IntegrationConnection.HealthStatus.ACTIVE)
        self.assertEqual(job.status, IntegrationProbeJob.Status.COMPLETED)
        probe.assert_called_once()

    @override_settings(INTEGRATION_FERNET_KEY=Fernet.generate_key().decode("ascii"))
    @patch("integrations.probes.probe_jira")
    def test_jira_unauthorized_probe_sets_needs_reauth(self, probe):
        from integrations.probes import IntegrationProbeError
        probe.side_effect = IntegrationProbeError("needs_reauth", status_code=401, needs_reauth=True)
        response = self.client.post(
            "/api/organizations/integrations",
            {"provider": "JIRA", "base_url": "https://example.atlassian.net", "username": "user@example.com",
             "credentials": {"api_token": "token"}},
            content_type="application/json", **self.auth,
        )
        self.assertEqual(response.status_code, 201, response.content)
        process_next_probe()
        connection = IntegrationConnection.objects.get(organization=self.organization, provider="JIRA")
        self.assertEqual(connection.status, IntegrationConnection.HealthStatus.NEEDS_REAUTH)
        self.assertEqual(connection.last_error_code, "needs_reauth")

    @override_settings(INTEGRATION_FERNET_KEY=Fernet.generate_key().decode("ascii"))
    @patch("integrations.probes.probe_github")
    def test_rate_limit_schedules_exponential_retry(self, probe):
        from integrations.probes import IntegrationProbeError
        probe.side_effect = IntegrationProbeError("http_429", status_code=429, retryable=True)
        self.client.post(
            "/api/organizations/integrations",
            {"provider": "GITHUB", "target_repo": "kestrel/private", "credentials": {"access_token": "token"}},
            content_type="application/json", **self.auth,
        )
        before = timezone.now()
        process_next_probe()
        connection = IntegrationConnection.objects.get(organization=self.organization, provider="GITHUB")
        job = IntegrationProbeJob.objects.get(organization=self.organization)
        self.assertEqual(connection.status, IntegrationConnection.HealthStatus.RATE_LIMITED)
        self.assertEqual(job.status, IntegrationProbeJob.Status.PENDING)
        self.assertGreaterEqual(job.available_at, before + timedelta(seconds=4))
