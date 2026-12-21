# Frontend architecture

The frontend uses Next.js 16.5.3 with the App Router and TypeScript in `client/`. npm is the package manager. Server Components provide route/layout composition; Client Components are limited to interactive authentication forms and logout.

Auth form requests use same-origin Next.js Route Handlers in `client/src/app/api/auth/[action]/route.ts`. The server adapter calls Django with the server-only `KESTREL_API_URL`, a bounded timeout, JSON headers, and `cache: no-store`. The backend access token stays in an HttpOnly, SameSite=Lax cookie; browser JavaScript never receives it. The organization ID is stored in a separate HttpOnly cookie only when the backend returns it during email verification. Login clears any previous organization cookie because the login response does not identify the user's current tenant. A pending signup email uses a ten-minute HttpOnly cookie so the verify page can prefill it without putting the address in a URL. Local logout clears session cookies but cannot revoke the backend token.

The auth app has no public marketing page or authenticated workspace shell. `/` redirects to `/login`; `/signup` and `/verify-email` cover email/password signup and OTP verification. Successful auth currently reaches a continuation page because the backend login response and API set do not provide organization/role discovery. Do not infer roles or tenant access in the browser.

The UI follows `docs/design/DESIGN.md`. `client/docs/DESIGN.md` was removed from the existing frontend-foundation branch after owner direction rejected that conflicting design. See [FRONTEND_SETUP.md](../frontend/FRONTEND_SETUP.md) for local configuration and [FRONTEND_IMPLEMENTATION_PLAN.md](../frontend/FRONTEND_IMPLEMENTATION_PLAN.md) for later slices.
