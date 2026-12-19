# Integration connections schema

This schema is introduced by `integrations.0001_initial`.

## `integrations_integrationconnection`

| Column | Type | Null/default | Meaning |
| --- | --- | --- | --- |
| `id` | UUID primary key | not null, generated UUID | Connection identifier. |
| `organization_id` | UUID FK | not null, cascade to organization | Tenant owner. |
| `provider` | varchar(16) | not null | `GITHUB`, `JIRA`, or `COMPOSIO`. |
| `status` | varchar(16) | not null, `NEEDS_REAUTH` | `ACTIVE`, `RATE_LIMITED`, or `NEEDS_REAUTH`. |
| `enabled` | boolean | not null, true | Whether the connection is enabled. |
| `base_url` | varchar(2048) | not null, empty | Validated Jira Cloud site URL. |
| `username` | varchar(254) | not null, empty | Jira account email for API-token auth. |
| `target_repo` | varchar(256) | not null, empty | GitHub owner/repository. |
| `mcp_endpoint_ref` | varchar(256) | not null, empty | Non-secret Composio endpoint reference. |
| `encrypted_credentials` | text | not null, empty | Fernet ciphertext; never serialized. |
| `last_checked_at` | timestamp with time zone | nullable | Last completed probe time. |
| `last_error_code` | varchar(64) | not null, empty | Sanitized probe result. |
| `created_at`, `updated_at` | timestamp with time zone | not null, auto timestamps | Record timestamps. |

Constraints: unique `(organization_id, provider)`; check provider membership in the three supported values; check health status membership in the three supported values. Composite indexes: `(organization_id, created_at)` and `(organization_id, status)`.

## `integrations_integrationprobejob`

| Column | Type | Null/default | Meaning |
| --- | --- | --- | --- |
| `id` | UUID primary key | not null, generated UUID | Job identifier. |
| `organization_id` | UUID FK | not null, cascade to organization | Tenant owner. |
| `connection_id` | UUID FK | not null, cascade to connection | Connection being checked. |
| `status` | varchar(16) | not null, `PENDING` | Pending, processing, completed, or failed. |
| `idempotency_key` | varchar(256) | not null, globally unique | Deduplicates a connection/credential probe. |
| `attempts` | small positive integer | not null, 0 | Claimed attempts, constrained to 0–8. |
| `available_at` | timestamp with time zone | not null | Retry eligibility. |
| `claimed_at` | timestamp with time zone | nullable | Worker claim time; used for stale-claim recovery. |
| `last_error_code` | varchar(64) | not null, empty | Sanitized result only. |
| `correlation_id` | UUID | nullable | Request trace reference. |
| `created_at`, `updated_at` | timestamp with time zone | not null, auto timestamps | Record timestamps. |

Constraints: unique `idempotency_key`; check status is one of the four job states; check attempts between 0 and 8. Composite indexes: `(status, available_at)`, `(organization_id, created_at)`, and `(organization_id, status)`.

## Relationships

```mermaid
erDiagram
    ORGANIZATION ||--o{ INTEGRATION_CONNECTION : owns
    ORGANIZATION ||--o{ INTEGRATION_PROBE_JOB : scopes
    INTEGRATION_CONNECTION ||--o{ INTEGRATION_PROBE_JOB : schedules
```

Migration note: apply `integrations.0001_initial` after the organization schema migration. No migrations have been applied to the configured PostgreSQL database for this work.
