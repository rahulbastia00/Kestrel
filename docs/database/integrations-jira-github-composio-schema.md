# Integration connections schema

This schema is current after `integrations.0003_require_composio_reauthorization`.

## `integrations_integrationconnection`

| Column | Type | Null/default | Meaning |
| --- | --- | --- | --- |
| `id` | UUID primary key | not null, generated UUID | Connection identifier. |
| `organization_id` | UUID FK | not null, cascade to organization | Tenant owner. |
| `provider` | varchar(16) | not null | `GITHUB` or `JIRA`. |
| `status` | varchar(16) | not null, `NEEDS_REAUTH` | `ACTIVE`, `RATE_LIMITED`, or `NEEDS_REAUTH`. |
| `enabled` | boolean | not null, true | Whether the connection is active. |
| `composio_connected_account_id` | varchar(255) | not null, empty | Composio connected account identifier; never serialized as a secret. |
| `composio_auth_config_id` | varchar(255) | not null, empty | Composio-managed auth config used for the link session. |
| `composio_user_id` | varchar(255) | not null, empty | Server-derived Composio user ID; not exposed by the API. |
| `last_checked_at` | timestamp with time zone | nullable | Last Composio status sync attempt. |
| `last_error_code` | varchar(64) | not null, empty | Sanitized status or failure code. |
| `created_at`, `updated_at` | timestamp with time zone | not null, auto timestamps | Record timestamps. |

Constraints: unique `(organization_id, provider)`; check `provider` membership in `GITHUB`/`JIRA`; check health status membership in the three supported values. Composite indexes: `(organization_id, created_at)` and `(organization_id, status)`.

## Removed legacy schema

`integrations.0002_remove_integrationprobejob_integration_status_7cc604_idx_and_more` deletes `IntegrationProbeJob` and removes `base_url`, `username`, `target_repo`, `mcp_endpoint_ref`, and `encrypted_credentials` from `IntegrationConnection`. Legacy non-GitHub/Jira rows are deleted before the provider constraint is recreated.

## Relationships

```mermaid
erDiagram
    ORGANIZATION ||--o{ INTEGRATION_CONNECTION : owns
```

## Migration notes

- `integrations.0002` removes the legacy probe model and credential fields.
- `integrations.0003` resets any pre-existing connection to disabled `NEEDS_REAUTH` with `reauth_required`, clearing Composio references so all workspaces reconnect through OAuth.
- Apply after the organization schema migration already required by `integrations.0001`.
