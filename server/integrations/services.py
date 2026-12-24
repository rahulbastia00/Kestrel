import hashlib
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from django.db.models import Q

from core.models import AuditLog
from integrations.models import IntegrationConnection, IntegrationProbeJob
from integrations.secrets import encrypt_credentials


def save_connection(*, organization, actor, values, request_id=None):
    provider = values["provider"]
    credentials = values.get("credentials", {})
    with transaction.atomic():
        connection = IntegrationConnection.objects.for_organization(organization.pk).select_for_update().filter(provider=provider).first()
        if connection is None:
            connection = IntegrationConnection(organization=organization, provider=provider)
        connection.enabled = values["enabled"]
        connection.base_url = values.get("base_url", "")
        connection.username = values.get("username", "")
        connection.target_repo = values.get("target_repo", "")
        connection.mcp_endpoint_ref = values.get("mcp_endpoint_ref", "")
        connection.encrypted_credentials = encrypt_credentials(credentials) if credentials else ""
        connection.status = IntegrationConnection.HealthStatus.ACTIVE if provider == IntegrationConnection.Provider.COMPOSIO else IntegrationConnection.HealthStatus.NEEDS_REAUTH
        connection.last_error_code = ""
        connection.save()
        AuditLog.objects.create(actor=actor, org=organization, action="integration.configured",
            target_type="IntegrationConnection", target_id=str(connection.pk), request_id=request_id)
        if provider in {IntegrationConnection.Provider.GITHUB, IntegrationConnection.Provider.JIRA} and connection.enabled:
            enqueue_probe(connection, request_id=request_id)
        return connection


def enqueue_probe(connection, *, request_id=None):
    digest = hashlib.sha256(connection.encrypted_credentials.encode("utf-8")).hexdigest()[:24]
    now = timezone.now()
    job, created = IntegrationProbeJob.objects.for_organization(connection.organization_id).get_or_create(
        idempotency_key=f"integration-probe:{connection.pk}:{digest}",
        defaults={"organization_id": connection.organization_id, "connection": connection,
            "available_at": now, "correlation_id": request_id},
    )
    if not created and job.status in {IntegrationProbeJob.Status.COMPLETED, IntegrationProbeJob.Status.FAILED}:
        job.status = IntegrationProbeJob.Status.PENDING
        job.attempts = 0
        job.available_at = now
        job.claimed_at = None
        job.last_error_code = ""
        job.correlation_id = request_id
        job.save(update_fields=["status", "attempts", "available_at", "claimed_at", "last_error_code", "correlation_id", "updated_at"])
    return job


def process_next_probe():
    claimed = None
    now = timezone.now()
    for organization_id in IntegrationConnection.objects.values_list("organization_id", flat=True).distinct():
        with transaction.atomic():
            jobs = IntegrationProbeJob.objects.for_organization(organization_id).select_for_update(skip_locked=True)
            jobs.filter(status=IntegrationProbeJob.Status.PROCESSING, claimed_at__lte=now - timedelta(minutes=2), attempts__gte=8).update(
                status=IntegrationProbeJob.Status.FAILED, last_error_code="max_attempts_exhausted", updated_at=now,
            )
            job = jobs.filter(available_at__lte=now, attempts__lt=8).filter(
                Q(status=IntegrationProbeJob.Status.PENDING)
                | Q(status=IntegrationProbeJob.Status.PROCESSING, claimed_at__lte=now - timedelta(minutes=2))
            ).order_by("available_at", "created_at").first()
            if job:
                job.status = IntegrationProbeJob.Status.PROCESSING
                job.attempts += 1
                job.claimed_at = now
                job.save(update_fields=["status", "attempts", "claimed_at", "updated_at"])
                claimed = (organization_id, job.pk)
                break
    if claimed is None:
        return False
    organization_id, job_id = claimed
    job = IntegrationProbeJob.objects.for_organization(organization_id).select_related("connection").get(pk=job_id)
    from integrations.probes import IntegrationProbeError, probe_github, probe_jira
    from integrations.secrets import StoredCredentialError, decrypt_credentials
    connection = job.connection
    if not _job_matches_connection(job, connection):
        with transaction.atomic():
            stale_job = IntegrationProbeJob.objects.for_organization(organization_id).select_for_update().get(pk=job_id)
            stale_job.status = IntegrationProbeJob.Status.COMPLETED
            stale_job.last_error_code = "superseded"
            stale_job.save(update_fields=["status", "last_error_code", "updated_at"])
        return True
    try:
        if not connection.enabled:
            raise IntegrationProbeError("connection_disabled")
        credentials = decrypt_credentials(connection.encrypted_credentials)
        if connection.provider == IntegrationConnection.Provider.GITHUB:
            probe_github(access_token=credentials["access_token"], target_repo=connection.target_repo)
        elif connection.provider == IntegrationConnection.Provider.JIRA:
            probe_jira(base_url=connection.base_url, username=connection.username, credentials=credentials)
        else:
            raise IntegrationProbeError("provider_not_probeable")
    except IntegrationProbeError as error:
        _finish_probe_failure(organization_id, job_id, error)
    except (StoredCredentialError, KeyError):
        _finish_probe_failure(organization_id, job_id, IntegrationProbeError("credential_unavailable", needs_reauth=True))
    else:
        with transaction.atomic():
            locked_job = IntegrationProbeJob.objects.for_organization(organization_id).select_for_update().get(pk=job_id)
            locked_connection = IntegrationConnection.objects.for_organization(organization_id).select_for_update().get(pk=locked_job.connection_id)
            if not _job_matches_connection(locked_job, locked_connection):
                locked_job.status = IntegrationProbeJob.Status.COMPLETED
                locked_job.last_error_code = "superseded"
                locked_job.save(update_fields=["status", "last_error_code", "updated_at"])
                return True
            locked_connection.status = IntegrationConnection.HealthStatus.ACTIVE
            locked_connection.last_error_code = ""
            locked_connection.last_checked_at = timezone.now()
            locked_connection.save(update_fields=["status", "last_error_code", "last_checked_at", "updated_at"])
            locked_job.status = IntegrationProbeJob.Status.COMPLETED
            locked_job.last_error_code = ""
            locked_job.save(update_fields=["status", "last_error_code", "updated_at"])
    return True


def _finish_probe_failure(organization_id, job_id, error):
    with transaction.atomic():
        job = IntegrationProbeJob.objects.for_organization(organization_id).select_for_update().get(pk=job_id)
        connection = IntegrationConnection.objects.for_organization(organization_id).select_for_update().get(pk=job.connection_id)
        if not _job_matches_connection(job, connection):
            job.status = IntegrationProbeJob.Status.COMPLETED
            job.last_error_code = "superseded"
            job.save(update_fields=["status", "last_error_code", "updated_at"])
            return
        now = timezone.now()
        connection.last_checked_at = now
        connection.last_error_code = error.error_code
        if error.needs_reauth:
            connection.status = IntegrationConnection.HealthStatus.NEEDS_REAUTH
        elif error.retryable:
            connection.status = IntegrationConnection.HealthStatus.RATE_LIMITED
        else:
            connection.status = IntegrationConnection.HealthStatus.NEEDS_REAUTH
        connection.save(update_fields=["status", "last_error_code", "last_checked_at", "updated_at"])
        job.last_error_code = error.error_code
        if error.retryable and job.attempts < 8:
            job.status = IntegrationProbeJob.Status.PENDING
            job.available_at = now + timedelta(seconds=min(900, 5 * 2 ** (job.attempts - 1)))
        else:
            job.status = IntegrationProbeJob.Status.FAILED
        job.save(update_fields=["status", "available_at", "last_error_code", "updated_at"])


def _job_matches_connection(job, connection):
    digest = hashlib.sha256(connection.encrypted_credentials.encode("utf-8")).hexdigest()[:24]
    return job.idempotency_key.endswith(f":{digest}")
