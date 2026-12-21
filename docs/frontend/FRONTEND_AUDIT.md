# Frontend audit

Audit date: 2026-12-21. Audited checkout: `dev` at `b32bca6` before this documentation branch. This is a source inspection; no API server or frontend was running.

## Repository and frontend state

The repository contains a Django REST Framework backend in `server/`, product and schema guides in `docs/`, and an empty `client/` directory on `dev`. There is no `package.json`, lockfile, Next.js install, React install, TypeScript config, route tree, component library, styling system, API client, auth UI, test runner, or frontend build configuration. Therefore the installed Next.js version and package manager are not verifiable yet. The user requires Next.js 16; implementation must establish that version explicitly without changing backend dependencies.

The root `.gitignore` ignores `.agents/`, `.codex`, and `.impeccable/`. `handoff.md` was tracked and not ignored at audit time. This branch adds it to `.gitignore` and removes it from the Git index while preserving its local contents, as required for local-only handoff.

Git status was clean on `dev` before this branch. The working directory is now on `docs/frontend-audit`. `git worktree list` also reports a pre-existing checkout at `/home/rahul-bastia/Desktop/Kestrel-frontend-docs` on `feat/frontend-foundation`. Its status is clean and it is one commit behind `origin/dev`. It was not created, modified, or removed during this audit. No worktree command that creates or removes worktrees was used.

## Design reference

`client/design.md` does not exist on `dev`. [docs/design/DESIGN.md](../design/DESIGN.md) is present and is the root documentation reference indicated by the repository layout. It describes a Loom-inspired light design system. On `feat/frontend-foundation`, `client/docs/DESIGN.md` instead describes a Linear-inspired dark system. The documents differ substantially in palette, typography, spacing, components, and product framing. They are not duplicates. This audit does not overwrite either. `docs/README.md` records the root design document as authoritative for `dev` and calls for owner resolution of the conflicting feature-branch document before UI work.

## Frontend architecture and reusable work

No application architecture or reusable frontend components exist in the `dev` checkout. There is no router to preserve. The frontend must be created under `client/` with Next.js 16 and TypeScript, using the App Router unless a deployment constraint discovered during foundation work justifies another Next.js 16 supported structure. Keep API access centralized and add only dependencies needed by the actual features.

The root design document is marketing-oriented and contains Loom references. Reuse its visual tokens and interaction/accessibility rules while writing Kestrel-specific product UI. Do not reproduce third-party branding or invent product content.

## Verified backend capabilities

The route inventory below comes from `server/config/urls.py` and each app's URL declarations. Request fields, response fields, authentication, and permissions are defined by the corresponding serializers and views. Feature guides under `docs/features/` provide further behavior detail.

| Feature | Implemented endpoints | Verified constraints |
| --- | --- | --- |
| Authentication and profile | `POST /api/auth/signup`; `POST /api/auth/verify-email`; `POST /api/auth/login`; `GET/PATCH /api/onboarding/profile` | Signup queues email and returns 202 without an OTP. Verify accepts a six-digit code and returns signed bearer token, expiry, and organization ID. Login returns a bearer token for verified accounts. Profile calls need bearer auth and organization context. |
| Groups and RBAC | `GET/POST /api/organizations/groups`; `GET /api/organizations/memberships`; `PATCH /api/organizations/memberships/{membership_id}/role` | Tenant scoped. Group creation and role changes require active super-admin membership. List responses are page-number paginated at 25. The last active super-admin cannot be demoted. |
| Invitations | `GET/POST /api/organizations/invites`; `POST /api/invites/accept` | Invite listing/creation is tenant scoped and super-admin only. Creation accepts a batch and returns per-address outcomes. Acceptance checks an authenticated user's email plus invitation ID, organization ID, and raw token. |
| Meetings | `GET/POST /api/organizations/meetings`; `GET /api/organizations/meetings/{meeting_id}`; `POST /api/organizations/meetings/{meeting_id}/cancel`; `POST /api/organizations/meetings/{meeting_id}/room-token`; `POST /api/meetings/guest-room-token` | Member routes require bearer auth and tenant context; guest token is public but capability validated. Room creation is asynchronous. Cancellation is creator or super-admin. No websocket endpoint is declared. |
| Integrations | `GET/POST /api/organizations/integrations`; `DELETE /api/organizations/integrations/{connection_id}`; `POST /api/organizations/integrations/{connection_id}/probe` | Tenant scoped and super-admin only. Credential inputs are write-only; credentials are not serialized. Probe queues a job and returns 202. Composio is a configuration-only stub. |

The backend uses signed bearer tokens expiring after 30 minutes. No refresh or logout endpoint exists. The frontend can end a local session by deleting its token, but cannot revoke/renew server tokens. Tenant-aware endpoints select an organization from membership and use `X-Organization-ID` when necessary. Authorization remains server-enforced. Most list endpoints use `{count,next,previous,results}`. Validation errors are DRF JSON and can be field keyed; handlers also return `detail` errors. Correlation IDs are echoed in `X-Correlation-ID`.

## API and environment gaps

- No OpenAPI schema, API version document, CORS configuration, or frontend API base URL is present. Source serializers/views and feature guides are the current contract authority.
- The backend's `APP_BASE_URL` is used for generated guest links. It is not an API URL setting.
- CORS is not configured in `server/config/settings.py`. Same-origin proxying is a frontend/deployment option to investigate. If cross-origin calls require backend CORS changes, stop and present the minimal blocker and evidence before editing `server/`.
- The local backend `.env` exists but was not read. Prior `handoff.md` reports that Jira URL/configuration is absent, authenticated GitHub credentials were rejected, and LiveKit API configuration was absent. These observations are historical and must be rechecked safely before live integration.
- Signup depends on an email worker and controlled inbox. Meeting readiness depends on a room lifecycle worker and LiveKit. Integration probe completion depends on its worker and provider settings. UI states can show pending/error results, but live success is not established by source inspection.

## Database dependencies

The backend settings declare PostgreSQL through `DATABASE_URL`; the source checkout also contains an ignored local SQLite database used in earlier tests. Models and migrations exist for users/OTP, organizations/groups/memberships/profiles/invitations, meetings/participant snapshots/guest capabilities/lifecycle jobs, integration connections/probe jobs, audit logs, and email outbox deliveries. Schema guides are now grouped under `docs/database/`. Tenant-scoped records are keyed by organization UUIDs with database uniqueness/check constraints and scoped querysets. Frontend types must follow serialized API shapes, not duplicate database models.

## Integration gaps and risks

1. There is no frontend to integrate; all pages, route protection, forms, status surfaces, and tests remain to be built.
2. The design references conflict across `dev` and a pre-existing feature worktree. Resolve before UI implementation.
3. Browser token storage is undecided. A short-lived bearer token with no renewal endpoint needs an explicit threat-model choice; never put secrets in `NEXT_PUBLIC_` variables.
4. CORS and deployment topology are unresolved. Verify local same-origin/proxy behavior before live browser calls.
5. Controlled non-production accounts, inbox access, external credentials, workers, and LiveKit availability are unverified. Do not perform real invitations or external resource mutations without authorization.
6. API payload edge rules should be derived from serializer validation and feature guides during each slice. No client contract types currently exist.
7. The current route declarations omit trailing slashes. Client requests must use those actual paths.

## Testing requirements

No frontend checks exist yet. Once the app is established, inspect actual scripts and run the configured lint, typecheck, unit/component, and production build commands. Add behavior tests for API error mapping, form validation, session expiry, authorization feedback, pagination, asynchronous meeting/probe states, and credential redaction. Real API tests require confirmed non-production configuration and authorized controlled data. Chrome DevTools MCP is connected and provides page listing/navigation, snapshots, interaction, network, and console tools; there is no local app to test yet.

## Skills inspected

Loaded the installed Emil Kowalski design-engineering, Impeccable, Taste, and Pstack skill definitions in `.agents/skills/`. Pstack includes `poteto-mode`, `architect`, `interrogate`, `tdd`, `blast-radius`, `correct`, `show-me-your-work`, `unslop`, and the requested boundary, domain, type, idempotency, reader-load, root-cause, behavior-test, proof, and sequencing principles. These are available for later implementation; no UI work has been done. The Chrome DevTools MCP namespace is available.
