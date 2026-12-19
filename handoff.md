# Handoff

## Objective
Phase: Slice 1 (`feat/auth-otp-onboarding`). Target outcome: complete and deliver the Django/DRF/PostgreSQL scaffold, email/password signup, hashed and rate-limited OTP verification, tenant-scoped onboarding, asynchronous Resend delivery, audit logging, tests, and feature documentation.

## Completed
- Slice 0 commits `d4b90c8` and `c9d1c1e` are on `chore/backend-preflight`, merged into `dev`, and pushed to `origin/dev` at `c9d1c1e`.
- Created the Django project, accounts, organizations, core, and notifications apps on `feat/auth-otp-onboarding`.
- Added initial migrations for accounts, organizations, audit logs, and the email outbox. No migrations have been applied to the configured PostgreSQL database.
- Added auth and onboarding API behavior, signed bearer tokens, OTP hashing and rate limits, tenant-scoped profile permissions, the encrypted Resend outbox worker, and append-only audit logging.
- Added API and database schema docs, README index, environment example, and a decision log.
- Commit `50e9ce1` contains the auth slice and is pushed to `origin/feat/auth-otp-onboarding`.
- No migrations have been applied to the configured PostgreSQL database.

## Verified
- The signup behavior test returned `404` before the endpoint implementation.
- `DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py test --verbosity 1`: 16 tests passed on an isolated SQLite test database.
- `DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py check`: passed.
- `DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py makemigrations --check --dry-run`: no model drift.
- A direct `SELECT 1` using the configured PostgreSQL `DATABASE_URL` succeeded after installing the driver in `server/.venv`.
- The test runner found an existing remote `test_neondb`; it was left untouched. A separate unique temporary test database created during an earlier run was removed after Django teardown could not close its remaining session.
- Jira `/myself` remains unverified because no Jira base URL is configured. Authenticated GitHub `/user` and repository reads returned `401`; anonymous repository read returned `200`.
- Secret ignore checks matched `server/.env`, local env variants, key files, and `server/secrets/`. The `.env.example` remains trackable. Root `.gitignore` and `skills-lock.json` remain pre-existing untracked files and are not staged.
- LiveKit configuration was not found under `server/`.
- Two independent review tasks stalled and were interrupted. Their isolated test run passed on the earlier 14-test snapshot. The final 16-test snapshot passed in the primary checkout, but no independent model findings were returned.
- Secret ignore checks ran again before commit. `server/.env` is not tracked; the staged path scan found no client or LiveKit Docker/server files.

## Remaining
1. Merge `feat/auth-otp-onboarding` into `dev` and push `dev`. Do not merge or push `main`.
2. Start Slice 2 from updated `dev` on `feat/rbac-groups-invites`.
3. Jira and authenticated GitHub smoke checks still need usable local configuration. The operator chose to continue while those checks remain blocked.

Resume command: `git switch feat/auth-otp-onboarding`.
