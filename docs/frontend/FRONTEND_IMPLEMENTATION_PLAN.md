# Frontend implementation plan

Base: `dev`. Audit: [FRONTEND_AUDIT.md](FRONTEND_AUDIT.md). All application source and frontend configuration belong in `client/`. Each slice starts from the latest `dev`, uses one feature branch in the existing checkout, ends with evidence, and merges only to `dev` through the established process. Do not merge into `main`.

## Slice 1: Next.js foundation and authentication experience

- **Branch:** `feat/next16-foundation`.
- **Objective:** Establish Next.js 16 with TypeScript, npm, App Router, global layout, and accessible sign-in, sign-up, and OTP verification routes. No public landing page or authenticated workspace shell in this slice.
- **Routes/components:** App Router auth routes, local auth API routes, and not-found/error boundaries. Successful auth lands on a minimal signed-in continuation state until the workspace slice. Keep feature routes thin until their slices.
- **APIs/database/docs:** Use the real signup, OTP verification, and login APIs through a server-side same-origin adapter. Store the short-lived token in an HttpOnly cookie. No direct database access. Follow the resolved authority in `docs/design/DESIGN.md`.
- **Validation and states:** Handle backend field errors, invalid/expired OTP, duplicate submissions, network failures, and 401s. Do not claim role/org redirect when login omits those values.
- **Checks:** Actual package scripts, route smoke, keyboard/focus review, production build.
- **Acceptance:** Next.js 16 is verified in the installed dependency tree; app starts from documented commands; source stays in `client/`; no secrets or backend edits.

## Slice 2: Organization context and authenticated workspace

- **Branch:** `feat/workspace-auth-foundation` (first verified slice).
- **Objective:** Add the authenticated workspace shell, organization selection, profile completion, protected navigation, local logout, and resend OTP UX.
- **Status:** Implemented and verified for the authentication/workspace foundation. The slice added the missing backend contracts: `GET /api/auth/me` for active membership/profile discovery and `POST /api/auth/resend-otp` with a 30-second cooldown and maximum three resends per verification flow.
- **Routes/components:** `/workspace` dashboard, `/onboarding`, shared app shell with organization selector, organization chooser for multi-organization users, profile setup form, and resend controls on `/verify-email`.
- **APIs/database/docs:** Same-origin `/api/auth/[action]`, `/api/session/organization`, and allowlisted `/api/kestrel/[...path]` proxy handlers use backend contracts from `docs/api/endpoint-reference.md`. Backend migration `accounts.0003` adds `last_sent_at` and `resend_count` to `EmailOTP`. Tokens and selected organization IDs stay in HttpOnly cookies and are forwarded only server-side.
- **Validation and states:** Login and verification route through backend-returned memberships; a sole membership is selected, while multiple memberships require an explicit chooser. Profile setup mirrors the server's completion rules. Resend UI displays the 30-second countdown, remaining resends, safe errors, and backend-enforced limits. No organization, role, or permission is inferred in the browser.
- **Checks:** 57 Django tests pass on an isolated SQLite database, including resend cooldown, limit, code rotation, invitation binding, no OTP leakage, and membership isolation. Frontend lint, typecheck, 8 Vitest tests, production build, and real browser checks for signup, OTP verification, onboarding, workspace, multi-organization chooser, sign-out, and resend pass.
- **Remaining slices:** Organization/RBAC management, meetings/calendar/LiveKit, integrations, analytics/notifications, and associated backend contract extensions remain for subsequent feature branches. No billing or payment-gateway behavior is implemented.

## Slice 3: Organization and RBAC

- **Branch:** `feat/organization-rbac` (from local `dev` at `3951713`).
- **Status:** Implemented, tested, and verified in a real browser. The frontend uses the existing organization/RBAC contracts without adding new management endpoints.
- **Routes/components:** Protected `/members`, `/groups`, and `/invites` pages under the shared workspace shell, with navigation entries for Dashboard, Members, Groups, Invitations, and Profile setup. Public `/invite` accepts the invitation link for authenticated users, while unauthenticated users get sign-in and signup links that preserve the invitation (login return uses a validated internal `next` path). `MembersManager`, `GroupsManager`, `InvitesManager`, and `InviteAcceptForm` provide the interactive UI; shared loading, empty, error, and pagination states live in `management-ui.tsx`.
- **APIs/database/docs:** Uses `GET/POST /api/organizations/groups`, `GET /api/organizations/memberships`, `PATCH /api/organizations/memberships/{id}/role`, `GET/POST /api/organizations/invites`, and `POST /api/invites/accept` through the same-origin allowlisted `/api/kestrel/[...path]` proxy. The proxy now forwards validated `?page=` values. Invitation email links are generated from `settings.APP_BASE_URL` as `/invite?invitation_id=...&organization_id=...&token=...`; the raw token stays out of API responses and browser-visible UI. No new database migrations or endpoints were added.
- **Validation and states:** Server field and detail errors are displayed safely. Super admins can create groups, change roles (including denial when demoting the last active super admin), and send normalized invite batches with per-address `QUEUED`/`ALREADY_INVITED` results. Members see read-only views and no mutation controls. Invitation acceptance requires a verified authenticated account matching the invite email, switches to the joined organization, and sends incomplete profiles to `/onboarding`. Pagination, empty states, 401 re-authentication, retryable errors, accessible alerts/status regions, and mobile layouts are covered.
- **Checks:** 61 Django tests pass on isolated SQLite, including invite link/tenant binding, role-change authorization/audit, and last-super-admin protection; system check and migration drift check pass. Frontend lint, typecheck, 27 Vitest tests across 3 files, and production build pass. Chrome DevTools verified super-admin and member flows, invite acceptance, role-change denial, read-only member views, and 390px mobile layout with no horizontal overflow.
- **Unavailable controls:** The backend has no group rename/archive/delete, invite revoke/resend, membership suspend/remove, or organization settings routes, so the UI does not expose those actions.


## Slice 3b: Application shell, dashboard, profile

- **Branch:** `feat/app-shell-profile`.
- **Status:** Implemented and automated checks passing; backend gap report added. Merge target is local `dev` only.
- **Scope:** Collapsible icon-rail shell, reusable breadcrumb header, profile menu and routes, optional safe avatar, dynamic setup checklist, real-data dashboard activity chart/calendar/stats, and real instant/scheduled meeting entry points. Details: [APP_SHELL_DASHBOARD_PROFILE_REPORT.md](APP_SHELL_DASHBOARD_PROFILE_REPORT.md).

## Slice 3c: Meetings, calendar, and guest access

- **Branch:** `feat/meetings-calendar` (from local `dev` at `1ec2127`).
- **Status:** Implemented and verified through automated checks and isolated browser/API/SQLite flows; details in [MEETINGS_CALENDAR_REPORT.md](MEETINGS_CALENDAR_REPORT.md).
- **Scope:** `/meetings`, `/meetings/new`, `/meetings/[id]`, `/calendar`, and public `/meeting/guest`; real instant/scheduled creation, filters, pagination, cancellation confirmation, member/guest room-token requests, FullCalendar v6.1.19 month/week/day/year views with event details, and one-time guest links.
- **Contract limits:** No meeting edit/delete/reschedule or participant/guest mutation endpoints exist, so calendar drag/drop and those actions are omitted/disabled. Slice 3c claimed no live media client or live LiveKit/external email path; embedded media was added in Slice 4 below.
- **Checks:** Lint, typecheck, 43 Vitest tests across 5 files, production build; isolated browser/API/SQLite verification of creation, detail, cancellation, calendar, guest denial/success, and 390px responsive layout.

## Slice 3d: Team management refinement

- **Branch:** `feat/team-management-refinement` (from local `dev` at `b3bcb55`).
- **Status:** Implemented and verified through automated checks and isolated browser/API/SQLite flows; details in [TEAM_MANAGEMENT_REPORT.md](TEAM_MANAGEMENT_REPORT.md).
- **Scope:** Unified `/team` section with Members, Groups, and Invitations tabs; `/team/members`, `/team/members/[id]`, `/team/groups`, `/team/groups/[id]`, `/team/invitations`, and shared `/team/invite`; legacy route redirects; complete-directory client search/filter/pagination; accessible action menus and confirmations; responsive styling and breadcrumbs.
- **Contract limits:** Uses only existing membership list/role, group list/create, and invitation list/create routes. Group detail/counts and member/group detail views are derived from the directory and clearly read-only; unsupported group/member/invite lifecycle actions are omitted and documented in [BACKEND_CAPABILITY_GAP_REPORT.md](BACKEND_CAPABILITY_GAP_REPORT.md).
- **Checks:** Lint, typecheck, 55 Vitest tests across 5 files, production build; isolated browser/API/SQLite verification of role promotion/demotion, group creation/detail counts, deduplicated bulk invites, invitation columns, legacy redirects, and 390px responsive layout.

## Slice 3e: Refinement deltas (post-diagnostic)

- **Tracker:** [REFINEMENT_IMPLEMENTATION_TRACKER.md](REFINEMENT_IMPLEMENTATION_TRACKER.md).
- **Slice 1 (`fix/sidebar-hover-shell`):** hover-only expansion when unpinned with reliable collapse, pinned sidebar pushes layout, Box 1 sidebar switcher removed, `/settings/workspace` added for workspace switching and integration destination, calendar toolbar/legend grouping aligned. Verified with lint, typecheck, 55 Vitest tests, production build, and Chrome DevTools DOM/layout/network checks.
- **Slice 2 (`feat/auth-profile-otp-email`):** password visibility toggles, shared profile/account settings tabs, enabled Change email flow with purpose-scoped OTP, token-version session invalidation, and Next.js auth proxy wiring. Verified with Django tests, client checks, and Chrome DevTools request/verify/session-invalidation flow.
- **Slice 3 (`feat/composio-oauth-mcp`):** Composio-managed GitHub/Jira OAuth connect triggers in onboarding and Workspace Settings, server-derived user IDs, status sync/revoke, legacy credential/probe removal, server-only `COMPOSIO_API_KEY`. Verified with 76 Django tests, 63 Vitest tests, lint, typecheck, production build, and Chrome DevTools live link/pending/disconnect checks.
- **Slice 4 (`feat/invites-multigroup-actions`):** mandatory multi-group invite assignment with legacy `group_id` compatibility, M2M migration, resend token rotation and revoke with outbox cancellation, row `...` actions and delivery failure telemetry; copy link omitted because raw tokens are never returned. Verified with 82 Django tests, 66 Vitest tests, lint, typecheck, production build, and Chrome DevTools live checks.
- **Slice 5 (`feat/livekit-embedded-media`):** meeting detail polls until `READY`/`ACTIVE`; member and guest views embed `livekit-client@2.26.3` with camera, mic, screen share, participants, device/error/reconnect states, leave cleanup, and an explicit external new-tab option; JWTs include participant display names. Verified with 82 Django tests, 69 Vitest tests, lint, typecheck, production build, and Chrome DevTools live checks against local LiveKit. All five refinement deltas are complete; `dev` awaits manual verification before `main`.

## Slice 4: Embedded LiveKit media follow-up

- **Branch:** `feat/livekit-embedded-media` (from local `dev` at `96ace88`).
- **Status:** Completed and verified; details in [REFINEMENT_IMPLEMENTATION_TRACKER.md](REFINEMENT_IMPLEMENTATION_TRACKER.md) and [livekit-meetings.md](../features/meetings/livekit-meetings.md).
- **Scope:** Provisioning polling on `/meetings/[id]`, embedded LiveKit WebRTC room for member and guest views, camera/microphone/screen-share controls, participant/screen tiles, device-error/reconnect/expiry states, leave cleanup, external new-tab URL, and display-name JWT claim; backend token eligibility rules remain unchanged.
- **Validation:** Django checks/tests/migration check, client lint/typecheck/Vitest/build, and Chrome DevTools live provisioning, member/guest embedded room, media toggle, responsive boundary, and console/network checks.

## Slice 5: Integrations

- **Branch:** `feat/composio-oauth-mcp` (completed).
- **Objective:** Connect GitHub and Jira through Composio-managed OAuth from onboarding and Workspace Settings, show synced status, allow disconnect, and keep provider credentials out of the browser.
- **Routes/components:** `ComposioIntegrations` in `/onboarding` and `/settings/workspace`; `/api/kestrel/organizations/integrations*` proxy.
- **APIs/database/docs:** Connect/list/disconnect routes; Composio connection fields and legacy cleanup migrations; `docs/features/integrations/jira-github-composio.md`.
- **Validation and states:** Connect, reconnect, pending, active, rate-limited, needs-reauth, disconnect, super-admin-only, and sanitized error states; static credential inputs and probe worker removed.
- **Checks:** Django checks/tests/migration check, client lint/typecheck/Vitest/build, and Chrome DevTools live link/pending/disconnect checks recorded in the tracker.

## Slice 6: Responsive/accessibility closeout and verification

- **Branch:** `feat/frontend-responsive-polish` or `test/frontend-e2e`, only as needed.
- **Objective:** Fix responsive, keyboard, focus, empty/loading/error, and session issues across implemented routes.
- **APIs/database/docs:** No contract changes intended. Update canonical feature docs and reports only where verified behavior changes.
- **Checks:** Actual lint, typecheck, unit/component tests, build, real API integration, and Chrome DevTools browser workflows.
- **Acceptance:** Each available check has a recorded result; unavailable infrastructure is named as blocked; material defects are fixed and retested.

## Decisions and verified blockers

1. The user selected `docs/design/DESIGN.md` as the sole authoritative visual guide. The conflicting `client/docs/DESIGN.md` was removed from the pre-existing `feat/frontend-foundation` checkout after confirming that checkout had no uncommitted changes. That worktree and branch remain intact.
2. `GET /api/auth/me` returns active memberships and onboarding profiles for the authenticated user. Login still omits organization IDs and roles, so the frontend discovers them from this endpoint and keeps tenant selection explicit for multi-organization users. This resolved the earlier blocker for the workspace foundation slice.
3. Backend CORS is not configured. The foundation will use a same-origin Next.js server adapter with a server-only backend URL unless deployment topology proves that impossible.
4. Token storage will use a short-lived HttpOnly cookie in the Next.js layer; logout clears the local cookie, while the backend token remains valid until its 30-minute expiry.
5. A controlled non-production API flow was verified with isolated SQLite, synthetic `.example` accounts, and a local outbox inspection. External Resend inbox delivery/bounce callbacks and third-party GitHub/Jira OAuth completion remain dependent on external accounts/services and are not claimed as verified; embedded LiveKit media was verified against the configured local LiveKit server in Slice 4. Do not create real accounts/invitations or call external integrations without explicit authorization.
6. Next.js 16.5.3 is installed and verified. The environment has Node 24 and npm; frontend source uses npm.
