# Jira, GitHub, and Composio integration configuration

## Scope and concepts

Each organization can configure one GitHub connection, one Jira connection, and one Composio MCP reference. GitHub and Jira credentials are encrypted with Fernet before storage. API responses omit credential material. Composio is a configuration and health stub only: this slice never invokes MCP tools or AI execution.

## Architecture and flows

`IntegrationConnection` is the tenant-owned configuration and current health record. `IntegrationProbeJob` stores idempotent asynchronous probe work. Creating or replacing a GitHub/Jira connection queues a probe; `process_integration_probes` executes it outside the request. The worker claims jobs using row locks, retries network/429/5xx failures with capped exponential backoff, and recovers stale claims. Requests use an 8-second timeout, do not follow redirects, and never log provider response bodies or credentials.

GitHub checks `GET /user` and the configured `GET /repos/{owner}/{repo}` using read-only requests. Jira checks `GET {site}/rest/api/3/myself` with API-token Basic authentication or OAuth Bearer authentication. Only HTTPS Atlassian Cloud site URLs are accepted. HTTP 401/403 marks `NEEDS_REAUTH`, 429 marks `RATE_LIMITED`, and successful checks mark `ACTIVE`. Other failures expose safe error codes only.

Every route first establishes membership in the `X-Organization-ID` tenant. Integration management requires an active `SUPER_ADMIN`; database reads and mutations are scoped by that tenant, and mutations lock the organization and membership rows. Audit entries record configuration and disable operations without credential values.

## API contracts

All endpoints require the signed bearer token and `X-Organization-ID`.

| Method and path | Contract |
| --- | --- |
| `GET /api/organizations/integrations` | Paginated connection summaries; super admin only. |
| `POST /api/organizations/integrations` | Configure `GITHUB`, `JIRA`, or `COMPOSIO`. Secrets are accepted only in the write-only `credentials` object and never returned. |
| `POST /api/organizations/integrations/{id}/probe` | Queue a GitHub/Jira probe and return a `202` job summary. Composio is not probeable. |
| `DELETE /api/organizations/integrations/{id}` | Disable the connection and erase stored credentials. |

GitHub input uses `target_repo: "owner/repository"` and `credentials: {"access_token": "…"}`. Jira input uses an HTTPS `base_url`, account `username`, and either `credentials: {"api_token": "…"}` or OAuth `credentials: {"access_token": "…", "refresh_token": "…"}`. Composio accepts only `enabled` and `mcp_endpoint_ref`; its status reflects saved configuration and no MCP network request is made.

Run one queue pass with `python manage.py process_integration_probes`, or use `--continuous --idle-seconds 2` for a worker process. Configure `INTEGRATION_FERNET_KEY` with a generated Fernet key before saving provider credentials.

## Edge cases and security

- Missing or invalid encryption configuration rejects credential writes with a sanitized server error.
- Provider 401/403 and undecryptable stored credentials require reauthorization; raw provider messages are never returned.
- Probe jobs are idempotent per connection credential ciphertext, capped at eight attempts, and recover claims older than two minutes.
- Redirects are rejected to prevent credentials being forwarded to an alternate host. Jira URLs are constrained to Atlassian Cloud.
- A user from another tenant receives no connection/job data. Only active super admins can read or modify integration configuration.
- OAuth refresh-token exchange, GitHub writes, Jira writes, Composio tool execution, AI execution, and billing are outside this slice.

## Models

`IntegrationConnection` stores tenant, provider, enabled state, health, provider endpoint/account/repository references, encrypted credential ciphertext, last probe timestamp/error code, and timestamps. `IntegrationProbeJob` stores tenant/connection references, unique idempotency key, state, retry timing/attempts, safe error code, optional correlation ID, and timestamps. Full database structure is specified in [the schema guide](../../database/integrations-jira-github-composio-schema.md).

## Verification

The feature was exercised with mocked provider behavior. Tests cover authentication, Composio stub configuration, credential encryption/redaction, tenant isolation, successful probes, reauthorization, and retry scheduling. Full-suite and framework/schema checks are recorded in the repository handoff. Live Jira/GitHub checks remain blocked by missing Jira site configuration and rejected GitHub credentials; no secret values were displayed.
