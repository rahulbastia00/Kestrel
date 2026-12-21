# Frontend implementation plan

Base: `dev`. Audit: [FRONTEND_AUDIT.md](FRONTEND_AUDIT.md). All application source and frontend configuration belong in `client/`. Each slice starts from the latest `dev`, uses one feature branch in the existing checkout, ends with evidence, and merges only to `dev` through the established process. Do not merge into `main`.

## Slice 1: Next.js foundation and app shell

- **Branch:** `feat/frontend-foundation`.
- **Objective:** Establish Next.js 16 with TypeScript, actual package manager, app routing, global layout, accessible navigation, and documented local setup.
- **Routes/components:** App Router root, public auth entry routes, authenticated shell frame, not-found and error boundaries. Keep feature routes thin until their slices.
- **APIs/database/docs:** No API calls; no direct database access. Follow `docs/design/DESIGN.md` after the design conflict is resolved.
- **Validation and states:** Framework route errors and loading behavior. No feature claims or fake data.
- **Checks:** Actual package scripts, route smoke, keyboard/focus review, production build.
- **Acceptance:** Next.js 16 is verified in the installed dependency tree; app starts from documented commands; source stays in `client/`; no secrets or backend edits.

## Slice 2: API boundary and authentication

- **Branch:** `feat/frontend-authentication`.
- **Objective:** Add centralized requests and signup, OTP verification, login, profile completion, protected navigation, and local logout.
- **Routes/components:** Signup, verify email, login, onboarding, shared form/status components.
- **APIs/database/docs:** Auth/profile endpoints in `docs/api/endpoint-reference.md`; canonical guide `docs/features/authentication/otp-onboarding.md`; backend user/profile/OTP records.
- **Validation and states:** Use backend validation, duplicate-submit prevention, generic signup confirmation, unauthorized/expired-session handling. Token storage must be explicitly decided. There is no refresh endpoint.
- **Checks:** Behavior tests and real non-production API/browser flow when an authorized inbox/account and server are available.
- **Acceptance:** Controlled signup-to-onboarding journey works against real API; errors and expiry are clear; no token is logged.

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

## Decisions required before UI implementation

1. Resolve the conflicting design references. The current `dev` reference is `docs/design/DESIGN.md`; the pre-existing `feat/frontend-foundation` worktree contains a different `client/docs/DESIGN.md`.
2. Confirm whether deployment supports same-origin frontend/API routing. Backend CORS is not configured.
3. Select a safe browser token storage approach. Backend has no refresh or revoke endpoint.
4. Confirm non-production API, test account, email path, and whether controlled invitation/configuration actions are authorized.
5. Verify Next.js 16 installation and actual package manager after foundation setup. No frontend manifest exists on `dev`.
