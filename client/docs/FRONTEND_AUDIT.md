# Frontend audit

Audit date: 2026-12-21
Base branch: `dev` at `944a5ea`
Scope: frontend and backend inspection only; no backend files changed.

## Repository and Git state

- The root README describes a Django REST Framework backend and links the feature and schema guides for auth/onboarding, organization groups and invitations, LiveKit meetings, and integrations.
- Backend work is present on `dev` and feature branches. The pre-audit checkout was on `main`, with pre-existing changes to `skills-lock.json`, untracked `.codex/`, and untracked `client/`. Those changes were preserved in the original checkout. This audit uses a linked worktree and the `docs/frontend-audit` branch from `dev`.
- The supplied design reference exists at `client/docs/DESIGN.md`; `client/design.md` does not exist. The supplied file was copied unchanged into this audit worktree and read in full.
- `handoff.md` is tracked by Git and `.gitignore` currently excludes only `.agents/`. It therefore does not meet the requested local-only/ignored condition. It was not edited during this audit.

## Existing frontend architecture

There is no implemented frontend in `client/`. The only file present is the Linear-inspired design reference. No `package.json`, lockfile, source files, route tree, app shell, API client, state management, forms, test configuration, environment example, or frontend deployment configuration exists. Framework and package manager are consequently not selected or installed for the client.

No reusable frontend components or tokens exist. The design document is the only visual authority. It specifies a dark canvas and four surface levels, sparse lavender accent, Linear-like sans typography, 4px spacing base, compact 8px radius controls, responsive navigation and grids, 40px+ touch targets, and visible focus treatment. It was created for a marketing canvas and product screenshots; the Kestrel application is a task-oriented dashboard. Apply its tokens and interaction rules while keeping real Kestrel workflow content and avoiding unsupported marketing content or fabricated product screenshots.

## Backend capabilities verified in code

Backend routes were checked in `server/config/urls.py` and each app's `urls.py`, and request/response behavior was checked in serializers and views. Feature guides provide supporting contracts and lifecycle behavior.

| Capability | Implemented routes | Important contract |
| --- | --- | --- |
| Auth and onboarding | `POST /api/auth/signup`, `POST /api/auth/verify-email`, `POST /api/auth/login`, `GET/PATCH /api/onboarding/profile` | Signup responds `202`; OTP is six digits and delivered asynchronously; verification returns signed bearer token plus organization ID; login returns bearer token; onboarding requires bearer auth and `X-Organization-ID` when tenant selection is ambiguous. No refresh/logout endpoint exists. |
| Groups, membership, invites | `GET/POST /api/organizations/groups`, `GET/POST /api/organizations/invites`, `GET /api/organizations/memberships`, `PATCH /api/organizations/memberships/{id}/role`, `POST /api/invites/accept` | Authenticated tenant routes; super-admin restrictions apply to management actions; list APIs are page-number paginated, default size 25. Invite signup adds invitation, organization, and token fields; the raw token is not returned by invite listing. |
| Meetings | `GET/POST /api/organizations/meetings`, `GET /api/organizations/meetings/{id}`, `POST /api/organizations/meetings/{id}/cancel`, `POST /api/organizations/meetings/{id}/room-token`, `POST /api/meetings/guest-room-token` | Tenant bearer auth except guest token route; create returns `201` and one-time guest capability URLs; room provisioning happens asynchronously; no WebSocket route is implemented. |
| Integrations | `GET/POST /api/organizations/integrations`, `POST /api/organizations/integrations/{id}/probe`, `DELETE /api/organizations/integrations/{id}` | Bearer plus tenant header; super-admin only. Credentials are write-only, responses omit them. Probe is asynchronous and returns `202`. Composio is configuration-only. |

All API paths omit a trailing slash in the current URL configuration. DRF validation errors use structured JSON, commonly field-to-message arrays; safe generic `detail` errors also occur. Status distinctions include `400`, `401`, `403`, `404`, `202`, and `204`, in addition to normal success responses. Correlation IDs are returned via `X-Correlation-ID`.

Authentication is a signed bearer token with a 30-minute expiry. No cookie session, refresh rotation, or refresh endpoint is implemented. Persisting tokens in browser storage needs a deliberate client-side security decision; do not invent refresh behavior. Tenant selection is conveyed through `X-Organization-ID` and independently enforced server-side. Role checks remain server authority.

The backend settings do not configure CORS or CSRF trusted origins. Since API requests use bearer auth, CSRF is not the expected auth mechanism, but cross-origin browser calls still require CORS. Prefer a same-origin development proxy/reverse proxy if available; otherwise document and prove a narrowly scoped development CORS change before relying on cross-origin fetch. Do not modify backend behavior silently.

## Integration gaps

1. Entire frontend application is absent, so every route, component, API call, and test needs implementation.
2. There is no client API base URL setting. Backend local default `APP_BASE_URL` is `http://localhost:3000`; that setting is used by backend-generated guest links, not as a frontend API URL.
3. No evidence of a configured running development/staging backend or controlled test account is available in frontend files. Existing `handoff.md` reports missing Jira URL, rejected GitHub credentials, and absent LiveKit API settings. Avoid reading or printing `.env` secrets; verify availability by safe health/request checks before integration tests.
4. Email OTP delivery is asynchronous and the signup response intentionally does not disclose the code. A usable signup journey depends on a controlled inbox or a separately configured local test mail path; no OTP test shortcut is documented.
5. Meeting room creation and integration probes need workers. A frontend can display provisioning/probe states, but successful provider/room readiness requires worker and external service configuration.
6. There is no frontend test runner or browser workflow. The Chrome DevTools MCP is available with page navigation, snapshot, interaction, network, and console inspection tools.
7. No backend API schema document (OpenAPI/Swagger) was found. App serializers/views and feature guides are the contract sources.

## Existing reusable components

None. Reuse should start with a small set of semantic controls and layout patterns only after the application framework is selected. Avoid adding a general component library unless the framework or an established project decision supports it.

## Technical risks and constraints

- The checkout initially was on `main` and already had user changes. Work must remain on branches based on `dev`; the original dirty checkout is preserved separately from this linked worktree.
- Required frontend stack is unspecified. Choose a minimal TypeScript React framework compatible with expected deployment only after checking repository deployment needs. Do not assume Next.js or invent package scripts.
- No origin URL or deployment target is documented, so backend/API deployment topology and CORS strategy are unresolved.
- Bearer tokens expire after 30 minutes with no renewal API. The app must handle `401` by clearing the session and returning to login; do not build refresh handling.
- Tenant ambiguity requires organization selection/header behavior. Client must not infer authorization solely from hidden routes or role state.
- LiveKit SDK integration requires an installed frontend SDK and reachable service URL. Neither is specified; validate browser support/configuration before implementation.
- User-provided design document is marketing-oriented and mentions Linear-specific UI motifs. Retain its design tokens without reproducing Linear branding or unsupported content.
- Current root `.gitignore` does not ignore `handoff.md`; the file is tracked. Local-only handoff requirements need a separate justified repository-level change and Git untracking. Do not silently perform that change within frontend code.

## Testing requirements

- Inspect chosen package scripts and test configuration before running checks; none currently exist.
- Add behavior-focused tests for the API boundary and user-visible auth, onboarding, tenant, meeting, and integration states.
- Use real HTTP requests against a confirmed non-production backend for each API feature, including unauthenticated and validation failures where safe. Do not run destructive or external side-effect tests against production.
- Do not test invite/OTP completion without a controlled email recipient and worker setup. Do not test provider probes without configured test credentials and worker. Do not claim room joining without LiveKit configuration.
- Use Chrome DevTools MCP for browser workflows and record console and network failures. Test no-session routing and responsive behavior at desktop and mobile sizes.
- Run only scripts discovered in the actual package manifest after implementation. Record unavailable checks as blocked rather than passing.

## Recommended implementation sequence

See [FRONTEND_IMPLEMENTATION_PLAN.md](FRONTEND_IMPLEMENTATION_PLAN.md). Start with a framework and deployment decision, app shell and API boundary, then auth/onboarding, tenant dashboard and organization management, meetings, integrations, and responsive/accessibility polish. Keep each slice independently reviewable and based on verified backend routes.

## Skills and tools inspected

- Loaded installed project skills: Pstack `poteto-mode`, `architect`, `interrogate`, `tdd`, `blast-radius`, `correct`, `show-me-your-work`, `unslop`, and the requested domain/type/boundary/idempotency/reader-load/root-cause/behavior-test/proof/sequencing principles; plus Emil, Impeccable, and Taste.
- Applied Pstack sequencing and proof guidance by auditing before feature work, basing work on `dev`, verifying routes in implementation, and identifying explicit blockers. No code tests were run because no frontend exists.
- Impeccable context command ran once. It reported no PRODUCT.md, no frontend visual implementation, a stale local launcher warning, and repaired hook wiring under the original untracked `.codex/`. That pre-existing directory was not overwritten or removed. The skill reports a newer v4.13.16 is available; update not run.
- Chrome DevTools MCP tools are connected: navigation, page listing, snapshots, click/fill/keyboard, network request listing, and console listing are available. There is no running app to open yet.
