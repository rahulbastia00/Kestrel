# Browser test report

Date: 2026-12-21. Browser: Google Chrome headless with Chrome DevTools Protocol. The connected Chrome DevTools MCP timed out while establishing its browser connection, so these checks used the local Chrome binary directly over CDP. App: Next.js 16.5.3 dev server at `http://127.0.0.1:3001` because port 3000 was already in use. API: local Django on port 8000 backed by an isolated temporary SQLite database. No real accounts, inboxes, or external services were used.

| Workflow | Steps | Expected | Actual | Result |
| --- | --- | --- | --- | --- |
| Application entry | Open `/` | Redirect to authentication | 307 to `/login` | Pass |
| Sign-in page | Open `/login` | Accessible email/password form and sign-up link | Page rendered; title, labels, and inputs present | Pass |
| Successful sign-in | Submit seeded, verified synthetic credentials | Backend accepts; session cookie is HttpOnly; continue | Routed to `/auth/complete`; `kestrel_access` was HttpOnly and SameSite=Lax | Pass |
| Sign-out | Select Sign out | Clear local frontend session and return to login | Cookies cleared by frontend route; returned to `/login` | Pass. Backend token remains valid until expiry. |
| Sign-up | Submit a synthetic `.invalid` address and valid password | Backend 202 and OTP entry route | 202; routed to `/verify-email` with address prefilled from a short-lived HttpOnly cookie | Pass. No email was sent because the worker was stopped. |
| OTP rejection | Submit a six-digit wrong code | Show backend validation message and keep form | 400; form showed invalid/expired code | Pass |
| Invalid login | Submit unknown synthetic account | Show safe error and stay on page | 401; error shown; no uncaught runtime exception | Pass |
| Mobile layout | Open `/login` at 390 × 844 | No horizontal overflow; usable form | Document width 390px; form width 354px; no overflow | Pass |
| Console/network | Review browser messages during tested workflows | No runtime faults or unexpected failures | No uncaught JS exception. One expected 401 resource log from deliberate invalid-login test. | Pass with expected negative response |

Desktop and mobile login screenshots were captured and visually reviewed during this run. The UI follows the root Loom-inspired light reference and uses no dark Linear styling. OTP success through email delivery, a timed 30-minute session expiry, protected workspace routes, tenant selection, role redirects, and authenticated dashboard behavior remain untested because they are outside this auth slice or require backend capabilities/configuration that do not exist.

## 2026-12-24 addendum: workspace authentication foundation

The later slice was verified with Chrome DevTools against Next.js production on `127.0.0.1:3010` and an isolated Django API on `127.0.0.1:8010`. Verified signup, OTP verification using the local encrypted outbox, onboarding completion, workspace dashboard, mobile drawer at 390 × 844 (no horizontal overflow), sign-out, unauthenticated workspace redirect, resend OTP countdown/remaining count/success state, multi-organization chooser and organization switching, and chooser sign-out. See [WORKSPACE_AUTH_FOUNDATION_REPORT.md](WORKSPACE_AUTH_FOUNDATION_REPORT.md) for full evidence and limitations.
