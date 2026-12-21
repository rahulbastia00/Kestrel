# Frontend implementation plan

Plan date: 2026-12-21
Base: `dev` at `944a5ea`
Audit: [FRONTEND_AUDIT.md](FRONTEND_AUDIT.md)

This plan sequences work against the APIs verified in backend route declarations, serializers, views, and the feature guides. Each slice must start from current `dev`, use its dedicated branch, stay under `client/` except where a documented API blocker proves a backend change is needed, and end with the checks listed below. Do not merge into `main`.

## Slice 1 — Frontend foundation and application shell

- **Branch:** `feat/frontend-foundation` from latest `dev`.
- **Objective/user functionality:** Establish the smallest deployable TypeScript application, accessible global shell, navigation, route handling, design tokens, and responsive frame.
- **Routes/components:** Framework entry and layout; public sign-in/signup entry points and authenticated shell placeholders. No invented product actions.
- **Backend APIs:** None.
- **Dependencies:** Audit and plan; framework/deployment decision based on the repository/runtime.
- **Validation/errors:** Not applicable to API calls; provide route-level not-found and app error surfaces.
- **Tests:** Framework smoke test, route rendering, keyboard navigation, lint/typecheck/build scripts based on actual installed tools.
- **Acceptance:** Starts with documented command, honors `client/docs/DESIGN.md` tokens and responsive rules, has no console errors, and contains no placeholder feature claims.

## Slice 2 — API client and authentication/onboarding

- **Branch:** `feat/frontend-authentication` from latest `dev` after Slice 1 merges.
- **Objective/user functionality:** Signup, email code verification, login, session expiry handling, profile completion, logout by local token removal, and protected-route redirect.
- **Routes/components:** `/signup`, `/verify-email`, `/login`, `/onboarding`, shared form and status components.
- **Backend APIs:** `POST /api/auth/signup`, `POST /api/auth/verify-email`, `POST /api/auth/login`, `GET/PATCH /api/onboarding/profile`.
- **Dependencies:** Slice 1.
- **Validation/errors:** Use server validation responses; disable duplicate submission; show generic signup confirmation; handle OTP format/expiry and 401; attach bearer token and organization header; on 401 clear token and route to login. No refresh flow.
- **Tests:** Behavior tests for form validation and API outcomes; real non-production requests for signup, invalid OTP/login, successful verification/login, profile read/update when controlled test inbox/account is available; browser journey and session refresh.
- **Acceptance:** Full controlled auth/onboarding journey works against actual APIs; no token or secret is logged; session expiry is understandable.

## Slice 3 — Tenant shell and organization management

- **Branch:** `feat/frontend-organization-management` from latest `dev` after Slice 2 merges.
- **Objective/user functionality:** Display selected organization profile and let authorized super admins view groups, members, and invitations; provide member role management and invite creation supported by backend.
- **Routes/components:** Authenticated dashboard, groups, members, invitations; organization selector only if test account has multiple memberships.
- **Backend APIs:** `GET /api/onboarding/profile`, groups GET/POST, memberships GET/PATCH role, invites GET/POST, invite acceptance POST.
- **Dependencies:** Slice 2.
- **Validation/errors:** Send `X-Organization-ID`; render paginated `count/next/previous/results`; handle 403/404/400 distinctly; avoid showing management affordances to known members while relying on server authorization. Invite token only enters via an explicit invite link flow.
- **Tests:** Tenant request header and paging behavior; role restrictions; safe invite form validation and duplicate-submit prevention; real read requests and controlled invite mutations only with non-production account.
- **Acceptance:** Dashboard data reflects actual tenant API responses, unauthorized operations show access feedback, empty and loading states are usable.

## Slice 4 — Meetings

- **Branch:** `feat/frontend-meetings` from latest `dev` after Slice 3 merges.
- **Objective/user functionality:** Browse meetings, create instant/scheduled meetings, view detail/participants, cancel when permitted, and join rooms when provisioned.
- **Routes/components:** Meeting list, creation form, detail, lifecycle/status feedback, join control.
- **Backend APIs:** Meeting GET/POST/detail/cancel/member-room-token; guest-room-token only for the guest route if product flow requires it.
- **Dependencies:** Slice 2; tenant shell from Slice 3.
- **Validation/errors:** Enforce frontend guidance matching server 12-hour, participant, scheduled date, and guest constraints; display `PROVISIONING`/`SCHEDULED`/`READY`/`ACTIVE`/`CANCELED` statuses; no repeated create/cancel/token calls; treat unavailable LiveKit service as a blocker and do not claim live room verification without it.
- **Tests:** API payload/response behavior, meeting form boundaries, cancellation permissions, browser list/create/detail journey with safe controlled test data. Room join requires configured non-production LiveKit.
- **Acceptance:** Meetings work against actual APIs and accurately represent asynchronous provisioning; room join is verified only when the backend and LiveKit are configured.

## Slice 5 — Integration management

- **Branch:** `feat/frontend-integrations` from latest `dev` after Slice 4 merges.
- **Objective/user functionality:** Super admins view integrations, configure GitHub/Jira/Composio per supported contract, queue probes, show health, and disable a connection.
- **Routes/components:** Integrations settings and provider-specific forms.
- **Backend APIs:** Integrations GET/POST/probe/DELETE.
- **Dependencies:** Slice 2; tenant shell from Slice 3.
- **Validation/errors:** Keep secrets write-only and clear them after submit; never prefill or return secret values; restrict Composio to config fields; render sanitized health/error codes; prevent repeat probes; display 403/400/202/204 accurately.
- **Tests:** Input validation and credential redaction behavior; real read/config/delete only in non-production test tenant; live provider probe only with safe configured test credentials and worker. No real credential capture in screenshots or reports.
- **Acceptance:** UI never displays a saved credential and async probe state matches actual API response and subsequent list state.

## Slice 6 — Responsive polish and end-to-end verification

- **Branch:** `feat/frontend-responsive-polish` or `test/frontend-e2e` from latest `dev` after feature slices merge.
- **Objective/user functionality:** Close accessibility/responsive defects and verify end-to-end journeys across supported workflows.
- **Routes/components:** All implemented routes and shared controls.
- **Backend APIs:** Existing integrations only; no new API.
- **Dependencies:** Slices 1–5 that are implemented and configured.
- **Validation/errors:** Keyboard and focus states, viewport layouts, loading/empty/error/success, protected routes, expired token behavior, network failure handling, no horizontal overflow.
- **Tests:** Project lint/typecheck/unit/component/build checks; Chrome DevTools MCP desktop/mobile journeys; API test report and browser report.
- **Acceptance:** Every available check has a recorded pass or explicit blocker; no material design deviations or browser console/network errors remain.

## Cross-slice boundaries and unresolved setup

- API URL must be a public, configurable base URL or a same-origin proxy target. No client variable exists yet. Keep private backend credentials server-side.
- Auth has no refresh endpoint. Store token only according to a documented client threat model and clear it on expiry/401.
- Before live API tests, verify the configured host is non-production and confirm controlled accounts and email/worker access without printing environment values.
- CORS is not configured. Resolve via same-origin proxy where deployment permits; otherwise record evidence for a narrow backend CORS slice before changing backend code.
- `handoff.md` is tracked and not ignored in the current repository. Correcting that conflicts with the frontend-only restriction and needs a separately justified repo-level docs/ignore slice if this phase requires handoff updates.
- No build, lint, typecheck, unit, integration, or e2e commands can be specified until the frontend toolchain is selected and installed. Do not invent script names.
