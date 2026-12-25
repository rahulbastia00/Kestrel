# GitHub, Jira, and Composio OAuth connections

## Scope and concepts

Each organization can connect one GitHub workspace and one Jira site through Composio-managed OAuth. Kestrel never accepts personal access tokens, Jira API tokens, or provider URLs in the browser. `COMPOSIO_API_KEY` is read only by the Django server and is never returned to clients or bundled into Next.js.

## Architecture and flows

`IntegrationConnection` is the tenant-owned connection and health record. `POST /api/organizations/integrations/connect` validates an active super admin, derives the Composio `user_id` on the server from the organization and actor IDs, finds or creates a Composio-managed auth config for the toolkit, and starts a link session with a fixed `APP_BASE_URL` callback. The API stores the connected account ID, auth config ID, and derived user ID, then returns only `redirect_url` and `expires_at` alongside the sanitized connection summary.

`GET /api/organizations/integrations` refreshes each enabled connected account from Composio before returning the paginated list. Composio `ACTIVE` maps to `ACTIVE`; `INITIALIZING`, `INITIATED`, `FAILED`, `EXPIRED`, `INACTIVE`, and `REVOKED` map to `NEEDS_REAUTH` with a safe error code. Network failures and 429/5xx responses leave the last known status intact and record a sanitized error code without leaking provider bodies. `DELETE /api/organizations/integrations/{connection_id}` clears local credentials and best-effort revokes the Composio connected account with `revoke_on_delete=true`.

All Composio requests use an 8-second timeout, block redirects, and never log provider response bodies or API keys. Every route first establishes membership in the `X-Organization-ID` tenant; management requires an active `SUPER_ADMIN`, mutations lock the organization and membership rows, and audit events record connect start and disconnect without secrets.

## API contracts

All endpoints require the signed bearer token and `X-Organization-ID`.

| Method and path | Contract |
| --- | --- |
| `GET /api/organizations/integrations` | Paginated connection summaries; super admin only; syncs enabled accounts with Composio. |
| `POST /api/organizations/integrations/connect` | Accepts `{"provider": "GITHUB" | "JIRA"}`; starts a Composio OAuth link session and returns the sanitized connection plus `redirect_url` and `expires_at`. |
| `DELETE /api/organizations/integrations/{id}` | Disables the connection, clears Composio references, and revokes the connected account; returns 204. |

`POST /api/organizations/integrations` (legacy manual credential configuration) and `POST /api/organizations/integrations/{id}/probe` are removed. Requests using the old credential payload receive `405`.

The Next.js client calls `POST /api/kestrel/organizations/integrations/connect` from onboarding and Workspace Settings, then redirects the browser to the returned HTTPS Composio link. Only an active super admin sees connect/disconnect controls.

## Configuration and operations

Set `COMPOSIO_API_KEY` in `server/.env` on the server only. Static `GITHUB_TOKEN`, `JIRA_BASE_URL`, `JIRA_USER_EMAIL`, `JIRA_API_TOKEN`, and `INTEGRATION_FERNET_KEY` are no longer required or read by the integration code. The `process_integration_probes` worker and `start-kestrel.sh` integration-probe worker are removed.

Migration `integrations.0002` drops legacy credential and probe records and removes non-GitHub/Jira Composio rows; `integrations.0003` forces any pre-existing GitHub/Jira connection into `NEEDS_REAUTH` with `reauth_required` so every workspace reconnects through OAuth.

## Edge cases and security

- Missing server-side Composio configuration returns `503` with a sanitized message before any outbound request.
- Composio 401/403, 429, 5xx, malformed responses, and timeouts map to safe `502` errors; no provider body is reflected.
- A browser-supplied `user_id` is ignored because the payload serializer accepts only `provider`; the server derives `kestrel-org-<organization_id>-user-<user_id>`.
- Redirects are rejected for outbound Composio calls, and the browser redirect accepts only `https:` URLs.
- A user from another tenant receives no connection data and cannot disconnect another tenant's connection. Only active super admins can read or modify connection configuration.
- OAuth completion on GitHub/Jira still requires the user to authenticate with the third-party provider. Kestrel does not persist provider OAuth tokens.
- Composio tool execution, AI execution, GitHub/Jira write operations, and billing are outside this slice.

## Models

`IntegrationConnection` stores tenant, provider, enabled state, health, `composio_connected_account_id`, `composio_auth_config_id`, `composio_user_id`, `last_checked_at`, `last_error_code`, and timestamps. The full column list and constraints are in [the schema guide](../../database/integrations-jira-github-composio-schema.md).

## Verification

Backend tests cover authentication, super-admin authorization, tenant isolation, server-derived `user_id`, GitHub/Jira toolkit selection, link-session payloads, legacy payload rejection, safe failure mapping, status synchronization, pending OAuth state, outage resilience, and disconnect revocation. Client tests cover triggers without credential inputs, HTTPS redirect validation, error mapping, disconnect state, and non-super-admin visibility.

Live Chrome DevTools verification on 2026-12-25: Workspace Settings and `/onboarding` rendered GitHub and Jira cards with no horizontal overflow and no console or page errors; Connect GitHub returned `200`, redirected to `https://dashboard.composio.dev/link/...` showing "Composio wants to connect to your GitHub", and persisted a pending connection with a server-scoped user ID; returning to Workspace Settings showed "Authorization pending"; disconnect returned `204` and reset the card to "Not connected"; Connect Jira redirected to a Composio Jira link; no `COMPOSIO_API_KEY` references exist in client source or the production build. Completing third-party OAuth was not performed because it requires an external GitHub/Jira account login.
