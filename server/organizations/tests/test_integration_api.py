from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone

from accounts.models import User
from accounts.services import access_token_for
from integrations import composio
from integrations.models import IntegrationConnection
from organizations.models import Membership, Organization


class IntegrationRouteBehaviorTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="integration-admin@example.com",
            is_active=True,
        )
        self.user.email_verified_at = timezone.now()
        self.user.save(update_fields=["email_verified_at"])
        self.organization = Organization.objects.create(name="Integration tenant")
        Membership.objects.create(
            organization=self.organization,
            user=self.user,
            role=Membership.Role.SUPER_ADMIN,
        )
        self.auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(self.user)}",
            "HTTP_X_ORGANIZATION_ID": str(self.organization.pk),
        }

    def test_connection_list_route_requires_authentication(self):
        response = self.client.get("/api/organizations/integrations")

        self.assertEqual(response.status_code, 401)

    def test_members_cannot_manage_integrations(self):
        member = User.objects.create_user(email="member@example.com", is_active=True)
        member.email_verified_at = timezone.now()
        member.save(update_fields=["email_verified_at"])
        Membership.objects.create(
            organization=self.organization,
            user=member,
            role=Membership.Role.MEMBER,
        )
        member_auth = {
            "HTTP_AUTHORIZATION": f"Bearer {access_token_for(member)}",
            "HTTP_X_ORGANIZATION_ID": str(self.organization.pk),
        }

        list_response = self.client.get("/api/organizations/integrations", **member_auth)
        connect_response = self.client.post(
            "/api/organizations/integrations/connect",
            {"provider": "GITHUB"},
            content_type="application/json",
            **member_auth,
        )

        self.assertEqual(list_response.status_code, 403)
        self.assertEqual(connect_response.status_code, 403)

    @override_settings(APP_BASE_URL="https://kestrel.test")
    @patch("integrations.services.composio.create_link_session")
    @patch("integrations.services.composio.ensure_auth_config", return_value="ac_github")
    def test_connect_uses_server_scoped_user_id_and_link_session(
        self,
        ensure_auth_config,
        create_link_session,
    ):
        create_link_session.return_value = {
            "redirect_url": "https://composio.test/oauth-link",
            "connected_account_id": "ca_github_123",
            "expires_at": "2026-12-25T12:30:00Z",
        }
        response = self.client.post(
            "/api/organizations/integrations/connect",
            {"provider": "GITHUB", "user_id": "spoofed-user"},
            content_type="application/json",
            **self.auth,
        )

        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        self.assertEqual(body["redirect_url"], "https://composio.test/oauth-link")
        self.assertEqual(body["connection"]["provider"], "GITHUB")
        self.assertEqual(body["connection"]["status"], "NEEDS_REAUTH")
        self.assertEqual(body["connection"]["last_error_code"], "oauth_pending")
        expected_user_id = composio.user_id_for(
            organization_id=self.organization.pk,
            user_id=self.user.pk,
        )
        ensure_auth_config.assert_called_once_with("github")
        create_link_session.assert_called_once_with(
            auth_config_id="ac_github",
            user_id=expected_user_id,
            callback_url="https://kestrel.test/settings/workspace?integration=github",
        )
        connection = IntegrationConnection.objects.get(
            organization=self.organization,
            provider=IntegrationConnection.Provider.GITHUB,
        )
        self.assertEqual(connection.composio_connected_account_id, "ca_github_123")
        self.assertEqual(connection.composio_auth_config_id, "ac_github")
        self.assertEqual(connection.composio_user_id, expected_user_id)
        self.assertEqual(connection.last_error_code, "oauth_pending")

    @patch("integrations.services.composio.create_link_session")
    @patch("integrations.services.composio.ensure_auth_config", return_value="ac_jira")
    def test_connect_jira_uses_jira_toolkit(
        self,
        ensure_auth_config,
        create_link_session,
    ):
        create_link_session.return_value = {
            "redirect_url": "https://composio.test/jira-link",
            "connected_account_id": "ca_jira_123",
            "expires_at": "",
        }
        response = self.client.post(
            "/api/organizations/integrations/connect",
            {"provider": "JIRA"},
            content_type="application/json",
            **self.auth,
        )

        self.assertEqual(response.status_code, 200)
        ensure_auth_config.assert_called_once_with("jira")
        self.assertEqual(
            IntegrationConnection.objects.get(
                organization=self.organization,
                provider=IntegrationConnection.Provider.JIRA,
            ).composio_connected_account_id,
            "ca_jira_123",
        )

    def test_legacy_credential_payload_is_rejected(self):
        response = self.client.post(
            "/api/organizations/integrations",
            {
                "provider": "GITHUB",
                "target_repo": "kestrel/private",
                "credentials": {"access_token": "manual-token"},
            },
            content_type="application/json",
            **self.auth,
        )

        self.assertEqual(response.status_code, 405)
        self.assertFalse(IntegrationConnection.objects.exists())

    def test_connect_rejects_non_oauth_provider(self):
        response = self.client.post(
            "/api/organizations/integrations/connect",
            {"provider": "COMPOSIO"},
            content_type="application/json",
            **self.auth,
        )

        self.assertEqual(response.status_code, 400)

    @patch("integrations.services.composio.ensure_auth_config")
    def test_connect_reports_unconfigured_composio_safely(self, ensure_auth_config):
        ensure_auth_config.side_effect = composio.ComposioConfigurationError(
            "secret internal detail"
        )

        response = self.client.post(
            "/api/organizations/integrations/connect",
            {"provider": "GITHUB"},
            content_type="application/json",
            **self.auth,
        )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()["detail"],
            "Composio is not configured on the server.",
        )
        self.assertNotIn("secret internal detail", response.content.decode())

    @patch("integrations.services.composio.ensure_auth_config")
    def test_connect_reports_upstream_failure_without_provider_body(
        self,
        ensure_auth_config,
    ):
        ensure_auth_config.side_effect = composio.ComposioError(
            "composio_unavailable",
            retryable=True,
        )

        response = self.client.post(
            "/api/organizations/integrations/connect",
            {"provider": "GITHUB"},
            content_type="application/json",
            **self.auth,
        )

        self.assertEqual(response.status_code, 502)
        self.assertEqual(
            response.json()["detail"],
            "Composio is temporarily unavailable. Try again.",
        )

    @patch("integrations.services.composio.fetch_connected_account_status", return_value="ACTIVE")
    def test_list_syncs_connected_account_status(self, fetch_status):
        IntegrationConnection.objects.create(
            organization=self.organization,
            provider=IntegrationConnection.Provider.GITHUB,
            status=IntegrationConnection.HealthStatus.NEEDS_REAUTH,
            composio_connected_account_id="ca_github_123",
            last_error_code="oauth_pending",
        )

        response = self.client.get("/api/organizations/integrations", **self.auth)

        self.assertEqual(response.status_code, 200)
        results = response.json()["results"]
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["status"], "ACTIVE")
        self.assertEqual(results[0]["last_error_code"], "")
        self.assertEqual(results[0]["composio_connected_account_id"], "ca_github_123")
        connection = IntegrationConnection.objects.get(organization=self.organization)
        self.assertEqual(connection.status, IntegrationConnection.HealthStatus.ACTIVE)
        self.assertIsNotNone(connection.last_checked_at)
        fetch_status.assert_called_once_with("ca_github_123")

    @patch(
        "integrations.services.composio.fetch_connected_account_status",
        return_value="INITIATED",
    )
    def test_list_keeps_pending_oauth_state_visible(self, _fetch_status):
        IntegrationConnection.objects.create(
            organization=self.organization,
            provider=IntegrationConnection.Provider.JIRA,
            composio_connected_account_id="ca_jira_123",
        )

        response = self.client.get("/api/organizations/integrations", **self.auth)

        self.assertEqual(response.status_code, 200)
        result = response.json()["results"][0]
        self.assertEqual(result["status"], "NEEDS_REAUTH")
        self.assertEqual(result["last_error_code"], "oauth_pending")

    @patch("integrations.services.composio.fetch_connected_account_status")
    def test_list_survives_composio_outage(self, fetch_status):
        fetch_status.side_effect = composio.ComposioError(
            "composio_unavailable",
            retryable=True,
        )
        IntegrationConnection.objects.create(
            organization=self.organization,
            provider=IntegrationConnection.Provider.GITHUB,
            composio_connected_account_id="ca_github_123",
            status=IntegrationConnection.HealthStatus.ACTIVE,
        )

        response = self.client.get("/api/organizations/integrations", **self.auth)

        self.assertEqual(response.status_code, 200)
        result = response.json()["results"][0]
        self.assertEqual(result["status"], "ACTIVE")
        self.assertEqual(result["last_error_code"], "composio_unavailable")

    @patch("integrations.services.composio.delete_connected_account")
    def test_disconnect_clears_connection_and_revokes_composio_account(self, delete_account):
        connection = IntegrationConnection.objects.create(
            organization=self.organization,
            provider=IntegrationConnection.Provider.GITHUB,
            status=IntegrationConnection.HealthStatus.ACTIVE,
            composio_connected_account_id="ca_github_123",
            composio_auth_config_id="ac_github",
            composio_user_id="kestrel-org-1-user-1",
        )

        response = self.client.delete(
            f"/api/organizations/integrations/{connection.pk}",
            **self.auth,
        )

        self.assertEqual(response.status_code, 204)
        connection.refresh_from_db()
        self.assertFalse(connection.enabled)
        self.assertEqual(connection.status, IntegrationConnection.HealthStatus.NEEDS_REAUTH)
        self.assertEqual(connection.composio_connected_account_id, "")
        self.assertEqual(connection.composio_auth_config_id, "")
        self.assertEqual(connection.composio_user_id, "")
        delete_account.assert_called_once_with("ca_github_123")

    def test_connections_are_isolated_by_organization(self):
        other = Organization.objects.create(name="Other tenant")
        connection = IntegrationConnection.objects.create(
            organization=other,
            provider=IntegrationConnection.Provider.GITHUB,
            composio_connected_account_id="ca_other",
        )

        delete_response = self.client.delete(
            f"/api/organizations/integrations/{connection.pk}",
            **self.auth,
        )
        list_response = self.client.get("/api/organizations/integrations", **self.auth)

        self.assertEqual(delete_response.status_code, 404)
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(list_response.json()["results"], [])


class ComposioClientBehaviorTests(TestCase):
    @override_settings(COMPOSIO_API_KEY="")
    def test_missing_api_key_fails_before_network(self):
        with self.assertRaises(composio.ComposioConfigurationError):
            composio.ensure_auth_config("github")

    @override_settings(COMPOSIO_API_KEY="test-key")
    @patch("integrations.composio._request")
    def test_ensure_auth_config_reuses_composio_managed_config(self, request):
        request.return_value = {
            "items": [
                {
                    "id": "ac_existing",
                    "type": "default",
                    "is_composio_managed": True,
                    "toolkit": {"slug": "github"},
                }
            ]
        }

        auth_config_id = composio.ensure_auth_config("github")

        self.assertEqual(auth_config_id, "ac_existing")
        request.assert_called_once_with(
            "GET",
            "auth_configs",
            query={
                "toolkit_slug": "github",
                "is_composio_managed": "true",
                "show_disabled": "false",
                "limit": 50,
            },
        )

    @override_settings(COMPOSIO_API_KEY="test-key")
    @patch("integrations.composio._request")
    def test_ensure_auth_config_creates_managed_config_when_missing(self, request):
        request.side_effect = [
            {"items": []},
            {"toolkit": {"slug": "jira"}, "auth_config": {"id": "ac_created"}},
        ]

        auth_config_id = composio.ensure_auth_config("jira")

        self.assertEqual(auth_config_id, "ac_created")
        self.assertEqual(request.call_args_list[1].args, ("POST", "auth_configs"))
        self.assertEqual(
            request.call_args_list[1].kwargs["payload"]["toolkit"],
            {"slug": "jira"},
        )
        self.assertEqual(
            request.call_args_list[1].kwargs["payload"]["auth_config"]["type"],
            "use_composio_managed_auth",
        )

    @override_settings(COMPOSIO_API_KEY="test-key")
    @patch("integrations.composio._request")
    def test_create_link_session_posts_contract_and_returns_safe_fields(self, request):
        request.return_value = {
            "link_token": "secret-link-token",
            "redirect_url": "https://composio.test/link",
            "connected_account_id": "ca_123",
            "expires_at": "2026-12-25T12:30:00Z",
        }

        link = composio.create_link_session(
            auth_config_id="ac_123",
            user_id="kestrel-org-1-user-1",
            callback_url="https://kestrel.test/settings/workspace",
        )

        self.assertEqual(link["redirect_url"], "https://composio.test/link")
        self.assertEqual(link["connected_account_id"], "ca_123")
        self.assertNotIn("link_token", link)
        request.assert_called_once_with(
            "POST",
            "connected_accounts/link",
            payload={
                "auth_config_id": "ac_123",
                "user_id": "kestrel-org-1-user-1",
                "callback_url": "https://kestrel.test/settings/workspace",
            },
        )

    @override_settings(COMPOSIO_API_KEY="test-key")
    @patch("integrations.composio._request")
    def test_fetch_status_validates_response(self, request):
        request.return_value = {"status": "ACTIVE"}

        self.assertEqual(composio.fetch_connected_account_status("ca_123"), "ACTIVE")
        request.assert_called_once_with("GET", "connected_accounts/ca_123")

    @override_settings(COMPOSIO_API_KEY="test-key")
    @patch("integrations.composio._request")
    def test_create_link_rejects_incomplete_response(self, request):
        request.return_value = {"redirect_url": "https://composio.test/link"}

        with self.assertRaises(composio.ComposioError):
            composio.create_link_session(
                auth_config_id="ac_123",
                user_id="user",
                callback_url="https://kestrel.test",
            )
