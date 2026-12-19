# Handoff

## Objective
Phase: Slice 2 (`feat/rbac-groups-invites`). Target outcome: add organization groups, memberships with `SUPER_ADMIN` and `MEMBER` roles, single and bulk invitations with per-email delivery status, invite-bound onboarding, and a last-super-admin guard.

## Completed
- Slice 0 commits `d4b90c8` and `c9d1c1e` are on `chore/backend-preflight` and merged into `dev`.
- Slice 1 commit `50e9ce1` adds the Django/DRF scaffold, email/password auth, hashed and rate-limited OTP verification, signed bearer tokens, tenant-scoped onboarding, an encrypted asynchronous Resend outbox, audit logs, tests, migrations, and feature docs.
- Slice 1 handoff commit `72d616b` records delivery. `feat/auth-otp-onboarding` is pushed, merged into `dev`, and `origin/dev` is pushed at `72d616b`.
- No migrations have been applied to the configured PostgreSQL database.

## Verified
- Before implementation, the signup behavior test returned `404` because the route did not exist.
- From `server/`, `DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py test --verbosity 1` passed all 16 tests.
- `DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py check` passed.
- `DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py makemigrations --check --dry-run` reported no model drift.
- A direct `SELECT 1` with the configured PostgreSQL `DATABASE_URL` succeeded. The test runner left the existing remote `test_neondb` untouched. A unique temporary test database created during an earlier run was removed after Django teardown could not close its remaining session.
- Jira `/myself` is blocked because no Jira base URL is configured. Authenticated GitHub `/user` and repository reads returned `401`; anonymous repository read returned `200`.
- Secret ignore checks matched `server/.env`, local env variants, key files, and `server/secrets/`. `server/.env` is not tracked. Root `.gitignore` and `skills-lock.json` remain pre-existing untracked files.
- No LiveKit configuration was found under `server/`.
- Two independent review tasks stalled and were interrupted. Their isolated 14-test snapshot passed. No independent model findings were returned; the final 16-test suite passed in the primary checkout.

## Remaining
1. Write failing behavior tests for RBAC, invitation acceptance, single and bulk invite statuses, idempotency, tenant isolation, and the last-super-admin guard.
2. Implement organization-scoped `Group` and `Membership` models with row locks around invitation acceptance and role changes.
3. Hash invite tokens, bind onboarding to the accepted invite, and queue Resend work with `(invite_id, email)` idempotency keys and retry backoff.
4. Add `docs/rbac-groups-invites.md` and `docs/db/rbac-groups-invites-schema.md`, update the README index, and verify the full test and migration checks.
5. Commit and push `feat/rbac-groups-invites`, merge it into `dev`, and push `dev`. Do not merge or push `main`.
6. Jira and authenticated GitHub smoke checks still need usable local configuration. The operator chose to continue while those checks remain blocked.

Resume command: `git switch dev && git switch -c feat/rbac-groups-invites`.
