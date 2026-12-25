# Kestrel Project Development History and Reading Roadmap

This document is a verified guide to Kestrel's development history, current architecture, code-reading order, implemented features, remaining work, and human verification steps. It is written for a developer who wants to understand the repository without relying on an AI coding agent.

**Verification snapshot:** 2026-12-24. The detailed audit below was originally captured at `1928835`; later commits and feature branches are summarized in [Current state update](#current-state-update--2026-12-24-frontend-build-out). Historical claims below come from Git objects, source files, tests, and commands actually run; they do not come from commit messages alone.

**Status labels used in this document:**

- **Implemented and verified** — code exists, is reachable, and was exercised by automated tests and/or the live checks described in [Section H](#section-h--human-verification-checklist).
- **Implemented, externally unverified** — code and tests exist, but the real external service or browser media path was not exercised in this session.
- **Partially implemented** — a usable slice exists, but an endpoint, UI surface, or part of the contract is missing.
- **Planned, not implemented** — discussed in existing plans or required by the product, but no implementation exists in the repository.
- **Replaced or retired** — superseded by a later decision or removed from the active tree.

Existing feature, schema, API, design, and frontend documents remain authoritative for their own scope. This document links to them instead of duplicating their full contents.

---

## Current state update — 2026-12-24 frontend build-out

This section supersedes older statements below that say the workspace shell, organization UI, profile, meetings, calendar, or guest route do not exist, or that embedded LiveKit media, profile email change, Composio OAuth connections, multi-group invites, and invite resend/revoke are absent. The earlier sections are retained as a dated audit of the backend/startup state at `1928835`.

- **Workspace authentication foundation:** commit `58c1e5f`, merged in `3951713`. Added `GET /api/auth/me`, `POST /api/auth/resend-otp`, invitation-aware signup, HttpOnly organization selection, allowlisted `/api/kestrel/[...path]` proxy, `/workspace`, `/onboarding`, and shell. The previously uncommitted backend hardening fixes from the audit were incorporated before/with this slice.
- **Organization/RBAC management:** commit `958658d`, merged in `83591ac`. Added `/members`, `/groups`, `/invites`, public `/invite` acceptance, invitation link generation using `APP_BASE_URL`, pagination proxy support, and real role/group/invite flows with no unsupported mutations. See [ORGANIZATION_RBAC_REPORT.md](frontend/ORGANIZATION_RBAC_REPORT.md).
- **Application shell, dashboard, profile:** commit `c7de4fd`, merged in `1ec2127`. Added icon-rail hover/pin sidebar, reusable breadcrumb header, `/profile`, `/profile/edit`, `/settings/account`, optional safe avatar, dynamic setup checklist, real-data dashboard chart/calendar/stats, and meeting entry actions. See [APP_SHELL_DASHBOARD_PROFILE_REPORT.md](frontend/APP_SHELL_DASHBOARD_PROFILE_REPORT.md).
- **Meetings, calendar, guest access:** feature branch `feat/meetings-calendar` from `1ec2127`. Added `/meetings`, `/meetings/new`, `/meetings/[id]`, `/calendar` (FullCalendar 6.1.19), public `/meeting/guest`, meeting/calendar components and tests, and a narrowly public guest-room-token proxy exception. Verified against isolated Django/Next/SQLite; backend source unchanged. Merged locally into `dev` at `b3bcb55`. See [MEETINGS_CALENDAR_REPORT.md](frontend/MEETINGS_CALENDAR_REPORT.md).
- **Team management refinement:** feature branch `feat/team-management-refinement` from `b3bcb55`. Unified Members, Groups, and Invitations under `/team/*` with shared tabs, client-side directory search/filter/pagination, member/group detail routes with derived read-only data, shared bulk Invite Members workflow, accessible action menus and confirmations, legacy `/members`/`/groups`/`/invites` redirects, and explicit unsupported-action notes. Verified against isolated Django/Next/SQLite; backend source unchanged. See [TEAM_MANAGEMENT_REPORT.md](frontend/TEAM_MANAGEMENT_REPORT.md).
- **Refinement deltas, slices 1–4:** `fix/sidebar-hover-shell` (merge `03e6cb8`), `feat/auth-profile-otp-email` (merge `3e31926`), `feat/composio-oauth-mcp` (merge `ff0e0dd`), and `feat/invites-multigroup-actions` (merge `96ace88`) are merged into `dev` only; `feat/livekit-embedded-media` is the final slice under manual verification. The sidebar shell hover/pin fix, `/settings/workspace`, password visibility toggles, shared profile/settings tabs, OTP email change with token-version invalidation, Composio GitHub/Jira OAuth connect/list/disconnect with server-only `COMPOSIO_API_KEY`, mandatory multi-group invitations with resend/revoke row actions and delivery telemetry, and embedded LiveKit member/guest rooms with provisioning polling, media controls, and external new-tab option are implemented. Static GitHub/Jira token dependencies and legacy probes are removed; `RESEND_API_KEY` and the Resend outbox path remain intact.
- **Backend gaps:** remaining capabilities are catalogued in the ten-part [BACKEND_CAPABILITY_GAP_REPORT.md](frontend/BACKEND_CAPABILITY_GAP_REPORT.md); the five refinement deltas are implemented, while unrelated gaps remain unapproved.
- **Current checks:** frontend lint, typecheck, 69 Vitest tests across 6 files, and production build pass; latest backend run is 82 Django tests passing with system check and migration drift check clean. Live Chrome DevTools checks verified embedded LiveKit member/guest media, provisioning polling, toggles, screen share, leave cleanup, and responsive bounds against local LiveKit; external inbox delivery/bounce callbacks and third-party OAuth completion remain unverified.
- **Current limitations:** no meeting edit/delete/reschedule, participant/guest mutation, group rename/delete/member assignment, member suspend/remove, organization rename, or guest-capability listing; unsupported controls are disabled/omitted and documented. Real external Resend inbox verification and third-party GitHub/Jira OAuth consent require external accounts.

---

## Section A — Project evolution

### A.1 What Kestrel is for

Kestrel is intended to be a multi-tenant B2B workspace platform. Organizations need isolated identity, membership, roles, meeting rooms, integration configuration, and organizational records. The current repository implements the backend foundation for those responsibilities plus the Next.js workspace, team management, meeting/calendar/embedded LiveKit, profile/email-change, and Composio OAuth interfaces described in the current status summary above and the feature guides.

The product contract is recorded in [docs/PRODUCT.md](PRODUCT.md) and the visual direction in [docs/design/DESIGN.md](design/DESIGN.md). The backend is the authority for identity, tenant membership, and authorization. The browser must call HTTP APIs rather than read the database or infer permissions from presentation state.

### A.2 Chronological evolution

| Period / milestone | What existed before | What changed | Current status |
| --- | --- | --- | --- |
| **2026-12-18 — repository start (`61afc46`)** | Empty repository except a one-line README ("Just started"). | Initial commit only. No application code, environment template, or schema existed. | **Replaced** by the backend slice commits that followed. |
| **2026-12-19 — secret hygiene and preflight (`d4b90c8`, `c9d1c1e`)** | Minimal repository. | Added `server/.gitignore` protecting `.env` and secrets; added local ignored `handoff.md` and recorded backend preflight results. | **Still active** in current `.gitignore` rules and environment strategy. |
| **2026-12-19 — authentication slice (`50e9ce1`, `72d616b`)** | No Django application. | Created Django project under `server/`, DRF signed bearer authentication, email/password signup, six-digit OTP verification, onboarding profile, email outbox model/worker, organization bootstrap, audit log, and test suite. Original docs lived under `docs/` and `docs/db/`. | **Partially extended** by the RBAC/meeting/integration slices and frontend auth slice; still present. |
| **2026-12-19 — RBAC, groups, and invitations (`07d525a` through `ddd7b25`)** | One bootstrap organization/membership per verified account. | Added groups, membership roles, invitations, invite-bound signup/verification, role changes, tenant-scoped permissions, and audit entries. Commit `60969ee` fixed tenant profile resolution through memberships. Feature/schema docs moved into their present conceptual areas later. | **Implemented and verified**; management is limited to the routes that exist (for example, no group rename/delete route). |
| **2026-12-19 — LiveKit meetings (`391de1b` through `84349e1`)** | No meeting or LiveKit code. | Added meeting, participant snapshot, guest capability, and room-lifecycle job models; instant/scheduled creation; cancellation; member and guest room-token APIs; LiveKit SDK adapter; lifecycle worker; reconciliation command; tests. | **Implemented and verified** for creation/detail/cancellation/tokens/room lifecycle; frontend meeting/calendar/guest UI and embedded LiveKit media were added by later slices. No meeting update endpoint exists. |
| **2026-12-19 — integrations (`e3ab1f2` through `944a5ea`)** | No integration configuration or probe worker. | Added encrypted Jira/GitHub credentials, tenant-scoped connection configuration, Composio configuration stub, read-only provider probes, retry worker, and tests. | **Superseded by Slice 3 `feat/composio-oauth-mcp`**: Composio-managed GitHub/Jira OAuth connect/list/disconnect replace static credentials and probes; third-party OAuth consent completion remains external. |
| **2026-12-19 — main merge setup (`6131d67`, `4ce9a4a`)** | `dev` contained the backend slices; `main` had the initial commit. | `initial setup` added root/server ignore rules and `skills-lock.json`; `4ce9a4a` merged `dev` into `main`. | **Still present**; `main` was not changed again. |
| **2026-12-21 — frontend audit and documentation organization (`31575fc`, `bbc3b6b`, `b32bca6`, `1beaa31`)** | Backend docs and implementation only; conflicting `client/docs/DESIGN.md` draft in a separate branch. | Added frontend audit/implementation plan, reorganized canonical docs into `docs/features/`, `docs/database/`, `docs/api/`, and `docs/architecture/`, selected the Loom-inspired light design (`docs/design/DESIGN.md`), and removed the rejected Linear-style design from the separate worktree in `9852dad`. | **Current documentation structure**; the separate worktree/branch `feat/frontend-foundation` is preserved and not merged into `dev`. |
| **2026-12-21 — Next.js 16 authentication slice (`3c5fa52`, `ec77a47`, `1928835`)** | No frontend application in `dev`. | Added Next.js 16.5.3 App Router client with login, signup, email verification, completion screen, server-side API route handler, HttpOnly cookies, responsive styling, component tests, and frontend guides. | **Implemented and verified** for the authentication slice; workspace pages are not implemented. |
| **2026-12-24 — local verification fixes (uncommitted)** | Backend/startup/doc issues found during discovery and live testing. | Fixed malformed tenant header 500, missing-profile 500, stale terminal probe-job requeue; added regression tests; added `start-kestrel.sh`; updated startup docs. | **Uncommitted working-tree changes**; see [Uncommitted work](#uncommitted-work-2026-12-24). No commit or push was made. |
| **2026-12-24 — workspace auth foundation (`58c1e5f`, merge `3951713`)** | Auth-only frontend at `1928835`. | Added membership discovery, resend OTP, organization selection/session proxy, `/workspace`, `/onboarding`, protected `(app)` layout, and backend hardening. | **Implemented and verified**; see [WORKSPACE_AUTH_FOUNDATION_REPORT.md](frontend/WORKSPACE_AUTH_FOUNDATION_REPORT.md). |
| **2026-12-24 — organization RBAC (`958658d`, merge `83591ac`)** | Workspace shell only. | Added `/members`, `/groups`, `/invites`, `/invite` acceptance, invitation link fix, pagination forwarding, and RBAC tests. | **Implemented and verified** within existing backend contracts; see [ORGANIZATION_RBAC_REPORT.md](frontend/ORGANIZATION_RBAC_REPORT.md). |
| **2026-12-24 — shell, dashboard, profile (`c7de4fd`, merge `1ec2127`)** | Basic workspace shell/nav. | Added collapsible icon rail, breadcrumb header, profile/account routes, safe avatar, setup checklist, and real-data dashboard aggregation. | **Implemented and verified**; see [APP_SHELL_DASHBOARD_PROFILE_REPORT.md](frontend/APP_SHELL_DASHBOARD_PROFILE_REPORT.md). |
| **2026-12-24 — meetings, calendar, guest (`feat/meetings-calendar`)** | Dashboard links but no meeting UI or guest route. | Added meeting list/create/detail/cancel/join, FullCalendar calendar, public guest route, proxy guest exception, tests. | **Implemented and verified** in isolated stack and merged locally into `dev`; see [MEETINGS_CALENDAR_REPORT.md](frontend/MEETINGS_CALENDAR_REPORT.md). |
| **2026-12-24 — team management refinement (`feat/team-management-refinement`)** | Separate `/members`, `/groups`, `/invites` pages with backend-paginated lists. | Unified `/team/*` section, member/group detail views, client-side directory search/filter/pagination, shared bulk invite workflow, legacy redirects, tests. | **Implemented and verified** in isolated stack; see [TEAM_MANAGEMENT_REPORT.md](frontend/TEAM_MANAGEMENT_REPORT.md). |

### A.3 Current implementation status by capability

#### Implemented and verified

- **Authentication:** signup validation, password hashing/validators, 10-minute six-digit OTP with pepper and attempt/request limits, email outbox encryption, email verification, 30-minute signed bearer tokens, missing/tampered/expired token rejection, login, and tenant-aware onboarding profile read/update.
- **Frontend authentication:** `/login`, `/signup`, `/verify-email`, `/auth/complete`, `/api/auth/[action]` route handling, HttpOnly/SameSite cookies, session persistence across reload, logout cookie clearing, protected-route redirect, basic responsive layout, and error rendering.
- **RBAC and tenant isolation:** `SUPER_ADMIN` and `MEMBER` roles, active-membership checks, single-membership default tenant selection, explicit `X-Organization-ID` validation, malformed-header 403 behavior, super-admin-only group creation/invitation/role mutation/integration management, last-super-admin demotion protection, invite acceptance binding, and cross-organization 403/404 checks.
- **Meetings and LiveKit:** instant and scheduled meeting creation, participant snapshots, optional hashed guest capabilities with URL-fragment tokens, meeting list/detail/cancel, creator-or-super-admin cancellation, live room token minting for invited members and guests, invalid/non-participant/canceled-meeting denial, worker creation/deletion of real local LiveKit rooms, and one-shot reconciliation.
- **Background workers:** continuous email outbox worker, room lifecycle worker, and integration probe worker; idempotent job/outbox records, retry limits, stale-claim recovery, exponential backoff, failed-safe missing-Resend-key behavior, and live worker processing of created test work.
- **Integrations:** encrypted credentials, tenant-scoped GitHub/Jira/Composio records, read-only GitHub/Jira probes, connection disable/credential clear, manual probe requeue after terminal status, member denial, and real GitHub 401 handling with a synthetic invalid token.
- **Observability/audit:** correlation IDs on requests/responses/worker logs, append-only `AuditLog` model, and structured logging configuration.

#### Implemented, externally unverified or only partially verified

- **Successful Resend email delivery:** verified live on 2026-12-24 with a verified Resend sender domain after fixing the outbox request to send an explicit `User-Agent` header (Resend's Cloudflare returned 403 Error 1010 for Python's default `Python-urllib` User-Agent). The earlier empty-key local run verified the safe `missing_api_key` failure path; unit tests mock delivery/retry behavior and assert the User-Agent header. The `from` address must belong to a verified Resend domain.
- **Jira provider probe:** code and automated tests exist; no live Jira site/token was exercised. GitHub probing was exercised live only with an invalid synthetic token, which correctly produced `401`/`NEEDS_REAUTH`.
- **LiveKit media session in a browser:** verified live on the local configured LiveKit stack in Slice 5 — member and guest views embedded `livekit-client@2.26.3`, joined the same room with two participants, enabled camera/mic, screen-shared, toggled media off, left cleanly, and exposed the external `meet.livekit.io/custom` option. External LiveKit Cloud accounts were not exercised.
- **Email outbox payload extraction helper** used during live auth verification was a temporary local test utility, not product code.

#### Partially implemented

- **Frontend:** authentication, password visibility toggles, OTP resend, OTP login-email change, shared profile/settings tabs, organization chooser, profile onboarding, the authenticated workspace shell, unified Team Management pages (`/team/members`, `/team/groups`, `/team/invitations`, `/team/invite`, and detail routes; legacy `/members`, `/groups`, `/invites` redirect), invitation acceptance (`/invite`), mandatory multi-group invite creation and resend/revoke row actions, Workspace Settings with Composio GitHub/Jira OAuth cards and workspace switcher, meetings, calendar, public guest access, provisioning polling, and embedded LiveKit member/guest rooms with external new-tab option exist. There is no notification center, server analytics, or meeting edit/delete/reschedule UI.
- **RBAC administration:** list/create groups, list/create multi-group invitations, invite resend/revoke, list memberships, change membership role, and accept invitation exist. There are no group update/archive/delete, membership suspend/remove, or organization rename routes.
- **Authentication lifecycle:** login, signup, verify, resend-OTP (30-second cooldown, max 3 resends), authenticated membership discovery (`/api/auth/me`), and verified OTP login-email change with `token_version` invalidation exist. There is no password-reset, token-refresh, or token-revoke/logout API.
- **Integrations:** Composio-managed GitHub/Jira OAuth connect, status sync, and disconnect exist with server-only `COMPOSIO_API_KEY` and server-derived user IDs; legacy static credentials/probes are removed. Provider consent completion requires an external GitHub/Jira login.
- **Meeting modification:** create/list/get/cancel/room-token and guest-room-token exist, with embedded LiveKit media in the frontend; there is no `PATCH`/`PUT` meeting update endpoint. Cancellation is a state transition, not a general update API.

#### Planned, not implemented

- Organization/role discovery and selection contract needed for correct routing of multi-organization users.
- Workspace shell and authenticated organization pages.
- Meeting creation/detail/guest UI and browser LiveKit client.
- Integration management UI and invite acceptance frontend route.
- Server-side logout/revocation or short-lived refresh flow if the product requires immediate token invalidation.
- Dedicated health endpoint (existing logs showed an unidentified caller requesting `/health` and receiving 404; no `/health` route is declared).
- Metering/CI/worker supervision beyond the local startup script.

#### Replaced or retired

- The initial one-line repository state is historical only.
- The conflicting Linear-inspired `client/docs/DESIGN.md` was removed in `9852dad` on the separate `feat/frontend-foundation` worktree; [docs/design/DESIGN.md](design/DESIGN.md) is the authoritative design reference.
- Early docs paths such as `docs/db/*` and root-level feature guides were reorganized into `docs/database/`, `docs/features/`, `docs/api/`, and `docs/architecture/` in the frontend audit commit `1beaa31`.
- Earlier verification reports under `docs/frontend/` describe a 2026-12-21 slice (including SQLite/port-3001 limitations). Treat them as dated evidence snapshots, not the current verification result. This document records the 2026-12-24 verification.

### A.4 Technical limitations visible in the current implementation

- Login returns only `access_token`, `token_type`, and `expires_in`; it does not return organization memberships or roles. Verify-email is the only auth response that includes an `organization_id`.
- Logout is a Next.js route handler that clears cookies; the backend has no revoke endpoint, so an already issued bearer token remains valid until its 30-minute expiry.
- Auth endpoints share one `auth` throttle scope (`10/hour` per client IP), which can intentionally throttle repeated real attempts from the same local IP; restarting the local Django process clears in-memory development throttle state without changing the configured security policy.
- Local LiveKit verification used the running container's local development credentials configured in `server/.env` (a 6-byte HMAC secret), which produces PyJWT `InsecureKeyLengthWarning`. Those credentials are for local development only and must not be used for production.
- `start-kestrel.sh` does not provision PostgreSQL. It validates configuration, checks database connectivity/migration state, reuses a matching local Kestrel Next process or starts one, reuses/starts a LiveKit container, and supervises local API/worker processes.

---

## Section B — Git development history

### B.1 Repository history scope and limitations

Observed facts on 2026-12-24:

- Current branch: `dev`, `HEAD` at `1928835` (`docs(frontend): correct review history details`), four commits ahead of local `origin/dev` at `b32bca6` before this session's uncommitted changes.
- No Git tags exist.
- There are 34 commits across all local refs and 28 commits on `dev`.
- Commit dates span 2026-12-18 through 2026-12-21; the 2026-12-24 fixes are uncommitted.
- Branches present: `main`, `dev`, `chore/backend-preflight`, `docs/frontend-audit`, `feat/auth-otp-onboarding`, `feat/rbac-groups-invites`, `feat/livekit-meetings`, `feat/integrations-jira-github-composio`, `feat/next16-foundation`, `feat/frontend-foundation` (separate worktree), plus remote-tracking branches and a stash ref.
- No pull-request history is stored in the repository. Nothing in Git proves GitHub PR numbers or reviews, so none are invented here.
- A separate worktree exists at `/home/rahul-bastia/Desktop/Kestrel-frontend-docs` on `feat/frontend-foundation`; it is preserved and was not merged into `dev`.

Useful inspection commands:

```sh
git log --all --graph --oneline --decorate --date-order
git log --all --format='%h %p %ad %s' --date=short
git branch -a -vv
git worktree list
git show --stat <commit>
git log --follow --oneline -- <path>
```

### B.2 Chronological commit table

The "Branch/ref" column uses the refs actually present or the branch that introduced the change. Commits with no surviving branch label are marked as such.

| Milestone | Branch/ref | Commit(s) | Feature/change and purpose | Important files |
| --- | --- | --- | --- | --- |
| Repository start | not decorated (root) | `61afc46` `first commit` | Empty repository bootstrap; README had one line. Not a functional slice. | `README.md` |
| Secret protection / preflight | `chore/backend-preflight` (`c9d1c1e`) | `d4b90c8` `chore: protect backend secrets in git`; `c9d1c1e` `docs: record backend preflight results` | Ignore local env/secrets; record environment findings and handoff notes. The ignore pattern still protects `.env`. | `handoff.md` (ignored, local-only), `server/.gitignore` |
| Auth slice implementation | `feat/auth-otp-onboarding` (`72d616b`) | `50e9ce1` `feat(auth): add otp onboarding api`; `72d616b` `docs: record auth slice delivery` | Introduce Django project, signed bearer auth, OTP onboarding, outbox and worker, organization bootstrap, audit log, and auth tests. | `server/config/settings.py`, `server/accounts/*`, `server/notifications/*`, `server/core/*`, `server/organizations/models.py`, `server/accounts/tests/test_auth_api.py` |
| RBAC slice | `feat/rbac-groups-invites` (`7d0cdc3`), merged by `ddd7b25` | `07d525a` prepare handoff; `0af9fba` `feat(orgs): add groups memberships and invitations`; `0f040d0`; `60969ee` `fix(auth): resolve tenant profiles through memberships`; `7d0cdc3`; `ddd7b25` merge | Add groups, memberships, invitations, invite-bound onboarding, super-admin mutation guards, last-super-admin protection, tenant header permission; fix profile lookup through membership. | `server/organizations/models.py`, `permissions.py`, `serializers.py`, `views.py`, `server/accounts/services.py`, `server/organizations/tests/test_invite_api.py` |
| LiveKit meetings slice | `feat/livekit-meetings` (`ad065d1`), merged by `84349e1` | `391de1b` prepare handoff; `ac843c5` `feat(meetings): add tenant scoped LiveKit meetings`; `ad065d1` docs; `84349e1` merge | Add meetings, snapshots, guest capabilities, lifecycle jobs, LiveKit API client, token APIs, lifecycle worker/reconciler, tests. | `server/meetings/models.py`, `services.py`, `livekit.py`, `jobs.py`, `views.py`, `serializers.py`, `management/commands/*`, `server/organizations/tests/test_meeting_api.py` |
| Integrations slice | `feat/integrations-jira-github-composio` (`1b5c8fd`), merged by `d45ea0b` | `e3ab1f2` prepare handoff; `1b5c8fd` `feat(integrations): add tenant-scoped provider probes`; `d45ea0b` merge; `7275d55`, `9ef9383`, `944a5ea` handoff cleanup | Add encrypted Jira/GitHub configuration, Composio config stub, probe jobs/policies/worker, tenant-scoped views and tests. | `server/integrations/models.py`, `secrets.py`, `probes.py`, `services.py`, `views.py`, `management/commands/process_integration_probes.py`, `server/organizations/tests/test_integration_api.py` |
| Main bootstrap and merge | `main` (`4ce9a4a`), base parent not decorated | `6131d67` `initial setup`; `4ce9a4a` `Merge branch 'dev'` | Add root ignore/`.codex`/skills lock details and merge backend `dev` into `main`. | `.gitignore`, `server/.gitignore`, `skills-lock.json` |
| Frontend audit | `docs/frontend-audit` (`31575fc`), merged into `dev` ancestry by `bbc3b6b` | `31575fc` `docs(frontend): record audit and implementation plan`; `bbc3b6b` merge | Audit existing frontend/backend boundary, add implementation plan, and start documentation reorganization. | `docs/frontend/*`, `docs/architecture/*`, `docs/api/*` |
| Location/design adjustment | `origin/dev` (`b32bca6`) | `b32bca6` `location modified` | Move the authoritative design guide into `docs/design/DESIGN.md` and remove the conflicting client draft from the main tree. | `docs/design/DESIGN.md`, `.gitignore` |
| Canonical docs organization | `dev` ancestry | `1beaa31` `docs: audit frontend and organize project guides` | Move schema/feature docs into canonical directories, add API/architecture summaries, remove root `handoff.md`, add initial frontend audit/plan. | `docs/README.md`, `docs/api/*`, `docs/architecture/*`, `docs/features/*`, `docs/database/*` |
| Next.js auth slice | `feat/next16-foundation` (`3c5fa52`) | `3c5fa52` `feat(frontend): add API-backed authentication experience` | Add Next.js 16 client, auth pages/forms, API proxy route handler, HttpOnly cookie session handling, tests, frontend setup and reports. | `client/package.json`, `client/src/app/*`, `client/src/components/auth/*`, `client/src/lib/auth/*`, `client/tests/login-form.test.tsx`, `docs/frontend/FRONTEND_SETUP.md` |
| Frontend review docs | `dev` | `ec77a47` `docs(frontend): add human review guide`; `1928835` `docs(frontend): correct review history details` | Add and correct the human review guide and documentation index. | `docs/frontend/FRONTEND_HUMAN_REVIEW_GUIDE.md`, `docs/README.md` |
| Separate design-doc removal | `feat/frontend-foundation` (separate worktree, not merged) | `9852dad` `docs: remove conflicting client design reference` | Delete the rejected Linear-inspired `client/docs/DESIGN.md` only in that worktree; preserve the worktree's other files. | `client/docs/DESIGN.md` in that worktree |
| Workspace auth foundation | `feat/workspace-auth-foundation` (`58c1e5f`), merged by `3951713` | `58c1e5f` `feat: add workspace auth foundation and OTP resend`; `3951713` merge | Add `/api/auth/me`, resend OTP, invitation-aware signup, organization session/proxy handlers, `/workspace`, `/onboarding`, shell. | `server/accounts/*`, `client/src/app/api/*`, `client/src/app/(app)/*`, `client/tests/workspace.test.tsx` |
| Organization/RBAC management | `feat/organization-rbac` (`958658d`), merged by `83591ac` | `958658d` `feat: add organization RBAC management and invite acceptance`; `83591ac` merge | Add Members/Groups/Invitations routes, invite acceptance route, pagination proxy, invitation link generation. | `client/src/app/(app)/{members,groups,invites}/*`, `client/src/app/invite/*`, `client/src/components/app/*`, `server/organizations/views.py` |
| App shell, dashboard, profile | `feat/app-shell-profile` (`c7de4fd`), merged by `1ec2127` | `c7de4fd` `feat: refine app shell dashboard and profile experience`; `1ec2127` merge | Add hover/pin icon sidebar, breadcrumb AppHeader, profile/account routes, safe avatar, setup checklist, real-data dashboard. | `client/src/components/app/{app-shell,app-header,profile-menu,avatar,dashboard}/*`, `client/src/app/(app)/{profile,settings}/*`, `client/src/lib/meetings/*` |
| Meetings, calendar, guest access | `feat/meetings-calendar` | uncommitted at this report update; conventional commit and merge to local `dev` follow | Add meeting list/create/detail/cancel/join, FullCalendar views, public guest route, tests. | `client/src/app/(app)/{meetings,calendar}/*`, `client/src/app/meeting/guest/*`, `client/src/components/meetings/*`, `client/src/components/ui/confirm-dialog.tsx` |
| Stash-only state | `refs/stash` | `08b4a57` and parent objects | Local stash created before the frontend work; not part of `dev`. Do not assume its content is production state. | not on current branch |

### B.3 Historical working tree before workspace foundation (2026-12-24 audit)

> **Historical note:** this section recorded the working tree at `1928835`. Those backend fixes and startup docs were subsequently incorporated into the workspace-auth foundation commits (`58c1e5f`). Current uncommitted feature work is on `feat/meetings-calendar` and is documented above and in its feature report.

The audit listed these changes in the working tree at that time:

| File | Purpose |
| --- | --- |
| `start-kestrel.sh` (untracked, executable) | Rebuilt local startup orchestrator with env validation, safe port/client reuse checks, DB/migration preflight, LiveKit probe, readiness waits, and process cleanup. |
| `README.md` (modified) | Added local development stack startup documentation. |
| `server/organizations/permissions.py` (modified) | Reject malformed `X-Organization-ID` with 403 instead of a 500. |
| `server/accounts/views.py` (modified) | Return 404 when a user has no onboarding profile instead of a 500 on PATCH. |
| `server/integrations/services.py` (modified) | Requeue terminal probe jobs on manual probe. |
| `server/notifications/outbox.py` (modified) | Send an explicit `User-Agent: Kestrel/1.0` header so Resend accepts outbox requests. |
| `server/notifications/tests/test_outbox.py` (modified) | Assert the Resend request carries the explicit User-Agent header. |
| `server/accounts/tests/test_auth_api.py` (modified) | Add missing-profile 404 and expired-token 401 regression tests. |
| `server/organizations/tests/test_invite_api.py` (modified) | Add malformed tenant-header 403 regression test. |
| `server/organizations/tests/test_integration_api.py` (modified) | Add requeue-after-completion regression test. |
| `docs/PROJECT_DEVELOPMENT_HISTORY_AND_READING_ROADMAP.md` (new, this document) | Development history, architecture diagrams, reading order, feature map, roadmap, known issues, and verification checklist. |
| `docs/README.md`, `docs/architecture/system-overview.md` (modified) | Link this guide and correct stale current-state wording without removing historical documents. |

To inspect the current uncommitted delta:

```sh
git status --short
git diff -- README.md server
git diff --stat
```

---

## Section C — Architecture documentation

### C.1 High-level system architecture

Kestrel has a Next.js App Router client in `client/`, a Django/DRF API in `server/`, PostgreSQL persistence, three background management-command workers, and a LiveKit server. The browser never talks directly to PostgreSQL or LiveKit's admin API; it talks to Next.js, which either renders pages or proxies auth requests to Django, and the browser ultimately receives short-lived LiveKit room JWTs for media clients.

```mermaid
flowchart LR
    Browser["Human browser"] -->|HTTP pages and /api/auth/*| Next["Next.js 16 client<br/>client/"]
    Next -->|KESTREL_API_URL server-side fetch| Django["Django REST API<br/>server/"]
    Django -->|Django ORM| Postgres[("PostgreSQL")]
    Django -->|Hash / encrypt / signed tokens| Crypto["Django signing, password hashing,<br/>Fernet outbox and integration keys"]
    Django -->|Create Meeting rows and jobs| Postgres

    Outbox["process_email_outbox worker"] -->|Claim EmailDelivery| Postgres
    Outbox -->|HTTPS POST if key configured| Resend["Resend email API"]
    RoomWorker["process_room_lifecycle worker"] -->|Claim RoomLifecycleJob| Postgres
    RoomWorker -->|LiveKit server API| LiveKit["LiveKit server<br/>local Docker or external"]
    ProbeWorker["process_integration_probes worker"] -->|Claim IntegrationProbeJob| Postgres
    ProbeWorker -->|Read-only HTTPS probes| Providers["GitHub / Jira APIs"]
    Reconcile["reconcile_livekit_rooms<br/>one-shot command"] -->|Read / delete stale rooms| LiveKit
    Reconcile --> Postgres

    Browser -.->|Guest/member room JWT + WebSocket media| LiveKit
```

Key ownership boundaries:

- **Next.js** owns page rendering, client-side form state, and the browser cookie boundary. It does not contain business permissions.
- **Django API** owns authentication, tenant selection, RBAC, validation, encrypted credential storage, token minting, and database transactions.
- **PostgreSQL** owns durable state, uniqueness/check constraints, outbox/job queues, and audit logs.
- **Workers** own asynchronous external I/O. They do not expose HTTP endpoints.

Canonical broader descriptions: [system overview](architecture/system-overview.md), [backend architecture](architecture/backend-architecture.md), [frontend architecture](architecture/frontend-architecture.md), and [database architecture](architecture/database-architecture.md).

### C.2 Frontend-to-backend request flow

```mermaid
sequenceDiagram
    actor User
    participant Form as React auth form
    participant Proxy as Next route handler<br/>/api/auth/[action]
    participant API as Django DRF view
    participant DB as PostgreSQL
    participant Worker as Email outbox worker

    User->>Form: Submit email/password/code
    Form->>Proxy: fetch POST /api/auth/{action}<br/>JSON body
    Proxy->>Proxy: Local payload validation
    Proxy->>API: POST /api/auth/{action}
    API->>API: Serializer validation
    API->>DB: Transaction write/read
    API-->>Proxy: JSON response/status
    Proxy->>Proxy: Set/delete HttpOnly cookies
    Proxy-->>Form: Safe JSON + status
    Form-->>User: Navigate or accessible error
    API->>DB: Queue encrypted EmailDelivery
    Worker->>DB: Claim and process delivery
```

Relevant entry points:

- Browser page: `client/src/app/page.tsx` redirects to `/login`.
- Server route handler: `client/src/app/api/auth/[action]/route.ts` supports `login`, `signup`, `verify-email`, and `logout`.
- Backend fetch helper: `client/src/lib/auth/backend.ts` reads server-only `KESTREL_API_URL` and applies a 10-second timeout.
- Form submit helper: `client/src/lib/auth/submit.ts` maps errors through `client/src/lib/auth/api-error.ts`.
- Django URL composition: `server/config/urls.py` mounts all app route files under `/api/`.

Cookies: successful signup/verify/login sets `kestrel_access` as HttpOnly/SameSite=Lax and removes any prior `kestrel_organization`; verify-email also sets `kestrel_organization` because its response includes `organization_id`. Signup sets `kestrel_pending_email` for 600 seconds. Login sets no organization cookie because the backend login response has no organization field. Logout clears both access and organization cookies locally.

### C.3 Authentication flow

```mermaid
flowchart TD
    A["POST /api/auth/signup"] --> B["SignupSerializer<br/>email normalization, password validators,<br/>invitation field completeness"]
    B --> C{"Invite fields supplied?"}
    C -->|yes| D["Find PENDING, unexpired Invitation<br/>matching org, email, invite token hash"]
    D -->|invalid| E["400 validation error"]
    C -->|no| F["Continue"]
    D -->|valid| F
    F --> G["Create/inspect User<br/>check 5 OTP requests/hour limit"]
    G --> H["Hash new 6-digit OTP with OTP_PEPPER<br/>expire in 10 minutes; consume prior OTPs"]
    H --> I["enqueue_email idempotency_key=otp:{id}"]
    I --> J["Encrypted EmailDelivery row in PostgreSQL"]
    J --> K["Email outbox worker sends via Resend<br/>or marks FAILED missing_api_key / retryable"]
    A --> L["202 generic confirmation"]

    M["POST /api/auth/verify-email"] --> N["VerifyEmailSerializer"]
    N --> O["Lock User, latest unconsumed EmailOTP<br/>max 5 attempts, check code hash + expiry"]
    O -->|wrong| P["Increment attempts; 400 invalid_otp"]
    O -->|valid and invitation-bound| Q["Consume OTP; activate user/email_verified_at;<br/>accept Invitation; get/create MEMBER membership;<br/>assign invitation group if any"]
    O -->|valid without invitation| R["Consume OTP; activate user;<br/>create PENDING Organization + SUPER_ADMIN membership;<br/>create backend/sales groups and OnboardingProfile"]
    Q --> S["Return signed access token, expires_in=1800,<br/>token_type=Bearer, organization_id"]
    R --> S
    S --> T["Next route handler sets HttpOnly cookies"]
    T --> U["Browser navigates to /auth/complete"]

    V["POST /api/auth/login"] --> W["LoginSerializer"]
    W --> X["Check password + is_active + email_verified_at"]
    X -->|ok| Y["Return signed access token + expiry only"]
    X -->|bad| Z["401 Invalid email or password"]
```

Security/behavior details:

- OTP codes are generated with `secrets.randbelow(1_000_000)` and generated as six zero-padded digits; only a password-hash representation with `OTP_PEPPER` is stored.
- Signup returns a generic 202 response and does not return the OTP in the response body.
- `access_token_for` uses `django.core.signing.dumps(..., salt="kestrel-access-v1", compress=True)`; validation rejects bad signatures and tokens older than `ACCESS_TOKEN_LIFETIME` (30 minutes). There is no refresh/revoke token table or endpoint.
- Auth endpoints use `AuthRateThrottle` (`scope="auth"`, configured `10/hour`) plus default anon/user throttles from settings.
- OTP challenge metadata is stored in `server/accounts/models.py`; flow logic is in `server/accounts/services.py`; serializers/views are in `server/accounts/serializers.py` and `server/accounts/views.py`.

### C.4 Authorization and RBAC flow

```mermaid
sequenceDiagram
    actor Caller
    participant Auth as SignedBearerAuthentication
    participant Perm as HasOrganizationTenant
    participant View as Organization-scoped view
    participant Lock as _lock_super_admin
    participant DB as PostgreSQL

    Caller->>Auth: Authorization: Bearer <signed token>
    Auth->>DB: validate_bearer_token -> active verified User
    Auth->>Perm: request.user
    Perm->>DB: Find ACTIVE Membership for user<br/>match X-Organization-ID or sole membership
    alt malformed header or no tenant match
        Perm-->>Caller: 403 Forbidden
    else valid tenant
        Perm->>View: Attach request.organization_id and request.membership
        View->>View: Read route or mutation
        alt super-admin-only mutation
            View->>Lock: Lock Organization + ACTIVE SUPER_ADMIN membership
            Lock-->>View: allowed or 403
        end
        View->>DB: Tenant-scoped query or transaction
        View-->>Caller: Serialized response
    end
```

Rules enforced in source:

- `HasOrganizationTenant` in `server/organizations/permissions.py` reads `X-Organization-ID`; if absent, it requires exactly one active membership. It validates UUID syntax and returns no permission (403) on invalid or unauthorized values.
- Roles are exactly `Membership.Role.SUPER_ADMIN` and `Membership.Role.MEMBER`; `User.is_superuser` is a separate Django platform flag, not an organization role.
- Group create, invite create, role change, integration list/create/delete/probe require an active super-admin. Membership/group/invite listing requires tenant membership. Meeting cancel additionally allows the meeting creator.
- `_lock_super_admin` locks the organization and actor membership inside a transaction to serialize role mutations. Demoting the last active super-admin is rejected with 400.
- Invitations are tenant/email scoped, store a password-hash of the raw invite token, expire after 7 days, and bind invite signup/verification to the invitation. Accepting an invitation requires the authenticated user's email to match.
- `OnboardingProfileView` is tenant scoped through `HasOrganizationTenant`; completion requires nonblank name, nonblank company name, accepted terms, and a verified user email, and activates the organization.
- Audit entries are written for key mutations such as group creation, invitation creation, role change, meeting creation/cancellation, and integration configuration/disablement. `AuditLog` blocks update/delete operations in its model/queryset.

### C.5 Meeting creation flow

```mermaid
sequenceDiagram
    actor Member
    participant View as MeetingListCreateView
    participant Serializer as MeetingCreateSerializer
    participant Service as create_meeting
    participant DB as PostgreSQL
    participant Worker as process_room_lifecycle
    participant LiveKit as LiveKit server

    Member->>View: POST /api/organizations/meetings<br/>Bearer + X-Organization-ID
    View->>View: HasOrganizationTenant
    View->>Serializer: Validate type, times, participants, guests, limits
    Serializer->>DB: Verify participant membership IDs are ACTIVE in org
    View->>Service: validated data
    Service->>DB: Lock Organization + host membership
    Service->>DB: Create Meeting (PROVISIONING instant / SCHEDULED scheduled)
    Service->>DB: Create participant snapshots for host + active members
    opt guests provided and allow_guests true
        Service->>Service: Generate random guest token; store its hash
        Service->>DB: Create MeetingGuestCapability + guest snapshot
        Service-->>Member: guest URL with #token=<raw token>
    end
    Service->>DB: Create RoomLifecycleJob CREATE_ROOM<br/>available now for INSTANT, at starts_at for SCHEDULED
    Service->>DB: AuditLog meeting.created
    Service-->>Member: 201 Meeting + participants (+ guest_capabilities)
    Worker->>DB: Claim pending lifecycle job
    Worker->>LiveKit: ensure_room(kstl-{meeting.pk.hex})
    LiveKit-->>Worker: room exists
    Worker->>DB: Mark job COMPLETED; meeting READY (unless canceled/ended)
```

Validation and limits in `server/meetings/serializers.py`:

- `meeting_type` is `INSTANT` or `SCHEDULED`.
- Instant meetings reject an explicit `starts_at`; `ends_at` defaults to one hour after start. Scheduled meetings require both start and end.
- End must be after start, duration cannot exceed 12 hours, and total snapshots (members + guests) cannot exceed 100.
- Guests require `allow_guests=true`, unique lower-cased emails, and cannot duplicate a member email.
- All participant membership IDs must belong to the active organization; the host is always included.

Meeting status transitions implemented: `PROVISIONING -> READY/FAILED/CANCELED` (instant), `SCHEDULED -> READY/FAILED/CANCELED` when the worker creates the room, `READY/ACTIVE -> ENDED/CANCELED` where lifecycle/reconciliation applies. The worker does not run until the job's `available_at`; scheduled meetings remain `SCHEDULED` until then. There is no un-cancel, update, or reschedule route.

### C.6 Meeting access and participant flow

```mermaid
flowchart TD
    A["Member POST /api/organizations/meetings/{id}/room-token"] --> B["SignedBearerAuthentication + HasOrganizationTenant"]
    B --> C["mint_member_room_token"]
    C --> D["Lock Meeting in org<br/>require ACTIVE membership + participant snapshot"]
    D --> E{"Meeting status READY/ACTIVE<br/>and starts_at <= now < ends_at?"}
    E -->|no| F["400 room_not_ready or meeting_not_joinable"]
    E -->|yes| G["_mint_room_jwt identity=participant-{snapshot.hex}<br/>room=meeting.room_name, TTL setting"]
    G --> H["Return token, LiveKit public URL, expires_in"]

    I["Anyone POST /api/meetings/guest-room-token<br/>{organization_id, capability_id, token}"] --> J["mint_guest_room_token"]
    J --> K["Find capability in org, not revoked/expired,<br/>check_password(raw token, token_hash)"]
    K -->|invalid| L["403 Invalid or expired guest capability"]
    K -->|valid| M["Load Meeting with allow_guests=True<br/>check joinable window"]
    M --> N["Mint JWT identity=guest-{capability.hex}"]
    N --> H
```

Token details:

- LiveKit JWTs are generated with `livekit.api.AccessToken` using `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`.
- Default `LIVEKIT_TOKEN_TTL_SECONDS` is 600; code rejects TTL outside 60–900 seconds.
- Grants are `roomJoin=True`, the specific room name, `canPublish=True`, `canSubscribe=True`, `canPublishData=False`.
- Guest raw tokens appear only in the URL fragment returned at creation; the database stores a password hash. Guest capability expiry is meeting end plus two hours.
- Member tokens require both an active membership and a participant snapshot. Non-participant members and cross-organization users are denied.
- The backend currently returns a `LiveKit public URL` from `LIVEKIT_PUBLIC_URL` and tokens, but the frontend has no meeting page or media client to consume them.

### C.7 LiveKit integration flow

```mermaid
flowchart LR
    API["meetings.services<br/>mint member/guest token"] -->|read settings| Config["config/settings.py<br/>LIVEKIT_URL, PUBLIC_URL,<br/>API_KEY, API_SECRET, TTL"]
    Jobs["meetings.jobs<br/>process_next_room_job"] -->|ensure_room / delete_room| Adapter["meetings.livekit<br/>async_to_sync wrappers"]
    Reconcile["reconcile_rooms"] -->|list_rooms| Adapter
    Adapter -->|LiveKit Python API + aiohttp| Server["LiveKit server :7880"]
    Worker["process_room_lifecycle"] --> Jobs
    ReconcileCmd["manage.py reconcile_livekit_rooms"] --> Reconcile
```

Adapter behavior in `server/meetings/livekit.py`:

- `_list_rooms` queries `ListRooms`; `_ensure_room` checks whether the exact room exists before calling `CreateRoom` (`empty_timeout=300`, `max_participants=100`); `_delete_room` checks existence before `DeleteRoom`.
- Missing URL/key/secret raises `LiveKitConfigurationError`; worker records `livekit_not_configured` and fails the job without marking the meeting ready.
- Worker retries 429/5xx/network-style errors with exponential backoff up to 8 attempts; nonretryable failures mark both job and meeting failed without logging response bodies.
- Cancellation from `READY`/`ACTIVE` enqueues a `DELETE_ROOM` job. Canceling a pending instant/scheduled meeting marks pending create work failed and avoids room creation if the worker observes cancellation first.
- `reconcile_livekit_rooms` is a one-shot management command; `start-kestrel.sh` does not run it continuously. It aligns local room presence/participants with meeting state, ends expired meetings, and deletes old orphan Kestrel rooms after a 10-minute grace period.

### C.8 Background worker processing flow

```mermaid
flowchart TD
    subgraph Outbox["Email outbox — process_email_outbox"]
        O1["Claim PENDING or stale PROCESSING<br/>EmailDelivery, attempts < 8"] --> O2["Decrypt payload with Fernet"]
        O2 --> O3["POST Resend /emails with Idempotency-Key"]
        O3 -->|2xx| O4["SENT"]
        O3 -->|429/5xx/network| O5["PENDING with backoff<br/>or FAILED at max attempts"]
        O3 -->|missing_api_key/other terminal| O6["FAILED last_error_code"]
        O2 -->|invalid token/payload| O7["FAILED payload_error"]
    end

    subgraph Rooms["Room lifecycle — process_room_lifecycle"]
        R1["Claim pending/stale RoomLifecycleJob"] --> R2["Call LiveKit ensure_room or delete_room"]
        R2 -->|success| R3["Job COMPLETED; update Meeting status"]
        R2 -->|retryable error| R4["Backoff up to 8 attempts"]
        R2 -->|terminal error| R5["Job + Meeting FAILED"]
    end

    subgraph Probes["Integration probes — process_integration_probes"]
        P1["Claim pending/stale IntegrationProbeJob"] --> P2{"Connection still matches job credential digest<br/>and is enabled?"}
        P2 -->|stale| P3["Job COMPLETED superseded"]
        P2 -->|yes| P4["Decrypt credentials; probe GitHub / Jira"]
        P4 -->|success| P5["Connection ACTIVE; last_checked_at set; job COMPLETED"]
        P4 -->|failure| P6["Set connection last_error_code/status;<br/>retry or FAILED policy"]
    end
```

All three workers use database locking/claim fields (`select_for_update(skip_locked=True)` where applicable), retry limits, and stale-claim recovery. `start-kestrel.sh` runs all three continuously; each management command also supports bounded/manual modes (`--once` for email/room, non-continuous default for probes).

### C.9 Database entity relationships

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : joins
    ORGANIZATION ||--o{ MEMBERSHIP : has
    ORGANIZATION ||--o{ GROUP : owns
    MEMBERSHIP }o--o{ GROUP : assigned
    ORGANIZATION ||--o{ INVITATION : sends
    MEMBERSHIP ||--o{ INVITATION : created_by
    GROUP |o--o{ INVITATION : optional_group
    USER ||--o{ EMAILOTP : challenges
    INVITATION |o--o{ EMAILOTP : binds
    ORGANIZATION ||--o{ ONBOARDINGPROFILE : has
    USER ||--o{ ONBOARDINGPROFILE : updates
    ORGANIZATION ||--o{ EMAILDELIVERY : optional_org
    ORGANIZATION ||--o{ MEETING : hosts
    USER ||--o{ MEETING : created_by
    MEETING ||--o{ MEETINGPARTICIPANTSNAPSHOT : records
    USER |o--o{ MEETINGPARTICIPANTSNAPSHOT : member_snapshot
    MEETING ||--o{ MEETINGGUESTCAPABILITY : grants
    MEETINGGUESTCAPABILITY |o--o| MEETINGPARTICIPANTSNAPSHOT : guest_snapshot
    MEETING ||--o{ ROOMLIFECYCLEJOB : queues
    ORGANIZATION ||--o{ INTEGRATIONCONNECTION : configures
    INTEGRATIONCONNECTION ||--o{ INTEGRATIONPROBEJOB : probes
    USER |o--o{ AUDITLOG : actor
    ORGANIZATION |o--o{ AUDITLOG : records
```

Key schema constraints worth knowing before changing models:

- UUID primary keys on organization-owned entities; organizations have `PENDING`/`ACTIVE` status.
- Membership uniqueness `(organization, user)`, role/status checks, and group membership many-to-many table.
- Invitation pending uniqueness is case-insensitive per `(organization, Lower(email))` while pending; status checks and expires/accepted fields.
- `EmailOTP` attempts bounded 0–5; `OnboardingProfile` unique per `(organization, user)`.
- Meeting end-after-start check and type/status checks; guest capability unique email per meeting case-insensitively; snapshot constraint requires exactly one of `user` or `guest_capability`; snapshot email unique case-insensitively per meeting.
- One lifecycle job per `(meeting, action)`; one integration connection per `(organization, provider)`.
- `EmailDelivery` and integration probe jobs have bounded attempts and status checks; encrypted payload/credentials are stored as text ciphertext.
- `AuditLog` query/model methods forbid update/delete.

Canonical schema guides: [auth/onboarding](database/auth-otp-onboarding-schema.md), [RBAC/groups/invites](database/rbac-groups-invites-schema.md), [meetings](database/livekit-meetings-schema.md), [integrations](database/integrations-jira-github-composio-schema.md).

---

## Section D — Human code-reading roadmap

The sequence below follows a real user request from the browser through the API into persistence, workers, and external boundaries. Read each file in order; do not start with CSS or tests before understanding the domain boundary.

### Reading Stage 1 — Application entry points and startup

| Order | File path | Important function/class | What to understand | Why it matters | Next file |
| --- | --- | --- | --- | --- | --- |
| 1 | [start-kestrel.sh](../start-kestrel.sh) | `die`, env validation Python block, `port_in_use`, `start_service`, `cleanup` | How config is validated without printing secrets, how existing Kestrel Next/LiveKit are reused, how DB/migrations are checked, and what gets cleaned up. | This is the reproducible local entry point; it exposes all required services and failure modes. | `server/.env.example` |
| 2 | [server/.env.example](../server/.env.example), [client/.env.example](../client/.env.example) | environment keys | Which secrets/URLs are needed and which are server-only. | Separates configuration from code and shows the deployment boundary. | `server/config/settings.py` |
| 3 | [server/config/settings.py](../server/config/settings.py) | `DEBUG`, `DATABASES`, `REST_FRAMEWORK`, `LIVEKIT_*`, `OUTBOX_FERNET_KEY`, `INTEGRATION_FERNET_KEY`, `LOGGING` | How env loads, why production requires `DJANGO_SECRET_KEY`, pagination/throttle behavior, and logging. | Central runtime configuration for API and workers. | `server/config/urls.py` |
| 4 | [server/config/urls.py](../server/config/urls.py) | `urlpatterns` | Which app URL modules are mounted under `/api/`. | Gives the route map for every backend feature. | `client/package.json` |
| 5 | [client/package.json](../client/package.json), [client/src/app/layout.tsx](../client/src/app/layout.tsx), [client/src/app/page.tsx](../client/src/app/page.tsx) | scripts, root layout, redirect | Next.js version, available commands, root redirect behavior. | Establishes how to run and inspect the frontend. | Stage 2 |

Inspect startup history:

```sh
git log --follow --oneline -- start-kestrel.sh
git log --follow --oneline -- server/config/settings.py
git show 50e9ce1 -- server/config/settings.py
```

### Reading Stage 2 — Database foundation

| Order | File path | Important function/class | What to understand | Why it matters | Next file |
| --- | --- | --- | --- | --- | --- |
| 1 | [server/accounts/models.py](../server/accounts/models.py) | `User`, `EmailOTP` | Custom email user, activation/verification fields, OTP hashes/attempt/expiry fields. | Identity is the root of tenancy and auth. | `server/organizations/models.py` |
| 2 | [server/organizations/models.py](../server/organizations/models.py) | `Organization`, `Membership`, `Group`, `Invitation`, `OnboardingProfile` | Tenant ownership, role/status choices, uniqueness, scoped querysets, invitation/group relationships. | Defines the RBAC and onboarding data boundary. | `server/meetings/models.py` |
| 3 | [server/meetings/models.py](../server/meetings/models.py) | `Meeting`, `MeetingParticipantSnapshot`, `MeetingGuestCapability`, `RoomLifecycleJob` | Meeting statuses/times, snapshot exclusivity constraint, guest hashed capability, per-meeting/action job uniqueness. | Shows how meeting lifecycle and LiveKit jobs are persisted. | `server/integrations/models.py` |
| 4 | [server/integrations/models.py](../server/integrations/models.py) | `IntegrationConnection`, `IntegrationProbeJob` | Provider/health states, encrypted credential field, unique connection per org/provider, probe job retry fields. | Shows how integrations and async probes are stored. | `server/notifications/models.py` |
| 5 | [server/notifications/models.py](../server/notifications/models.py), [server/core/models.py](../server/core/models.py) | `EmailDelivery`, `AuditLog` | Encrypted outbox queue and append-only audit constraints. | Completes cross-cutting persistence. | `server/*/migrations/*.py` |
| 6 | `server/*/migrations/*.py` | migration operations | Verify indexes/constraints match model metadata and migration state is clean. | Prevents runtime schema drift. | `server/organizations/permissions.py` |

Useful commands:

```sh
cd server
.venv/bin/python manage.py showmigrations
.venv/bin/python manage.py makemigrations --check --dry-run
.venv/bin/python manage.py migrate --check
```

### Reading Stage 3 — Authentication

| Order | File path | Important function/class | What to understand | Why it matters | Next file |
| --- | --- | --- | --- | --- | --- |
| 1 | [server/accounts/serializers.py](../server/accounts/serializers.py) | `SignupSerializer`, `VerifyEmailSerializer`, `LoginSerializer`, `OnboardingProfileSerializer` | Input normalization, field coupling, password validation call, write-only/read-only fields. | First defensive boundary for auth requests. | `server/accounts/services.py` |
| 2 | [server/accounts/services.py](../server/accounts/services.py) | `start_signup`, `verify_signup_code`, `login_with_password`, `access_token_for`, `validate_bearer_token`, `validate_new_password` | OTP hashing/limits, invitation binding, organization bootstrap, token signing/expiry, audit writes. | Core auth behavior and security decisions. | `server/accounts/authentication.py` |
| 3 | [server/accounts/authentication.py](../server/accounts/authentication.py) | `SignedBearerAuthentication` | Parsing bearer headers and rejecting malformed/expired tokens. | Explains DRF `401` behavior for protected routes. | `server/accounts/views.py` |
| 4 | [server/accounts/views.py](../server/accounts/views.py) | `SignupView`, `VerifyEmailView`, `LoginView`, `OnboardingProfileView` | Public vs authenticated views, throttle classes, response shapes, missing-profile 404 behavior, tenant activation. | Connects HTTP contracts to services. | `server/notifications/outbox.py` |
| 5 | [server/notifications/outbox.py](../server/notifications/outbox.py) | `enqueue_email`, `process_next_delivery`, `_send_via_resend` | Idempotent encrypted outbox, missing-key behavior, retries/backoff, payload error handling. | Explains how signup mail is queued without sending in request thread. | `client/src/app/api/auth/[action]/route.ts` |
| 6 | [client/src/app/api/auth/[action]/route.ts](<../client/src/app/api/auth/[action]/route.ts>) | `POST` | Server-side proxy, local validation, cookie setting/deletion, safe backend error forwarding. | Defines browser session/cookie boundary. | `client/src/components/auth/login-form.tsx` |
| 7 | [client/src/components/auth/login-form.tsx](../client/src/components/auth/login-form.tsx) | `LoginForm.handleSubmit` | Pending state, validation errors, successful navigation. | See the complete browser-to-Django cycle. | `client/src/components/auth/signup-form.tsx`, `verify-email-form.tsx` |

Run focused tests after reading:

```sh
cd server
.venv/bin/python manage.py test accounts.tests.test_auth_api notifications.tests.test_outbox
git log --follow --oneline -- server/accounts/services.py
git show 50e9ce1 -- server/accounts/services.py
```

### Reading Stage 4 — Authorization and RBAC

| Order | File path | Important function/class | What to understand | Why it matters | Next file |
| --- | --- | --- | --- | --- | --- |
| 1 | [server/organizations/permissions.py](../server/organizations/permissions.py) | `HasOrganizationTenant.has_permission` | Bearer requirement, UUID validation, explicit vs sole membership selection, attachment of `organization_id`/`membership`. | Every organization route depends on this tenant boundary. | `server/organizations/serializers.py` |
| 2 | [server/organizations/serializers.py](../server/organizations/serializers.py) | `GroupSerializer`, `InviteBatchSerializer`, `InvitationSerializer`, `MembershipRoleSerializer`, `MembershipSerializer`, `AcceptInvitationSerializer` | Input validation and safe output fields (no token hashes/credentials). | Defines API data shape and validation. | `server/organizations/views.py` |
| 3 | [server/organizations/views.py](../server/organizations/views.py) | `_lock_super_admin`, `GroupListCreateView`, `InvitationListCreateView`, `MembershipRoleView`, `AcceptInvitationView` | Transaction boundaries, super-admin checks, last-super-admin protection, invite queueing/acceptance, audit entries. | Main RBAC business logic. | `server/integrations/views.py` |
| 4 | [server/integrations/views.py](../server/integrations/views.py) | `require_super_admin`, `IntegrationListCreateView`, `IntegrationDetailView`, `IntegrationProbeView` | How integration routes reuse tenant/super-admin guards. | Shows RBAC consistency across features. | `server/organizations/tests/test_invite_api.py` |
| 5 | [server/organizations/tests/test_invite_api.py](../server/organizations/tests/test_invite_api.py) | tests | Cross-org denial, member restrictions, malformed header 403, last-super-admin rejection, invite binding. | Regression net for authorization. | Stage 5 |

Commands:

```sh
cd server
.venv/bin/python manage.py test organizations.tests.test_invite_api
git log --follow --oneline -- server/organizations/permissions.py
git show 0af9fba -- server/organizations/views.py
git show 60969ee -- server/accounts/views.py
```

### Reading Stage 5 — Meeting functionality

| Order | File path | Important function/class | What to understand | Why it matters | Next file |
| --- | --- | --- | --- | --- | --- |
| 1 | [server/meetings/serializers.py](../server/meetings/serializers.py) | `MeetingCreateSerializer`, `MeetingSerializer`, `GuestInputSerializer`, `GuestRoomTokenSerializer` | Time rules, member/guest validation, 100 snapshot cap, output participant list. | Explains accepted/returned meeting contract. | `server/meetings/services.py` |
| 2 | [server/meetings/services.py](../server/meetings/services.py) | `create_meeting`, `mint_member_room_token`, `mint_guest_room_token`, `_check_meeting_joinable`, `_mint_room_jwt` | Locking, snapshots, guest capabilities, lifecycle job enqueue, token authorization/window rules. | Core meeting and room access logic. | `server/meetings/views.py` |
| 3 | [server/meetings/views.py](../server/meetings/views.py) | `MeetingListCreateView`, `MeetingDetailView`, `MeetingCancelView`, `MemberRoomTokenView`, `GuestRoomTokenView` | Route-level auth, creator-or-super-admin cancellation, 404 tenant scoping. | Explains HTTP behaviors and missing update route. | `server/meetings/jobs.py` |
| 4 | [server/meetings/jobs.py](../server/meetings/jobs.py) | `process_next_room_job`, `_finish_success`, `_finish_failure`, `reconcile_rooms` | Claiming/retry/expiry/cancel interactions, meeting status updates, reconciliation. | Explains asynchronous lifecycle and failure paths. | `server/meetings/livekit.py` |
| 5 | [server/meetings/livekit.py](../server/meetings/livekit.py) | `_list_rooms`, `_ensure_room`, `_delete_room` | Bounded LiveKit SDK calls and configuration errors. | Small adapter isolating external SDK. | `server/organizations/tests/test_meeting_api.py` |
| 6 | [server/organizations/tests/test_meeting_api.py](../server/organizations/tests/test_meeting_api.py), [server/meetings/tests/test_livekit.py](../server/meetings/tests/test_livekit.py) | meeting and LiveKit tests | Expected lifecycle, token, validation, retry, reconciliation cases. | Shows edge cases and test patterns. | Stage 6 |

Commands:

```sh
cd server
.venv/bin/python manage.py test organizations.tests.test_meeting_api meetings.tests.test_livekit
git show ac843c5 -- server/meetings/services.py
git log --follow --oneline -- server/meetings/jobs.py
```

### Reading Stage 6 — LiveKit integration

Start with configuration and the token contract before reading worker code:

1. `server/config/settings.py` — `LIVEKIT_URL`, `LIVEKIT_PUBLIC_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_TOKEN_TTL_SECONDS`.
2. `server/meetings/services.py` — `_mint_room_jwt`, `mint_member_room_token`, `mint_guest_room_token`.
3. `server/meetings/views.py` — `MemberRoomTokenView`, `GuestRoomTokenView`.
4. `server/meetings/livekit.py` and `server/meetings/jobs.py` — room create/delete/retry/reconcile.
5. `docs/features/meetings/livekit-meetings.md` — canonical cross-layer feature guide.

Verify the signed JWT locally without connecting a browser client:

```sh
cd server
.venv/bin/python manage.py test meetings.tests.test_livekit organizations.tests.test_meeting_api
.venv/bin/python manage.py reconcile_livekit_rooms
```

Expected: the management command reports seen rooms and deleted stale rooms; configured local LiveKit is reachable at `LIVEKIT_URL`. Do not reuse local development LiveKit credentials outside local development.

### Reading Stage 7 — Background workers

| Order | File path | Important function/class | What to understand | Why it matters | Next file |
| --- | --- | --- | --- | --- | --- |
| 1 | [server/notifications/management/commands/process_email_outbox.py](../server/notifications/management/commands/process_email_outbox.py) | `Command.handle` | Continuous vs `--once` loop around `process_next_delivery`. | Shows how outbox worker is invoked. | `server/notifications/tests/test_outbox.py` |
| 2 | [server/meetings/management/commands/process_room_lifecycle.py](../server/meetings/management/commands/process_room_lifecycle.py), [reconcile_livekit_rooms.py](../server/meetings/management/commands/reconcile_livekit_rooms.py) | `Command.handle` | Lifecycle polling vs one-shot reconciliation. | Distinguishes continuous worker from maintenance command. | `server/meetings/jobs.py` |
| 3 | [server/integrations/management/commands/process_integration_probes.py](../server/integrations/management/commands/process_integration_probes.py) | `Command.handle` | Continuous probe processing; default runs until idle. | Explains why `start-kestrel.sh` passes `--continuous`. | `server/integrations/services.py` |
| 4 | [server/integrations/services.py](../server/integrations/services.py), [server/integrations/secrets.py](../server/integrations/secrets.py) | `enqueue_probe`, `process_next_probe`, `_finish_probe_failure`, `encrypt_credentials`, `decrypt_credentials` | Credential digest matching, terminal-job requeue, encrypted storage, health transitions. | Most subtle concurrency/state code in workers. | `server/integrations/probes.py` |
| 5 | [server/integrations/probes.py](../server/integrations/probes.py) | `probe_github`, `probe_jira`, `_request_json`, `_raise_for_status` | Read-only requests, redirect blocking, timeouts, status-to-error mapping, auth failure handling. | Shows external I/O limits and retry/reauth classification. | `server/organizations/tests/test_integration_api.py` |

Run the worker/provider tests:

```sh
cd server
.venv/bin/python manage.py test notifications.tests.test_outbox organizations.tests.test_integration_api
git log --follow --oneline -- server/integrations/services.py
git show 1b5c8fd -- server/integrations/services.py
```

### Reading Stage 8 — Frontend integration

| Order | File path | Important function/class | What to understand | Why it matters | Next file |
| --- | --- | --- | --- | --- | --- |
| 1 | [client/src/app/globals.css](../client/src/app/globals.css), [client/src/components/auth/auth-frame.tsx](../client/src/components/auth/auth-frame.tsx) | layout/styles and `AuthFrame` | Visual system implementation, focus/error semantics, responsive layout. | Connects design reference to actual UI. | `client/src/app/login/page.tsx` |
| 2 | [client/src/app/login/page.tsx](../client/src/app/login/page.tsx), [signup/page.tsx](../client/src/app/signup/page.tsx), [verify-email/page.tsx](../client/src/app/verify-email/page.tsx), [auth/complete/page.tsx](../client/src/app/auth/complete/page.tsx) | route pages | Server component cookie reads, redirect protection, page composition. | Shows routing and session guard behavior. | `client/src/components/auth/*.tsx` |
| 3 | [client/src/components/auth/login-form.tsx](../client/src/components/auth/login-form.tsx), [signup-form.tsx](../client/src/components/auth/signup-form.tsx), [verify-email-form.tsx](../client/src/components/auth/verify-email-form.tsx), [logout-button.tsx](../client/src/components/auth/logout-button.tsx) | form handlers / `LogoutButton.logout` | Client state, error display, navigation, duplicate-submit prevention, local logout. | Complete UI behavior. | `client/src/lib/auth/submit.ts` |
| 4 | [client/src/lib/auth/submit.ts](../client/src/lib/auth/submit.ts), [backend.ts](../client/src/lib/auth/backend.ts), [api-error.ts](../client/src/lib/auth/api-error.ts) | `submitAuth`, `requestBackend`, `authErrorMessage` | Proxy call shape, timeout, safe backend parsing, error normalization. | Shows frontend/backend safety boundary. | `client/src/app/api/auth/[action]/route.ts` |
| 5 | [client/src/app/api/auth/[action]/route.ts](<../client/src/app/api/auth/[action]/route.ts>) | `POST` | Local validation, backend proxy, cookie attributes/expiry, logout. | Final piece of auth integration. | `client/tests/login-form.test.tsx` |
| 6 | [client/tests/login-form.test.tsx](../client/tests/login-form.test.tsx) | Vitest/Testing Library tests | Success/error/network behavior for login, signup, OTP forms. | Regression net for UI flows. | `docs/frontend/FRONTEND_SETUP.md` |

Commands:

```sh
cd client
npm run lint
npm run typecheck
npm test
git show 3c5fa52 -- client/src/app/api/auth/\[action\]/route.ts
git log --follow --oneline -- client/src/app/api/auth/\[action\]/route.ts
```

**Important end-to-end tracing exercise:** start at `LoginForm.handleSubmit`, follow `/api/auth/login`, `client/src/app/api/auth/[action]/route.ts`, `server/accounts/views.py`, `server/accounts/serializers.py`, `server/accounts/services.py`, `server/accounts/models.py`, then return to `client/src/components/auth/verify-email-form.tsx` for OTP verification and cookie behavior. For meetings, trace `MeetingListCreateView` -> `MeetingCreateSerializer` -> `create_meeting` -> `RoomLifecycleJob` -> `process_room_lifecycle` -> `meetings.livekit` -> `MeetingDetailView`; this links API, worker, database, and external service.

---

## Section E — Feature-to-code mapping

| Feature | Frontend entry point | Backend entry point | Database models | Automated tests |
| --- | --- | --- | --- | --- |
| Signup, password validation, OTP request | `/signup` page + `SignupForm` + `/api/auth/signup` route | `POST /api/auth/signup` -> `SignupView` -> `SignupSerializer` -> `start_signup` | `User`, `EmailOTP`, `Invitation`, `EmailDelivery` | `server/accounts/tests/test_auth_api.py` signup/limit/password tests |
| OTP verification and session bootstrap | `/verify-email` + `VerifyEmailForm` + `/api/auth/verify-email` | `POST /api/auth/verify-email` -> `VerifyEmailView` -> `verify_signup_code` | `User`, `EmailOTP`, `Organization`, `Membership`, `Group`, `Invitation`, `OnboardingProfile`, `AuditLog` | `test_auth_api.py`; live browser/API checks 2026-12-24 |
| Password login, bearer expiry, local logout | `/login` + `LoginForm`; `LogoutButton`; `/api/auth/logout` | `POST /api/auth/login` -> `LoginView` -> `login_with_password`; DRF auth in `SignedBearerAuthentication` | `User` | `test_auth_api.py`; live browser/API checks |
| Onboarding profile and org activation | No workspace UI yet | `GET/PATCH /api/onboarding/profile` -> `OnboardingProfileView` | `OnboardingProfile`, `Organization`, `AuditLog` | `test_auth_api.py` profile missing/tenant tests; live API check |
| Groups, memberships, roles and invitations | No UI yet | `/api/organizations/groups`, `/memberships`, `/memberships/{id}/role`, `/invites`, `/invites/accept` views | `Organization`, `Group`, `Membership`, `Invitation`, `OnboardingProfile`, `AuditLog` | `server/organizations/tests/test_invite_api.py`; live API RBAC checks |
| Tenant selection/header security | No UI yet | `HasOrganizationTenant` permission used by all org views | `Membership` | `test_invite_api.py` malformed/cross-org tests; live API checks |
| Meetings create/list/detail/cancel | No meeting UI yet | `/api/organizations/meetings`, `/{id}`, `/{id}/cancel` views/serializer/service | `Meeting`, `MeetingParticipantSnapshot`, `MeetingGuestCapability`, `RoomLifecycleJob`, `AuditLog` | `server/organizations/tests/test_meeting_api.py`; live API checks |
| LiveKit room lifecycle worker/reconciliation | No UI/worker UI | `process_room_lifecycle`, `reconcile_livekit_rooms`, `meetings.jobs`/`livekit` | `RoomLifecycleJob`, `Meeting` | `test_meeting_api.py` (worker/reconcile cases), `meetings/tests/test_livekit.py`; live local LiveKit check |
| Member/guest LiveKit room tokens | No meeting/guest UI | `POST /api/organizations/meetings/{id}/room-token`, `POST /api/meetings/guest-room-token` | `Meeting`, `Membership`, `MeetingParticipantSnapshot`, `MeetingGuestCapability` | `test_meeting_api.py`; live JWT/room checks |
| Email outbox worker | No worker UI | `process_email_outbox` management command -> `notifications.outbox` | `EmailDelivery` | `server/notifications/tests/test_outbox.py`; live worker missing-key check |
| Integration config and encrypted credentials | No UI yet | `/api/organizations/integrations` GET/POST/DELETE and `{id}/probe` | `IntegrationConnection`, `IntegrationProbeJob`, `AuditLog` | `server/organizations/tests/test_integration_api.py`; live GitHub invalid-token check |
| Integration probe worker | No worker UI | `process_integration_probes` -> `integrations.services`/`probes` | `IntegrationConnection`, `IntegrationProbeJob` | `test_integration_api.py`; live GitHub invalid-token check |
| Cross-cutting correlation IDs and audit log | No UI | `core.middleware.CorrelationIdMiddleware` / `AuditLog` (written by views/services) | `AuditLog` | `server/core/tests/test_audit_log.py`; existing request/worker logs |

---

## Section F — Technical development roadmap

The roadmap contains only work implied by the current code, contract gaps, or verification limits. Priorities are `P0` critical blocker/security, `P1` core functionality, `P2` reliability/quality, `P3` future enhancement.

### Phase 1 — Critical startup and infrastructure stability

| Priority | Task | Current status | Dependencies | Relevant files | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| P1 | Decide whether to commit the rewritten startup script and its preflight behavior. | Implemented uncommitted; verified locally. | Human review/approval. | `start-kestrel.sh`, `README.md` | Script committed or intentionally kept local; `bash -n` and live startup pass. |
| P1 | Document/provision local PostgreSQL reproducibly (container creation command, migrate step, credential guidance). | Docker container used locally; script intentionally requires existing DB. | Docker/PostgreSQL access, approved local password policy. | `README.md`, this guide's Section H, `server/.env.example` | A fresh developer can create a local DB, apply migrations, and run the stack without touching a remote database. |
| P2 | Add a real readiness/health endpoint and decide how the `/health` caller should be handled. | Not implemented; logs show 404 for `/health`. | Routing decision/security review. | `server/config/urls.py`, new health view, startup script probe | `/health` responds intentionally (or monitoring caller is disabled); no ambiguous 404 noise. |
| P2 | Add automated CI for backend tests, frontend lint/typecheck/test/build, and migration check. | No CI config observed. | Repository hosting/CI access, secrets policy. | future CI config, `server/requirements.txt`, `client/package.json` | CI fails on regressions and never needs production secrets. |

### Phase 2 — Authentication and authorization reliability

| Priority | Task | Current status | Dependencies | Relevant files | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| P1 | Extend login/auth contract or add an organization/role discovery endpoint so multi-organization users can be routed correctly. | Resolved in the workspace foundation slice by authenticated `GET /api/auth/me`; login response itself still returns token/type/expiry only. | Product/API decision; frontend routing requirements. | `server/accounts/views.py`, `serializers.py`, `docs/PRODUCT.md`, `docs/api/*`, frontend auth/session code | Backend exposes safe organization/role context; frontend sets/uses tenant selection; tests cover multi-org/user selection. |
| P1 | Decide whether local-only logout is acceptable or whether server-side token revocation/refresh is required. | Current logout only clears cookies; tokens expire in 30 min. | Security/product decision. | `client/src/app/api/auth/[action]/route.ts`, `server/accounts/*` | Documented risk accepted or revocation/refresh implemented with tests; frontend handles expiry consistently. |
| P2 | Add resend-OTP and password-reset flows if required for production usability. | Resend-OTP implemented with backend-enforced 30-second cooldown, max 3 resends, code rotation, invitation binding, and UI countdown/remaining-attempt states. Password-reset remains not implemented. | Email provider working, rate-limit design, UX copy. | `server/accounts/*`, `client/src/components/auth/*` | Routes and UI exist, are throttled, tested, and do not leak account existence. |
| P2 | Review shared auth throttle behavior and add proxy/IP handling as deployment topology is defined. | `auth` scope 10/hour per client IP; local Next proxy makes requests appear from localhost. | Deployment/proxy contract. | `server/config/settings.py`, `server/accounts/views.py`, reverse proxy config | Throttles behave per real client without weakening abuse protection; documented. |

### Phase 3 — Meeting functionality

| Priority | Task | Current status | Dependencies | Relevant files | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| P1 | Implement meeting update/reschedule endpoint if required by product. | Not implemented; only create/list/get/cancel exist. | Product rules for allowed fields/statuses/roles; lifecycle job rescheduling design. | `server/meetings/views.py`, `urls.py`, `serializers.py`, `services.py`, `jobs.py` | Authorized update route updates allowed fields, preserves tenant boundaries, reschedules create job correctly, and tests cover access/status windows. |
| P2 | Add meeting lifecycle tests for create/cancel/list pagination combinations beyond current suite if new update/reschedule behavior is added. | Existing tests cover core flows; new route absent. | Phase 3 update design. | `server/organizations/tests/test_meeting_api.py` | New behaviors have regression tests and no existing tests weaken. |

### Phase 4 — LiveKit and lifecycle reliability

| Priority | Task | Current status | Dependencies | Relevant files | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| P1 | Add browser meeting/guest UI and real LiveKit media join flow. | Backend tokens/URLs exist; `/meeting/guest` route and meeting UI do not. | Meeting UI design, token API stability, LiveKit browser SDK choice, frontend auth organization context. | `client/src/app/*`, new meeting components, `client/package.json`, `server/meetings/*` | A member and a guest can open their routes, request tokens, join the correct room, and are rejected when unauthorized/outside window. |
| P1 | Establish production LiveKit configuration requirements and strong secrets/URLs. | Local uses reused dev container/dev credentials; PyJWT warns about 6-byte HMAC key. | Deployment/LiveKit environment. | `server/.env.example`, `server/config/settings.py`, deployment docs | Production deployment uses >=32-byte secrets, TLS/WSS URLs, and no weak development credentials; local warning is understood as dev-only. |
| P2 | Schedule `reconcile_livekit_rooms` periodically in deployment. | One-shot command tested; startup script does not run it continuously. | Scheduler/cron/process supervision decision. | `server/meetings/management/commands/reconcile_livekit_rooms.py` | Stale/orphan rooms and expired meetings are reconciled automatically with monitoring. |

### Phase 5 — Background workers and integrations

| Priority | Task | Current status | Dependencies | Relevant files | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| P1 | Verify Resend bounce and complaint handling with a test domain/inbox. | Email send success and missing-key failure verified live 2026-12-24; bounce/complaint handling not verified. | Valid Resend key/domain authorized for testing; no production side effects. | `server/notifications/outbox.py`, `server/.env.example`, deployment secrets | A synthetic test email reaches the test inbox; failure/retry paths remain intact. |
| P1 | Verify Jira probe with a real test site/token and confirm GitHub success path safely. | Invalid-token/401 path and mocked success path tested; live success not verified. | Test provider accounts/tokens managed outside repo. | `server/integrations/probes.py`, `services.py` | Configured valid test connection transitions to `ACTIVE`; invalid/expired credentials remain `NEEDS_REAUTH`. |
| P2 | Add worker supervision/health metrics for the three continuous commands. | Local script monitors PIDs; no external supervisor/metrics. | Deployment architecture. | `start-kestrel.sh`, deployment config, logging | Worker exits or backlog growth are visible and restarted intentionally. |
| P3 | Replace/extend Composio configuration stub only if product requires actual Composio actions. | Intentionally configuration-only health stub with tests. | Product requirement/API design. | `server/integrations/*` | New behavior specified, scoped, encrypted, permission-checked, and tested; do not treat stub as full integration meanwhile. |

### Phase 6 — Frontend and backend integration

| Priority | Task | Current status | Dependencies | Relevant files | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| P1 | Build workspace shell, onboarding profile UI, invite acceptance UI, and role-aware organization selection. | Auth pages only; no workspace routes. | Phase 2 login membership/role discovery; design guide. | `client/src/app/*`, `client/src/components/*`, `client/src/lib/*`, `server/accounts/*`, `server/organizations/*` | Logged-in user reaches correct organization/role UI; onboarding and invite acceptance work in browser; unauthorized routes redirect/explain. |
| P1 | Build meeting creation/detail/guest UI and integration settings UI. | Not implemented. | Meeting/integration APIs stable; LiveKit browser SDK/meeting UI decision. | `client/src/app/*`, `docs/design/DESIGN.md`, backend routes | Browser workflows exercise create/get/cancel/token paths and integration config/probe with safe error handling. |
| P2 | Handle browser token expiry and 401 responses consistently across new workspace pages. | Auth slice handles form errors; no workspace API client yet. | Workspace UI. | `client/src/lib/*`, frontend route handlers | Expired access token redirects to login with safe message; no secrets exposed client-side. |

### Phase 7 — Security and regression hardening

| Priority | Task | Current status | Dependencies | Relevant files | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| P1 | Add deployment/security documentation for HTTPS, secure cookies (`NODE_ENV=production`), secrets generation/rotation, and allowed hosts. | Local defaults documented; production guide not yet written. | Deployment target decision. | `README.md`, `server/.env.example`, `client/.env.example`, deployment docs | A deployer can configure production without dev defaults or leaked secrets. |
| P2 | Add automated dependency/security scanning and harmless integration-boundary tests. | No CI/audit automation observed; existing regression tests cover key invariants. | CI/hosting tooling. | CI config, test files | Security checks run reproducibly; new critical issues are caught before merge. |
| P2 | Review frontend route-handler CSRF/origin considerations for production cookies and state-changing POSTs. | SameSite=Lax HttpOnly cookies; auth route validates payload shape; no dedicated CSRF token. | Threat model/deployment topology. | `client/src/app/api/auth/[action]/route.ts`, future route handlers | Origin/CSRF posture documented and defended appropriately without breaking auth flows. |

### Phase 8 — Performance, maintainability, and future improvements

| Priority | Task | Current status | Dependencies | Relevant files | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| P2 | Keep docs synchronized with code and distinguish historical reports from current verification status. | This guide and index link added; some older frontend docs remain snapshots. | Ongoing review process. | `docs/README.md`, this guide, feature/API/architecture docs | New route/model/decision updates corresponding docs; stale claims are marked or corrected. |
| P2 | Add operational visibility (structured log aggregation, correlation ID propagation, queue depth/age metrics). | Correlation IDs and logging exist; no metrics/dashboard config. | Deployment observability stack. | `server/config/settings.py`, workers, deployment config | Operators can see worker backlog, failures, and request correlation without reading DB manually. |
| P3 | Optimize only after production-like load measurements; preserve existing indexes and pagination. | Indexes/pagination already present; no load data. | Measured performance data. | models/migrations/views | Changes are benchmark-driven, with regression tests and no schema drift. |

---

## Section G — Known issues and architectural decisions

### G.1 Known bugs, gaps, and incomplete work

1. **Login lacks organization/role discovery in its own response.** `/api/auth/login` still returns only `access_token`, `token_type`, and `expires_in`; `/api/auth/verify-email` returns a selected `organization_id`. Authenticated `GET /api/auth/me` now lists active memberships/roles/profiles, and the frontend uses it for explicit tenant selection; do not assume login returns tenant claims.
2. **Frontend logout is local-only.** The logout route removes HttpOnly cookies, but an issued bearer token remains valid until expiry because no backend revoke endpoint exists. Verified in live API E2E after logout.
3. **No meeting update/reschedule route.** Source and endpoint reference show only create/list/detail/cancel; do not claim meeting update is implemented.
4. **No meeting/guest frontend.** The backend returns `APP_BASE_URL/meeting/guest?...` guest URLs, but `client/src/app` has no meeting or guest route.
5. **No meeting, calendar, notification, or integration frontend.** The 2026-12-24 slices added auth, OTP resend, organization chooser, onboarding, the workspace dashboard, member/role views, groups, invitation management, and invitation-link acceptance. Meeting creation/calendar, the LiveKit room experience, integration settings, notifications, and usage analytics remain unimplemented in the client.
6. **Integrations are configuration + health probes.** Composio is explicitly a config-only stub (`mcp_endpoint_ref`/enabled only; probe returns 400). No actual Jira/GitHub actions or OAuth flows exist.
7. **Some external service success paths not live-verified.** Resend email send success was verified live on 2026-12-24 after adding an explicit `User-Agent` and using a verified sender domain; Jira success and successful GitHub probes remain for a human with test provider credentials (GitHub invalid-token 401 -> `NEEDS_REAUTH` was verified live).
8. **Local LiveKit uses weak dev credentials.** The reused local container accepted the configured 6-byte development credentials and PyJWT emitted `InsecureKeyLengthWarning`; this is a local-dev artifact and a production blocker if copied unchanged.
9. **Shared auth throttle can affect manual verification.** `auth: 10/hour` per client IP is shared by signup/verify/login; repeated local runs can produce expected 429 responses. Restarting the local Django process resets LocMemCache without weakening settings.
10. **`/health` caller gets 404.** Existing logs show periodic `/health` requests with no matching route. This is not caused by `start-kestrel.sh` and does not break the API, but monitoring integration is incomplete.
11. **Startup script assumes PostgreSQL exists.** It checks reachability and applied migrations, fails clearly, and intentionally does not create/reset a database.
12. **No CI/tags/PR evidence.** No repository CI configuration or tags were found; PR history is not available in Git; only local commit evidence is documented.

### G.2 Important implementation decisions and evidence

| Decision | Evidence | Status / human follow-up |
| --- | --- | --- |
| Keep Django `DEBUG=false` and require `DJANGO_SECRET_KEY` rather than weakening production security. | `server/config/settings.py`; local `.env` was configured locally without printing secrets. | Keep; never commit env/secrets. |
| Store auth tokens as Django signed tokens with 30-minute expiry and salt `kestrel-access-v1`; no token table/revoke flow in current contract. | `server/accounts/services.py`, `authentication.py`, settings; live expiry test. | Keep until product decides whether revocation/refresh is required. |
| Require verified email + active membership for tenant routes; explicit tenant header must be a valid UUID for one of the user's active memberships. | `HasOrganizationTenant`; commit `0af9fba`, fix `60969ee`; regression test plus live checks. | Keep; malformed header now returns 403 rather than 500. |
| Treat `SUPER_ADMIN`/`MEMBER` membership roles separately from Django `is_superuser`; protect final active super-admin. | Models/permissions/views/tests; live check. | Keep; add membership discovery before workspace routing. |
| Use PostgreSQL outbox/job rows for email, room lifecycle, and provider probes rather than synchronous external calls in request handlers. | Models/workers/services; live worker checks. | Keep; external success/health monitoring still needed. |
| Encrypt outbox payloads and integration credentials with Fernet keys from environment; never return credential ciphertext or raw tokens in serializers. | `notifications/outbox.py`, `integrations/secrets.py`, serializers/tests; API E2E confirms redaction. | Keep; rotate keys only with a migration/re-encryption plan. |
| Composite invitation email binding (id + org + token + email match) and hashed invite/guest/OTP tokens. | Services/models/tests; live wrong-token and invalid-guest checks. | Keep. |
| Meeting creation queues LiveKit room operations and snapshots host/member/guest participants instead of trusting live membership later for access. | `meetings/services.py`, `jobs.py`, tests/live checks. | Keep; add update/reschedule semantics carefully if needed. |
| Startup script reuses an existing matching Kestrel Next server and existing LiveKit container when safe, and refuses unrelated port owners. | `start-kestrel.sh`; guarded reuse in live run left unrelated Next on 3001 and existing client/LiveKit untouched. | Present as uncommitted change; human decide whether to commit. |
| Prefer isolated local PostgreSQL container rather than modifying the remote database referenced by pre-existing `.env`. | Local Docker `postgres:16-alpine` used; `.env` is gitignored; no remote writes performed. | Keep local DB isolated; document setup for other developers. |
| Historical frontend reports remain as dated snapshots; current evidence is this guide and fresh verification runs. | Reports dated 2026-12-21; current live checks 2026-12-24. | Keep history, but avoid using old reports as proof of current state. |

### G.3 Decisions requiring human approval

- Whether to change the auth API contract for organization/role discovery and what shape it should take.
- Whether local-only logout is acceptable or token revocation/refresh is required.
- Allowed meeting update/reschedule fields and authorization/lifecycle behavior.
- Whether to commit `start-kestrel.sh`, backend regression fixes, and documentation together or as separate commits; nothing was committed or pushed.
- Provider test credentials/owned domains for safe verification of successful Resend/Jira/GitHub operations.
- Production deployment topology (HTTPS/WSS URLs, secrets management, worker supervisor, `/health` endpoint, CI).

---

## Section H — Human verification checklist

This checklist uses local development only. Never paste real secrets into this document, shell history you share, or issue descriptions. Use synthetic `.invalid` email addresses for signup/meeting tests and an isolated local database.

### H.1 Prerequisites and local configuration

1. **Install dependencies:** Python 3.14-compatible Django stack in `server/.venv` (see `server/requirements.txt`) and Node.js 24/npm in `client/` (`npm ci`). Docker and `ss`/`curl` are needed by `start-kestrel.sh`.
2. **Start a local PostgreSQL container** (example placeholders; choose your own local password and do not reuse production credentials):

```sh
docker run -d --name kestrel-postgres \
  -e POSTGRES_DB=kestrel -e POSTGRES_USER=kestrel \
  -e POSTGRES_PASSWORD='<local-dev-password>' \
  -p 127.0.0.1:5432:5432 postgres:16-alpine
```

3. **Configure `server/.env`** (gitignored; start from `server/.env.example`). Required for backend/startup: `DATABASE_URL` pointing at the local PostgreSQL instance, strong generated `DJANGO_SECRET_KEY`, distinct strong `OTP_PEPPER`, a valid Fernet key for `OUTBOX_FERNET_KEY`, local `LIVEKIT_URL`/`LIVEKIT_PUBLIC_URL`/API key/secret, `LIVEKIT_TOKEN_TTL_SECONDS` in 60–900, and `APP_BASE_URL=http://localhost:3000`. Configure `COMPOSIO_API_KEY` server-side for GitHub/Jira OAuth; static GitHub/Jira token variables and `INTEGRATION_FERNET_KEY` are no longer used. Keep `DJANGO_DEBUG=false` if you want the production-like error behavior; set `DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1`. `RESEND_API_KEY` may be empty for local tests; empty causes queued mail to fail safely as `missing_api_key`.
   - Generate Fernet keys without printing others' secrets, for example:
     ```sh
     cd server
     .venv/bin/python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'
     ```
   - Configure `client/.env.local` with `KESTREL_API_URL=http://127.0.0.1:8000` if the Next client is started independently.
4. **Apply migrations once** (do not reset an existing DB destructively):
   ```sh
   cd server
   .venv/bin/python manage.py check --database default
   .venv/bin/python manage.py migrate
   .venv/bin/python manage.py migrate --check
   ```
5. **Start LiveKit locally** either by letting `start-kestrel.sh` start a `kestrel-livekit` container using your `LIVEKIT_*` credentials or by running an existing local LiveKit container on port 7880 with matching credentials. The pre-existing local dev container uses weak development credentials that trigger a JWT key-length warning; use strong values wherever possible.
6. **Start the stack from repository root:**
   ```sh
   ./start-kestrel.sh
   ```
   Expected: script reuses a matching Kestrel Next process or starts one, starts the API and three workers, waits for `http://127.0.0.1:8000/api/auth/login` (GET returns 405) and `http://localhost:3000/login` (200), and prints the readiness block. Press Ctrl+C to stop processes/containers the script started. If ports 3000/8000 are held by unrelated processes, stop those processes or the script fails intentionally.
7. **Optional: suppress real email side effects locally** by starting with `RESEND_API_KEY` empty in `.env` or via `env RESEND_API_KEY= ./start-kestrel.sh`. Do not put a real provider key in shared logs/screenshots.

### H.2 Automated checks

From repository root:

```sh
cd server
.venv/bin/python manage.py check
.venv/bin/python manage.py makemigrations --check --dry-run
.venv/bin/python manage.py test
cd ../client
npm run lint
npm run typecheck
npm test
# Optional production build when not depending on a running dev server:
npm run build
```

Expected baseline on 2026-12-24 after the frontend build-out: Django system check no issues; no migration changes; **61 backend tests pass** (latest backend run before the meetings/calendar frontend-only slice); ESLint and TypeScript pass; **43 frontend tests across 5 files pass**; production Next build passes. Rerun all suites from a clean checkout or stop a dev server if Next reports a dev lock.

### H.3 Manual API checks (after startup)

Use shell variables for your own local values; do not paste tokens into shared logs. Example flow using JSON (`curl -sS`):

1. **Signup synthetic account:**
   ```sh
   curl -i -X POST http://127.0.0.1:8000/api/auth/signup \
     -H 'Content-Type: application/json' \
     -d '{"email":"human.check@example.invalid","password":"Human-Check-Password-123!"}'
   ```
   Expected: `202` with a generic detail; no OTP/token in response. Check database/worker logs: `EmailDelivery` created, worker attempts delivery; with empty Resend key it becomes `FAILED` with `missing_api_key` (or waits/retries on configured retryable failure).
2. **Read local OTP for test account (development-only helper):** if you do not have a real test inbox, run this from `server/` using the same `server/.env`. It reads the latest encrypted delivery and prints only the code; do not use it with real users.
   ```sh
   cd server
   .venv/bin/python - <<'PY'
   import json, re, os, sys
   sys.path.insert(0, '.')
   os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
   import django; django.setup()
   from django.core import signing
   from notifications.models import EmailDelivery
   from notifications.outbox import _fernet
   delivery = EmailDelivery.objects.filter(recipient='human.check@example.invalid').order_by('-created_at').first()
   payload = json.loads(_fernet().decrypt(delivery.payload_ciphertext.encode()))
   print(re.search(r'<strong>(\d{6})</strong>', payload['html']).group(1))
   PY
   ```
3. **Verify wrong and correct OTP:** send wrong code expecting `400` (`Invalid or expired verification code.`), then correct code expecting `200` with `access_token`, `token_type`, `expires_in=1800`, and `organization_id`. Save `access_token` as `$TOKEN` and `organization_id` as `$ORG` in your shell/private notes.
4. **Missing/tampered/expired token checks:** `GET /api/onboarding/profile` without token -> `401`; with modified token -> `401`. Existing backend tests also verify expired token -> `401`.
5. **Tenant header checks:** `GET /api/onboarding/profile -H "Authorization: Bearer $TOKEN" -H "X-Organization-ID: not-a-uuid"` -> `403` (not `500`); unknown UUID -> `403`; no header with single membership -> `200`.
6. **Onboarding completion:** PATCH `/api/onboarding/profile` with `{"name":"Human Check","company_name":"Kestrel QA","terms_accepted":true}` and tenant header -> `200`, profile `status=COMPLETE`, `terms_accepted_at` set; organization status becomes `ACTIVE`.
7. **RBAC/invite flow:** create a group as super-admin (`201`), duplicate name (`400`), list memberships (`count` includes host), try demoting last super-admin (`400` with last-super-admin message). Post `/api/organizations/invites` with `{"emails":["human.member@example.invalid"]}`; read invite link/token from the encrypted `EmailDelivery` locally (development helper analogous to OTP extraction; never share token). Sign up/verify member with invitation fields; confirm member role `MEMBER`, group assignment if provided, member cannot create group/invite/change role (`403`), and cross-organization header/target requests are denied (`403`/`404`).
8. **Meetings/lifecycle:** POST `/api/organizations/meetings` with `{"meeting_type":"INSTANT","allow_guests":true,"agenda":"Human check","participant_membership_ids":["<member-membership-uuid>"],"guests":[{"name":"Guest","email":"human.guest@example.invalid"}]}` -> `201`, status `PROVISIONING`, guest URL with `#token=` (fragment, not query). Poll `GET /api/organizations/meetings/$MEETING_ID` -> `READY`; verify local LiveKit room exists (LiveKit CLI/dashboard or `manage.py shell` with `meetings.livekit.list_rooms()`). POST member room-token and guest-room-token with raw guest token -> `200` JWTs with correct `video.room`, `roomJoin`, TTL. Verify non-participant member gets `403`; invalid guest capability gets `403`; canceled meeting token gets `400/403`; POST `/cancel` transitions to `CANCELED` and worker deletes the LiveKit room. Scheduled meeting with start/end times returns `SCHEDULED` and can be canceled before start. Run `cd server && .venv/bin/python manage.py reconcile_livekit_rooms`; expected success output.
9. **Integrations/worker:** POST `/api/organizations/integrations` with provider `GITHUB`, `target_repo: "owner/repo"`, `credentials: {"access_token":"ghp_invalid_human_check"}` -> `201`; response never includes credentials. Wait for probe worker; listing shows `NEEDS_REAUTH` with `last_error_code=needs_reauth`/`http_401`. POST manual probe -> `202` with `PENDING`/`attempts=0` (terminal job requeued). Member probe -> `403`. DELETE connection -> `204`, credentials cleared; subsequent probe -> `400`. Browser/API verification must not use real secrets for this check.
10. **Logout semantics:** browser logout clears cookies and protected page redirects to `/login`; an already-issued bearer token remains usable until expiry because backend revocation is not implemented.

### H.4 Manual browser verification

1. Open `http://localhost:3000`; confirm redirect to `/login`. Check heading "Welcome back", accessible labels, and no console errors.
2. Submit invalid credentials -> visible error "Invalid email or password." and no navigation. Submit weak-password signup -> visible validation error "Use at least 12 characters." (or backend validation message) and no account creation.
3. Sign up with a synthetic `.invalid` address -> `/verify-email` ("Check your inbox"), only `kestrel_pending_email` HttpOnly cookie exists; no access cookie yet.
4. Enter wrong OTP -> visible error remains on form. Enter valid OTP (from test email or local helper in H.3) -> redirect `/auth/complete`; confirm `kestrel_access` (and `kestrel_organization` for verification flow) are HttpOnly/SameSite=Lax cookies and pending cookie is cleared.
5. Reload `/auth/complete` -> still authenticated. Click Sign out -> POST `/api/auth/logout` returns 200, session cookies deleted, browser at `/login`; navigating to `/auth/complete` redirects to `/login`.
6. Log in as returning verified user with password -> succeeds and reaches `/auth/complete`; note `kestrel_organization` is absent because login response lacks organization ID (known limitation, not a test failure).
7. Resize to 390px mobile viewport; confirm no horizontal overflow (`document.documentElement.scrollWidth === innerWidth`), form remains readable, labels/buttons reachable, focus visible in login/signup/verify flows.
8. Inspect DevTools Network/Console during flows: no uncaught exceptions, no failed static/chunk requests other than expected intentional 4xx API responses, and no 500 responses. Screenshots can be captured to a local temp folder (for example `/tmp/kestrel-shots/`) and should not be committed with credentials.

This session's evidence was collected with a dedicated headless Google Chrome instance driven over the Chrome DevTools Protocol (not the user's browser profile); it verified entry redirect, invalid login, weak password, signup, wrong OTP, real OTP verification, HttpOnly cookies, persistence, logout/protected redirect, returning-user login, and 390px mobile layout with zero console errors/exceptions/failed requests.

### H.5 Expected failure indications

- **Startup fails with `DJANGO_SECRET_KEY` message:** `.env` missing or `DJANGO_DEBUG=false` without a key. Do not weaken settings; configure local secret.
- **Port 3000/8000 error:** an unrelated or non-matching process owns the port. Stop it or run the existing matching Kestrel process intentionally; never kill unrelated services.
- **`migrate --check` failure:** local DB is stale; run `manage.py migrate` against the intended local DB only.
- **LiveKit preflight failure:** check `LIVEKIT_URL` and API key/secret match the running server; local dev container uses dev credentials.
- **Email worker marks `FAILED missing_api_key`:** expected when `RESEND_API_KEY` is empty; queued OTP/invite payload remains in encrypted outbox for local testing. With a real test key, verify SENT separately.
- **429 on auth endpoints during repeated manual testing:** expected shared auth throttle; wait or restart local Django process (clears LocMemCache) rather than changing production security settings.
- **Meeting stays `SCHEDULED`/`PROVISIONING`:** check worker logs, LiveKit connectivity, and job `available_at`; run `reconcile_livekit_rooms` for drift.
