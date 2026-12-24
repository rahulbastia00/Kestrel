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

## 2026-12-24 addendum: organization and RBAC management

Chrome DevTools verified the `feat/organization-rbac` slice with synthetic accounts on the same isolated Django/Next production setup:

- **Super admin groups:** `/groups` listed seeded groups, created `Design` through the form, showed the success status, and displayed the backend duplicate-name error on a repeat submission.
- **Members and roles:** `/members` listed tenant members, promoted and demoted a member, and refreshed the shell when the signed-in user's own role changed. Attempting to demote the last active super admin displayed `An organization must retain an active super admin.` without changing the row.
- **Invitations:** `/invites` sent an invitation into the named group, showed `1 invitation queued`, then displayed `1 address was already invited` for a normalized duplicate email; the listing showed the invitation as queued/pending and later accepted after browser acceptance.
- **Invitation acceptance:** a guest opened the generated `/invite?...` link, saw sign-in and signup actions preserving the invitation, signed in through `/login?next=...`, confirmed acceptance, selected the joined organization, and was routed to `/onboarding` because the profile was incomplete. Completing the profile reached `/workspace`; the member then saw accepted status in the invitations list and read-only Members/Groups/Invitations pages.
- **Mobile:** with Chrome mobile emulation at 390 × 844, `/members`, `/groups`, and `/invites` had document `scrollWidth` equal to `innerWidth` (390). The off-canvas sidebar was visibility-hidden and non-focusable when closed, opened to 310px with a backdrop and `aria-expanded="true"`, and closed on navigation.
- **Console/errors:** no unexpected client exceptions were observed; deliberate denied role changes and duplicate/unsupported requests returned expected JSON errors.

No external email delivery, provider workers, or LiveKit services were used. See [ORGANIZATION_RBAC_REPORT.md](ORGANIZATION_RBAC_REPORT.md).


## 2026-12-24 addendum: meetings, calendar, and guest access

Chrome DevTools verified `feat/meetings-calendar` against Next.js production on `127.0.0.1:3010` and isolated Django on `127.0.0.1:8010` with synthetic accounts:

- Dashboard displayed real meeting totals, 7-day activity, compact calendar statuses, upcoming meeting, and recent canceled meeting.
- Instant meeting created from the dashboard reached a real meeting detail page; scheduled meeting creation from `/meetings/new` accepted agenda, time window, participant, and guest rows, then displayed the created meeting and one-time guest link.
- Meeting detail rendered real participant/guest snapshot data, opened the cancel confirmation dialog, and persisted `CANCELED` after confirmation.
- `/meetings` and `/calendar` rendered real backend records, filters, and FullCalendar month/week/day/year controls; selecting an event opened the details side panel. Drag/drop remained disabled with an explanatory note.
- Public `/meeting/guest` worked without a signed-in session: it showed the backend `room not ready` denial, then returned a short-lived room token when the isolated test meeting was marked `READY` within its join window. The access token was read only from the URL fragment.
- Mobile emulation at 390 × 844 after the responsive grid fix showed `innerWidth === scrollWidth === 390` on `/meetings`, `/meetings/new`, `/meetings/[id]`, `/calendar`, and `/workspace`.
- No live LiveKit media session, worker-based room provisioning, or external email delivery was configured or claimed. See [MEETINGS_CALENDAR_REPORT.md](MEETINGS_CALENDAR_REPORT.md).

## 2026-12-24 addendum: team management refinement

Chrome DevTools verified `feat/team-management-refinement` against Next.js production on `127.0.0.1:3010` and isolated Django on `127.0.0.1:8010` with synthetic accounts:

- `/team/members` displayed the Members heading, tabs, 6-column table, both memberships, derived group chips, and page summary; the row action menu opened with View details and a role action without clipping; 390 × 844 mobile emulation had `scrollWidth === innerWidth === 390`.
- `/team/members/[id]` showed membership details and a group link; role promotion/demotion used confirmation dialogs, displayed backend success messages, and updated status badges.
- `/team/groups` created `Launch Team`, reloaded with derived count `0`, and displayed the gap note; `/team/groups/[id]` showed read-only details, breadcrumb `Team Management / Groups / Group Details`, and derived member links/counts.
- `/team/invite` showed breadcrumb `Team Management / Invitations / Invite Members` and active Invitations tab; submitting normalized duplicate addresses with `Design` produced two per-address queued results and no raw token display.
- `/team/invitations` showed the 7-column table, pending queued rows, `None available` actions, and explicit resend/revoke limitation copy with no fake buttons.
- `/team`, `/members`, `/groups`, and `/invites` redirected to the expected `/team/*` routes with no horizontal overflow at 1366px.

Backend source was unchanged. See [TEAM_MANAGEMENT_REPORT.md](TEAM_MANAGEMENT_REPORT.md).
