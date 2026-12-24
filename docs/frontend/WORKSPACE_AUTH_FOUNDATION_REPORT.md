# Workspace authentication foundation report

Date: 2026-12-24. This report covers the first dependency-ordered slice of the meeting-management frontend: the backend session/resend contracts and the authenticated workspace foundation.

## Git information

- Base branch and commit: `dev` at `58a996a`.
- Feature branch: `feat/workspace-auth-foundation`.
- Target merge branch: local `dev` only, after verification. `main` was not modified, and nothing was pushed.
- Scope: one vertical slice containing backend contracts, same-origin frontend proxy/session handling, workspace/onboarding UI, resend UX, tests, and documentation.
- The final branch commit hash is recorded in the merge handoff; use `git log --oneline dev -2` after the local merge to inspect the implementation commit and its parent.

## Implementation summary

### Backend integration and contracts

- Added `EmailOTP.resend_count` and `EmailOTP.last_sent_at` with migration `server/accounts/migrations/0003_emailotp_last_sent_at_emailotp_resend_count_and_more.py` and a database check constraint limiting `resend_count` to 0–3.
- Added `POST /api/auth/resend-otp`:
  - Enforces a 30-second cooldown from the last send time.
  - Allows at most three resends per verification flow.
  - Rotates the six-digit code and refreshes the ten-minute expiry.
  - Preserves invitation binding and treats unknown, already verified, or invitation-mismatched requests generically.
  - Uses a distinct idempotent outbox key per resend.
  - Returns safe retry/remaining-attempt metadata and never returns the OTP or raw account-existence information.
- Added `GET /api/auth/me`, authenticated with the existing signed bearer token:
  - Returns the authenticated user and only active memberships.
  - Includes organization ID/name/status, role, group IDs, and the per-organization onboarding profile when present.
  - Excludes suspended memberships and exposes no platform-admin behavior.
- Extended invitation-bound signup/verification forwarding through the Next.js auth handler. Verification still returns a selected organization ID; login still returns only token/expiry, so tenant discovery relies on `/api/auth/me`.

### Frontend integration and architecture

- Auth proxy (`client/src/app/api/auth/[action]/route.ts`):
  - Supports `signup`, `verify-email`, `resend-otp`, `login`, and local `logout`.
  - Forwards allowed invitation fields (`invitation_id`, `organization_id`, `invite_token`) and resend payloads.
  - Keeps the bearer token in an HttpOnly, SameSite=Lax cookie and stores pending email/invitation context in short-lived HttpOnly cookies.
  - Returns safe field/error responses and never returns the bearer token to browser JavaScript.
- Session and tenant handling:
  - `POST /api/session/organization` accepts an organization only after verifying it against active memberships returned by `/api/auth/me`, then stores the selection in an HttpOnly cookie.
  - `client/src/app/api/kestrel/[...path]/route.ts` is an allowlisted same-origin proxy that forwards the bearer token and `X-Organization-ID` only server-side for documented tenant-scoped endpoints.
  - Server Components load session context; a sole active membership is selected automatically, while multiple memberships require an explicit chooser. Stale/invalid organization cookies fall back to the chooser.
- Routes and components:
  - `/` redirects to `/workspace` or `/login`.
  - `/workspace` shows a backend-backed workspace/profile status dashboard.
  - `/onboarding` mirrors the backend completion rules and allows profile updates.
  - `/auth/complete` redirects to `/workspace`.
  - Protected `(app)` layout provides a responsive workspace shell with organization selector, role/status display, navigation, account identity, and local sign-out. Mobile uses an accessible navigation drawer.
  - Multi-organization users get a chooser with sign-out access.
  - `/verify-email` displays the 30-second countdown, remaining resends (maximum three), success status, and safe backend errors. The resend button is disabled during cooldown or after the limit.
  - Logout reports failures safely instead of leaving an unhandled rejected promise.
- Design/implementation principles applied from the installed skills:
  - Backend source remained the authority for fields, roles, limits, permissions, and completion rules.
  - The slice followed the authoritative `docs/design/DESIGN.md` light Loom-inspired direction: Plus Jakarta Sans, cobalt primary actions, pill buttons, generous radii, ink/muted hierarchy, and preserved existing auth styling.
  - Kept Reusable primitives (`components/ui/icon.tsx`, shared button/field/panel styles) and avoided a second design system.
  - Derived state instead of synchronization effects in the shell; used explicit error association, `aria-busy`, status/alert live regions, 44px touch targets, reduced-motion support, and no horizontal overflow at 390px.
  - Kept passwords/tokens out of browser-readable storage and rendered no secret OTP or credential data.

## Automated testing

### Backend

Command:

```sh
cd server
env DJANGO_DEBUG=true DATABASE_URL=sqlite:////tmp/opencode/kestrel-slice1.sqlite3 \
  .venv/bin/python manage.py test --verbosity 1
```

Result: **57 tests passed** on an isolated SQLite test database. New coverage in `server/accounts/tests/test_auth_api.py` verifies:

- Resend cooldown returns 429 plus retry/remaining metadata.
- Exactly three resends are allowed; the fourth returns `resend_limit_reached`.
- The code rotates and the newest code succeeds in verification.
- Unknown/verified emails receive the generic accepted response with no email queued.
- Invitation-bound resend requires a matching invitation ID and otherwise queues no mail.
- `/api/auth/me` requires authentication, returns active memberships only, includes roles/groups/profiles, and excludes suspended memberships.

Also passed:

```sh
.venv/bin/python manage.py check
.venv/bin/python manage.py makemigrations --check --dry-run
```

No model drift or Django system-check issues.

### Frontend

Commands and results:

| Command | Result |
| --- | --- |
| `npm run lint` | Pass |
| `npm run typecheck` | Pass |
| `npm test` | Pass — 2 test files, 12 tests |
| `npm run build` | Pass — Next.js 16.5.3 production build |

Automated component tests cover login/error handling, invite-aware signup, OTP verification errors, resend cooldown/remaining counts/limit state, chooser routing and denied-org error, onboarding validation/save, and logout failure handling.

### Real browser verification

Environment: isolated Django on `127.0.0.1:8010` backed by `/tmp/opencode/kestrel-e2e.sqlite3`, Next.js production server on `127.0.0.1:3010` with `KESTREL_API_URL` pointing at the isolated API, Chrome DevTools mobile emulation. Synthetic `.example` accounts only; no external providers or real inboxes were used. OTP codes were read from the local encrypted outbox via a one-off management shell command for test verification only.

Verified workflows:

- Signup with synthetic account, pending cookie prefill, initial 30-second resend countdown and “3 resends remaining”.
- Verification with the queued OTP reached onboarding.
- Profile setup validation and completion activated the workspace; dashboard showed role, organization, email, company, terms date, and active status.
- Desktop workspace screenshot reviewed at 1895 × 957; mobile screenshot reviewed at 390 × 844 with document `scrollWidth` = 390 (no horizontal overflow).
- Mobile navigation drawer opens to 310px width over a dimmed backdrop and closes correctly.
- Sign-out from mobile drawer returns to `/login`; unauthenticated `/workspace` redirects to `/login`.
- Resend OTP after cooldown succeeded in the browser: status message shown, countdown restarted at 30s, remaining count changed to 2, and DB/outbox showed one rotated resend with a new idempotency key.
- Multi-organization user with two active memberships saw the explicit organization chooser, switched to the second organization, and saw role/status/profile change to that organization. Chooser sign-out works and clears browser-visible cookies.
- Browser checks found no horizontal overflow on the verify-email mobile view and produced no uncaught runtime errors.

Screenshots generated during verification were local temp artifacts under `/tmp/opencode/` and are not committed.

## Documentation updated

- `docs/api/endpoint-reference.md` and `docs/api/api-contracts.md`
- `docs/features/authentication/otp-onboarding.md`
- `docs/architecture/frontend-architecture.md` and `docs/architecture/backend-architecture.md`
- `docs/database/rbac-groups-invites-schema.md`
- `docs/PRODUCT.md`
- `docs/frontend/FRONTEND_SETUP.md`
- `docs/frontend/FRONTEND_IMPLEMENTATION_PLAN.md`
- This report, plus links/addenda in the frontend README and existing verification snapshots.

## Known limitations and deferred work

- This slice intentionally stops at authentication, workspace selection, profile onboarding, and workspace status.
- Organization/member/group/invite management UI, meetings and calendar, LiveKit meeting room, integrations UI, notifications, meeting history, usage analytics, and platform super-admin analytics remain for later dependency-ordered slices. Backend contracts for several of those are not yet present and must not be invented.
- No payment gateway or billing calculation was added.
- External email delivery through Resend and provider workers were not exercised live; local outbox payloads were inspected in an isolated environment. Live verify-email provider delivery remains dependent on configured workers/credentials.
- Backend tokens remain Django-signed bearer tokens with a 30-minute expiry and no revoke endpoint; local logout clears frontend cookies only.
- Full production PostgreSQL concurrency/lock behavior for migration 0003 was not exercised here; SQLite tests verify application constraints and behavior.

## Human review guidance

1. Start with the backend contracts: inspect `server/accounts/services.py` (`resend_verification_code`), `server/accounts/views.py` (`ResendOTPView`, `AuthMeView`), `server/accounts/serializers.py`, and migration `0003`. Confirm cooldown, 3-resend limit, rotation, invitation matching, and no OTP leakage.
2. Review the trust boundary in `client/src/app/api/auth/[action]/route.ts`, `client/src/app/api/session/organization/route.ts`, and `client/src/app/api/kestrel/[...path]/route.ts`. Confirm tokens and organization selection stay server-side and cookies are HttpOnly/SameSite=Lax.
3. Review tenant behavior in `client/src/lib/workspace/session.ts` and the `(app)` layout/pages. Check that multiple memberships cannot be guessed and stale organization cookies fall back to the chooser.
4. Review UX states in `verify-email-form.tsx`, `onboarding-form.tsx`, `app-shell.tsx`, and `organization-chooser.tsx` for error accessibility, focus, reduced motion, mobile drawer behavior, and safe logout handling.
5. Re-run the commands above. For a local browser check, start an isolated backend and production frontend, then exercise signup → verify → onboarding → workspace → resend and multi-organization selection with synthetic accounts. Do not use real accounts or external integration credentials for review.
6. Verify Git state before merging: only `feat/workspace-auth-foundation` should contain this slice; merge only into local `dev` after review; do not push or modify `main`.
