# API integration test report

Date: 2026-12-21. The frontend was tested against the actual Django routes through the Next.js same-origin adapter. The Django process used an isolated SQLite file under `/tmp`, a local-only signing secret, and a generated test Fernet key. It had no email worker, external integration worker, or LiveKit worker. A synthetic `.invalid` address was used for signup; no real user or provider resource was created.

| Endpoint | Method | Scenario | Expected | Actual | Result / blocker |
| --- | --- | --- | --- | --- | --- |
| `/api/auth/signup` | POST | Valid synthetic address and password | 202 generic confirmation, no OTP in response; pending address stays in a short-lived HttpOnly cookie | 202; frontend advanced to email-code form with address prefilled and no address in the URL | Pass. Outbox row stayed queued; no email worker ran. |
| `/api/auth/verify-email` | POST | Well-formed but incorrect six-digit code | 400 and a clear recoverable error | 400; UI showed `Invalid or expired verification code.` | Pass. Live OTP success could not be verified because no controlled inbox/worker was configured. |
| `/api/auth/login` | POST | Verified synthetic local account | 200; token kept server-side in HttpOnly cookie | 200; browser reached signed-in continuation; cookie was HttpOnly, SameSite=Lax | Pass. |
| `/api/auth/login` | POST | Unknown synthetic account | 401, remain on form | 401; UI showed `Invalid email or password.` | Pass. Chrome logged the expected 401 network error; no uncaught JS exception occurred. |
| `/api/auth/login` | POST | Verified account while a stale organization cookie is present | Clear old tenant context because login returns no organization ID | 200; response deleted the stale organization cookie | Pass. |
| `/api/auth/login` | POST | Malformed email at frontend boundary | 400 without forwarding malformed data | 400 from Next.js route validation | Pass. |
| `/api/auth/logout` | POST | Clear local frontend session | 200 and clear frontend cookies | 200; browser returned to `/login` | Pass. Django token is not revoked and expires after 30 minutes. |

The Next.js handler forwards only the supported signup, verify-email, and login payload fields. It does not expose `access_token` to browser JavaScript. The backend returns no organization or role list at login, so multi-organization role routing is blocked by the existing contract. No backend code was changed.

Separately, the existing Django suite passed all 48 tests using its isolated SQLite test database. Those behavior tests cover successful OTP verification, login, tenant isolation, invitation/RBAC behavior, meetings, and integrations; they do not replace live browser-to-email or external-service verification.

## 2026-12-24 addendum: workspace authentication foundation

The later `feat/workspace-auth-foundation` slice added `POST /api/auth/resend-otp` and `GET /api/auth/me`, invitation-aware signup forwarding, same-origin session/organization and allowlisted tenant proxies, and the workspace/onboarding UI. It was verified against an isolated SQLite Django instance and local Next.js production server with synthetic `.example` accounts; OTP success was verified by inspecting the local encrypted outbox. Backend suite: 57 tests pass. Frontend: lint, typecheck, 12 tests, and production build pass. External Resend delivery and external provider workers remain unverified. See [WORKSPACE_AUTH_FOUNDATION_REPORT.md](WORKSPACE_AUTH_FOUNDATION_REPORT.md).

## 2026-12-24 addendum: organization and RBAC management

The `feat/organization-rbac` slice integrated the existing organization/RBAC routes through the same-origin server proxy: group list/create, membership list/role change, invitation list/batch create, and invitation acceptance. It also changed invitation email links to use `APP_BASE_URL` with `invitation_id`, `organization_id`, and `token` query parameters, and added validated `?page=` forwarding for paginated lists.

Verified against an isolated SQLite Django instance on `127.0.0.1:8010` and Next.js production on `127.0.0.1:3010` with synthetic accounts and the local encrypted outbox:

- Super admin created a group, observed duplicate-name validation, sent an invitation batch into a group, saw `QUEUED` and `ALREADY_INVITED` per-address results, and saw the accepted invitation/status in the list.
- Member role promotion/demotion succeeded and appended audit coverage; demoting the last active super admin returned the backend error in the UI.
- A member account saw read-only Members, Groups, and Invitations pages with no mutation controls.
- An unauthenticated invitation link led to sign-in with a safe `next` path; the signed-in invitee accepted, selected the joined organization, completed onboarding, and reached the workspace. A signed-in member was redirected to `/onboarding` while incomplete.
- The generated invitation link was read from the local encrypted outbox; raw tokens were not returned in API responses or rendered in the UI.

Backend: 61 tests pass, `check` passes, and `makemigrations --check --dry-run` reports no changes. Frontend: lint, typecheck, 27 tests, and production build pass. External Resend delivery and provider workers remain unverified. See [ORGANIZATION_RBAC_REPORT.md](ORGANIZATION_RBAC_REPORT.md).


## 2026-12-24 addendum: meetings, calendar, and guest access

The `feat/meetings-calendar` slice integrated the existing meeting contracts through the same-origin allowlisted proxy: paginated meeting list, instant/scheduled creation with participant and guest payloads, meeting detail, creator/super-admin cancellation, member room-token minting, and the public guest-room-token route. The proxy allows `POST /api/kestrel/meetings/guest-room-token` without session or tenant forwarding; all other routes still require the HttpOnly session and forward the selected organization server-side.

Verified against an isolated SQLite Django instance on `127.0.0.1:8010` and Next.js production on `127.0.0.1:3010` with synthetic accounts:

- Creating an instant meeting from the dashboard returned a real `PROVISIONING` meeting with one participant snapshot.
- Scheduling a meeting with a participant and guest returned `SCHEDULED` with one-time guest capabilit(ies); the raw guest token was never returned by list/detail responses or written to reports.
- Canceling through the detail confirmation dialog moved the meeting to `CANCELED` in isolated SQLite.
- All paginated meeting pages were requested with validated `?page=` values and aggregated client-side for dashboard/meeting list/calendar.
- The public guest page correctly surfaced the backend `room not ready` error before readiness and issued a short-lived room token after the controlled test meeting was marked `READY` inside its join window; no live media session or LiveKit worker provisioning was claimed.
- Backend source was unchanged, so the previous 61-test backend result remains the latest backend suite run. Frontend: lint, typecheck, 43 tests across 5 files, and production build pass. See [MEETINGS_CALENDAR_REPORT.md](MEETINGS_CALENDAR_REPORT.md).

## 2026-12-24 addendum: team management refinement

The `feat/team-management-refinement` slice integrated the existing organization contracts under the unified `/team/*` routes without adding backend endpoints: it loads all paginated memberships and groups through `GET /api/kestrel/organizations/memberships` and `GET /api/kestrel/organizations/groups` for client-side search/filter/pagination, keeps `PATCH /api/kestrel/organizations/memberships/{id}/role` behind confirmation, posts normalized invite batches to `POST /api/kestrel/organizations/invites` with singular `group_id`, and lists invitations from `GET /api/kestrel/organizations/invites`.

Verified against the same isolated SQLite Django instance on `127.0.0.1:8010` and Next.js production on `127.0.0.1:3010` with synthetic accounts:

- `/team/members` rendered both synthetic memberships and derived group chips; `/team/members/[id]` promoted and demoted `member@example.com` through confirmation dialogs with persisted backend success messages.
- `/team/groups` created `Launch Team` and reloaded the directory with a derived count of `0`; `Design` detail showed its derived member link and count `1`.
- `/team/invite` normalized and deduplicated `NewTeammate@Example.com, newteammate@example.com\nhost@example.com` into two addresses, showed two queued results, and cleared the input.
- `/team/invitations` displayed recipient/organization/group/status/created/expires/actions columns, pending queued rows, `None available` actions, and no fake resend/revoke controls.
- `/team`, `/members`, `/groups`, and `/invites` redirected to `/team/members`, `/team/members`, `/team/groups`, and `/team/invitations` respectively.

Backend source was unchanged, so the previous 61-test backend result remains the latest backend suite run. Frontend: lint, typecheck, 55 tests across 5 files, and production build pass. See [TEAM_MANAGEMENT_REPORT.md](TEAM_MANAGEMENT_REPORT.md).
