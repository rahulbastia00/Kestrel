# Frontend architecture

The frontend uses Next.js 16.5.3 with the App Router and TypeScript in `client/`. npm is the package manager. Server Components load session and page data; Client Components handle interactive forms, workspace switching, logout, and resend countdowns.

## Authentication and tenant boundary

Auth form requests use same-origin Route Handlers in `client/src/app/api/auth/[action]/route.ts`. The server adapter calls Django with the server-only `KESTREL_API_URL`, a bounded timeout, JSON headers, and `cache: no-store`. The access token stays in an HttpOnly, SameSite=Lax cookie; browser JavaScript never receives it. Login clears any previous selected-organization cookie because the backend login response does not identify a tenant.

Session context is loaded server-side from `GET /api/auth/me`. The frontend keeps the selected organization ID in a separate HttpOnly cookie and forwards it as `X-Organization-ID` only from server-side code. `POST /api/session/organization` accepts an organization only after confirming that it appears among the authenticated user's active backend memberships. Local logout clears session cookies but cannot revoke the backend token.

Tenant-scoped frontend calls go through the allowlisted same-origin proxy in `client/src/app/api/kestrel/[...path]/route.ts`. It permits only the documented methods and route patterns, attaches the bearer token and selected organization ID server-side, and returns safe JSON responses. This avoids CORS configuration and keeps credentials out of client-side requests.

## Routes and UX

- `/` redirects to `/workspace` when a session cookie exists, otherwise to `/login`.
- `/login`, `/signup`, and `/verify-email` cover authentication and OTP verification. Signup preserves invitation parameters through the verification flow. The verify screen shows a 30-second resend countdown, remaining resends (maximum three), and backend error states.
- `/auth/complete` redirects to `/workspace` for compatibility with earlier links.
- `/workspace` and `/onboarding` live under the protected `(app)` layout. It loads `/auth/me`; without a valid session it redirects to `/login`.
- A single active membership is selected automatically. A user with multiple active memberships chooses explicitly before entering the workspace; an invalid or stale organization cookie falls back to that chooser.
- Incomplete profiles are routed to `/onboarding`. The profile form mirrors the backend's completion rules and displays the verified organization email.
- The workspace shell provides an organization selector, role and organization status, navigation, account identity, and local sign-out, with a mobile drawer at narrow widths.

## Current scope

The workspace dashboard currently reports only backend-backed workspace/profile status. Later slices will add organization/RBAC management, meetings and calendar, integrations, notifications, and analytics from persisted backend records. No organization role, permission, billing, or platform-administration behavior is inferred in the browser.

The UI follows `docs/design/DESIGN.md`. `client/docs/DESIGN.md` was removed from the existing frontend-foundation branch after owner direction rejected that conflicting design. See [FRONTEND_SETUP.md](../frontend/FRONTEND_SETUP.md) for local configuration and [FRONTEND_IMPLEMENTATION_PLAN.md](../frontend/FRONTEND_IMPLEMENTATION_PLAN.md) for later slices.
