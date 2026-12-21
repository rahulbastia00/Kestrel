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

- **Branch:** `feat/frontend-workspace-shell`.
- **Objective:** Add the authenticated workspace shell, organization selection, profile completion, protected navigation, and local logout.
- **Routes/components:** Workspace, organization context/selector, profile onboarding, shared status components.
- **APIs/database/docs:** Profile and org/membership APIs in `docs/api/endpoint-reference.md`; canonical guides `docs/features/authentication/otp-onboarding.md` and `docs/features/rbac/groups-invites.md`; organization, membership, and profile records.
- **Validation and states:** Role and tenant routing must use backend-returned membership data. No organization discovery endpoint currently exists, so this slice is blocked until an approved API contract is available. There is no refresh endpoint.
- **Checks:** Behavior tests, tenant-boundary tests, and real non-production API/browser flow when an authorized account and server are available.
- **Acceptance:** A multi-organization user can select only memberships returned by the backend, and tenant data remains isolated. Do not ship guessed tenant or role selection.

## Slice 3: Organization and RBAC

- **Branch:** `feat/frontend-organization-management`.
- **Objective:** Show organization profile, groups, members, and invites; expose role/group/invite management to eligible users.
- **Routes/components:** Organization pages, groups, member list, invitation list and form, invite acceptance route.
- **APIs/database/docs:** Groups, memberships, role, invites, acceptance endpoints; `organizations` models; `docs/features/rbac/groups-invites.md` and its database guide.
- **Validation and states:** Send tenant header where required; handle paginated results, empty data, 400/401/403/404, and duplicate invites. Server remains authoritative for roles.
- **Checks:** Behavior tests, authorized read and controlled mutation against non-production tenant, browser permission checks.
- **Acceptance:** Data follows selected tenant and restricted actions explain server denials.

## Slice 4: Meetings

- **Branch:** `feat/frontend-meetings`.
- **Objective:** List, create, inspect, cancel, and join meetings supported by the backend.
- **Routes/components:** Meeting list, creation form, details/participants, lifecycle status and join affordance.
- **APIs/database/docs:** Meeting and room-token endpoints; `meetings` records; `docs/features/meetings/livekit-meetings.md`.
- **Validation and states:** Match serializer constraints; show asynchronous provisioning and failures. Do not claim live room success without configured workers and LiveKit.
- **Checks:** Behavior tests and controlled real API flow. Live join verification only when available.
- **Acceptance:** Meeting statuses and permitted actions reflect server responses.

## Slice 5: Integrations

- **Branch:** `feat/frontend-integrations`.
- **Objective:** List/configure supported GitHub, Jira, and Composio records, queue probes, show health, and disable a connection.
- **Routes/components:** Integration settings, provider-specific configuration, probe status.
- **APIs/database/docs:** Integration endpoints; integration models; `docs/features/integrations/jira-github-composio.md`.
- **Validation and states:** Never repopulate stored credentials. Render sanitized health/error codes and asynchronous probe outcomes. Composio remains configuration-only.
- **Checks:** Credential-redaction behavior tests and controlled non-production APIs. Provider probes require safe test settings/workers.
- **Acceptance:** Secrets disappear after submit and never appear in API responses or reports.

## Slice 6: Responsive/accessibility closeout and verification

- **Branch:** `feat/frontend-responsive-polish` or `test/frontend-e2e`, only as needed.
- **Objective:** Fix responsive, keyboard, focus, empty/loading/error, and session issues across implemented routes.
- **APIs/database/docs:** No contract changes intended. Update canonical feature docs and reports only where verified behavior changes.
- **Checks:** Actual lint, typecheck, unit/component tests, build, real API integration, and Chrome DevTools browser workflows.
- **Acceptance:** Each available check has a recorded result; unavailable infrastructure is named as blocked; material defects are fixed and retested.

## Decisions and verified blockers

1. The user selected `docs/design/DESIGN.md` as the sole authoritative visual guide. The conflicting `client/docs/DESIGN.md` was removed from the pre-existing `feat/frontend-foundation` checkout after confirming that checkout had no uncommitted changes. That worktree and branch remain intact.
2. The backend login response omits organization IDs and roles. There is no endpoint to list a user's organization memberships. If an account belongs to multiple organizations, tenant selection and role-based redirect cannot be implemented from existing APIs. The frontend will not guess. This blocks accurate multi-org post-login routing until a minimal backend contract is approved.
3. Backend CORS is not configured. The foundation will use a same-origin Next.js server adapter with a server-only backend URL unless deployment topology proves that impossible.
4. Token storage will use a short-lived HttpOnly cookie in the Next.js layer; logout clears the local cookie, while the backend token remains valid until its 30-minute expiry.
5. A controlled non-production API, test account, inbox, and worker configuration remain unverified. Do not create real accounts/invitations or call external integrations without explicit authorization.
6. Next.js 16.5.3 is installed and verified. The environment has Node 24 and npm; frontend source uses npm.
