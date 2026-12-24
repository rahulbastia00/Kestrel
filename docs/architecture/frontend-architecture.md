# Frontend architecture

The frontend uses Next.js 16.5.3 with the App Router and TypeScript in `client/`. npm is the package manager. Server Components load session and page data; Client Components handle interactive forms, workspace switching, logout, and resend countdowns.

## Authentication and tenant boundary

Auth form requests use same-origin Route Handlers in `client/src/app/api/auth/[action]/route.ts`. The server adapter calls Django with the server-only `KESTREL_API_URL`, a bounded timeout, JSON headers, and `cache: no-store`. The access token stays in an HttpOnly, SameSite=Lax cookie; browser JavaScript never receives it. Login clears any previous selected-organization cookie because the backend login response does not identify a tenant.

Session context is loaded server-side from `GET /api/auth/me`. The frontend keeps the selected organization ID in a separate HttpOnly cookie and forwards it as `X-Organization-ID` only from server-side code. `POST /api/session/organization` accepts an organization only after confirming that it appears among the authenticated user's active backend memberships. Local logout clears session cookies but cannot revoke the backend token.

Tenant-scoped frontend calls go through the allowlisted same-origin proxy in `client/src/app/api/kestrel/[...path]/route.ts`. It permits only the documented methods and route patterns, attaches the bearer token and selected organization ID server-side, forwards only a validated `page` query parameter for paginated lists, and returns safe JSON responses. This avoids CORS configuration and keeps credentials out of client-side requests.

## Routes and UX

- `/` redirects to `/workspace` when a session cookie exists, otherwise to `/login`.
- `/login`, `/signup`, and `/verify-email` cover authentication and OTP verification. Signup preserves invitation parameters through the verification flow. The verify screen shows a 30-second resend countdown, remaining resends (maximum three), and backend error states.
- `/auth/complete` redirects to `/workspace` for compatibility with earlier links.
- `/workspace` and `/onboarding` live under the protected `(app)` layout. It loads `/auth/me`; without a valid session it redirects to `/login`.
- `/members`, `/groups`, and `/invites` live under the same protected layout and redirect incomplete profiles to `/onboarding`. They show tenant-scoped lists from `/api/kestrel/organizations/*`, expose group creation, role changes, and invitation batches only to active super admins, and render read-only states for members. Lists use backend page-number pagination and show loading, empty, error, and 401 states.
- `/invite` accepts `invitation_id`, `organization_id`, and `token` from generated invitation emails. Authenticated users confirm acceptance through `POST /api/invites/accept` and then select that organization through `/api/session/organization`; unauthenticated users receive safe sign-in and signup links that preserve the invitation. `/login` accepts only safe internal `next` paths and preserves invitation signup links.
- A single active membership is selected automatically. A user with multiple active memberships chooses explicitly before entering the workspace; an invalid or stale organization cookie falls back to that chooser.
- Incomplete profiles are routed to `/onboarding`. The profile form mirrors the backend's completion rules and displays the verified organization email.
- The workspace shell provides an organization selector, role and organization status, navigation for Dashboard, Members, Groups, Invitations, and Profile setup, account identity, and local sign-out, with a mobile drawer at narrow widths. The off-canvas drawer is hidden from focus and assistive technology while closed.

## Current scope

The frontend now covers the workspace authentication foundation plus organization/RBAC management: members and role changes, groups, invitation batches/status, and invitation acceptance from generated links. All data comes from backend contracts; no client-side role or permission inference is used for authorization. The backend remains authoritative for denied actions such as demoting the last active super-admin.

The backend has no group rename/archive/delete, invite revoke/resend, membership suspend/remove, or organization settings routes, so those controls are not shown. Later slices will add meetings and calendar, LiveKit meeting experience, integrations, notifications, meeting history, usage analytics, and any platform-level administration only after matching backend contracts exist. No billing or payment-gateway behavior is inferred in the browser.

The UI follows `docs/design/DESIGN.md`. `client/docs/DESIGN.md` was removed from the existing frontend-foundation branch after owner direction rejected that conflicting design. See [FRONTEND_SETUP.md](../frontend/FRONTEND_SETUP.md) for local configuration and [FRONTEND_IMPLEMENTATION_PLAN.md](../frontend/FRONTEND_IMPLEMENTATION_PLAN.md) for later slices.
