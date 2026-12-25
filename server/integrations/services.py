from django.conf import settings
from django.db import transaction
from django.utils import timezone

from core.models import AuditLog
from integrations import composio
from integrations.models import IntegrationConnection

TOOLKIT_SLUGS = {
    IntegrationConnection.Provider.GITHUB: "github",
    IntegrationConnection.Provider.JIRA: "jira",
}


def _composio_status_map(raw_status: str):
    if raw_status == "ACTIVE":
        return IntegrationConnection.HealthStatus.ACTIVE, ""
    if raw_status in {"INITIALIZING", "INITIATED"}:
        return IntegrationConnection.HealthStatus.NEEDS_REAUTH, "oauth_pending"
    if raw_status == "FAILED":
        return IntegrationConnection.HealthStatus.NEEDS_REAUTH, "oauth_failed"
    if raw_status == "EXPIRED":
        return IntegrationConnection.HealthStatus.NEEDS_REAUTH, "oauth_expired"
    if raw_status == "REVOKED":
        return IntegrationConnection.HealthStatus.NEEDS_REAUTH, "oauth_revoked"
    if raw_status == "INACTIVE":
        return IntegrationConnection.HealthStatus.NEEDS_REAUTH, "oauth_inactive"
    return IntegrationConnection.HealthStatus.NEEDS_REAUTH, "oauth_status_unknown"


def start_composio_connection(
    *,
    organization,
    actor,
    provider: str,
    request_id=None,
):
    if provider not in TOOLKIT_SLUGS:
        raise composio.ComposioError("unsupported_provider")
    toolkit_slug = TOOLKIT_SLUGS[provider]
    composio_user_id = composio.user_id_for(
        organization_id=organization.pk,
        user_id=actor.pk,
    )
    auth_config_id = composio.ensure_auth_config(toolkit_slug)
    callback_url = (
        f"{settings.APP_BASE_URL}/settings/workspace"
        f"?integration={provider.lower()}"
    )
    link = composio.create_link_session(
        auth_config_id=auth_config_id,
        user_id=composio_user_id,
        callback_url=callback_url,
    )
    with transaction.atomic():
        connection = (
            IntegrationConnection.objects.for_organization(organization.pk)
            .select_for_update()
            .filter(provider=provider)
            .first()
        )
        if connection is None:
            connection = IntegrationConnection(
                organization=organization,
                provider=provider,
            )
        old_account_id = (
            connection.composio_connected_account_id if connection.enabled else ""
        )
        connection.enabled = True
        connection.status = IntegrationConnection.HealthStatus.NEEDS_REAUTH
        connection.composio_connected_account_id = link["connected_account_id"]
        connection.composio_auth_config_id = auth_config_id
        connection.composio_user_id = composio_user_id
        connection.last_checked_at = None
        connection.last_error_code = "oauth_pending"
        connection.save()
        AuditLog.objects.create(
            actor=actor,
            org=organization,
            action="integration.composio_link_started",
            target_type="IntegrationConnection",
            target_id=str(connection.pk),
            request_id=request_id,
        )
    if old_account_id and old_account_id != link["connected_account_id"]:
        try:
            composio.delete_connected_account(old_account_id)
        except composio.ComposioError:
            pass
    return connection, link


def sync_connection(connection):
    if not connection.enabled or not connection.composio_connected_account_id:
        return connection
    account_id = connection.composio_connected_account_id
    try:
        raw_status = composio.fetch_connected_account_status(account_id)
    except composio.ComposioError as error:
        with transaction.atomic():
            locked = (
                IntegrationConnection.objects.for_organization(connection.organization_id)
                .select_for_update()
                .filter(pk=connection.pk)
                .first()
            )
            if locked is None:
                return connection
            locked.last_checked_at = timezone.now()
            locked.last_error_code = error.error_code[:64]
            locked.save(update_fields=["last_checked_at", "last_error_code", "updated_at"])
            return locked
    status, error_code = _composio_status_map(raw_status)
    with transaction.atomic():
        locked = (
            IntegrationConnection.objects.for_organization(connection.organization_id)
            .select_for_update()
            .filter(pk=connection.pk)
            .first()
        )
        if locked is None:
            return connection
        if locked.composio_connected_account_id != account_id:
            return locked
        locked.status = status
        locked.last_error_code = error_code
        locked.last_checked_at = timezone.now()
        locked.save(
            update_fields=["status", "last_error_code", "last_checked_at", "updated_at"],
        )
        return locked


def sync_organization_connections(organization_id):
    connections = list(
        IntegrationConnection.objects.for_organization(organization_id)
        .order_by("provider")
    )
    return [sync_connection(connection) for connection in connections]


def disconnect_composio_connection(*, connection, actor, request_id=None):
    with transaction.atomic():
        locked = (
            IntegrationConnection.objects.for_organization(connection.organization_id)
            .select_for_update()
            .get(pk=connection.pk)
        )
        account_id = locked.composio_connected_account_id
        locked.enabled = False
        locked.status = IntegrationConnection.HealthStatus.NEEDS_REAUTH
        locked.composio_connected_account_id = ""
        locked.composio_auth_config_id = ""
        locked.composio_user_id = ""
        locked.last_error_code = ""
        locked.last_checked_at = None
        locked.save(
            update_fields=[
                "enabled",
                "status",
                "composio_connected_account_id",
                "composio_auth_config_id",
                "composio_user_id",
                "last_error_code",
                "last_checked_at",
                "updated_at",
            ],
        )
        AuditLog.objects.create(
            actor=actor,
            org_id=connection.organization_id,
            action="integration.disabled",
            target_type="IntegrationConnection",
            target_id=str(locked.pk),
            request_id=request_id,
        )
    if account_id:
        try:
            composio.delete_connected_account(account_id)
        except composio.ComposioError:
            pass
    return locked
