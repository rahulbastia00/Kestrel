# Handoff

## Objective
Phase: Slice 2 (`feat/rbac-groups-invites`). Target outcome: add tenant-scoped groups, memberships with `SUPER_ADMIN` and `MEMBER` roles, single and bulk invitations with per-email delivery status, invite-bound onboarding, and a last-super-admin guard.

## Completed
- Slice 0 commits `d4b90c8` and `c9d1c1e` are on `chore/backend-preflight` and merged into `dev`.
- Slice 1 commit `50e9ce1` adds the Django/DRF scaffold, email/password auth, hashed and rate-limited OTP verification, signed bearer tokens, tenant-scoped onboarding, an encrypted asynchronous Resend outbox, audit logs, tests, migrations, and feature docs.
- Slice 1 handoff commit `72d616b` records delivery. `feat/auth-otp-onboarding` is pushed, merged into `dev`, and `origin/dev` is pushed at `72d616b`.
- No migrations have been applied to the configured PostgreSQL database.
- Slice 2 implementation is complete in the worktree. It includes organization-scoped groups/memberships/invitations and profile ownership by user/organization, owner-to-super-admin data migration, invite-bound OTP signup and authenticated existing-user acceptance, hashed invitation tokens, encrypted asynchronous per-invite email jobs, row-locked role/acceptance operations, pagination, and append-only audit entries. Added behavior tests and dual-track docs; root README indexes the new docs.
- Feature commits `0af9fba` (`feat(orgs): add groups memberships and invitations`) and `60969ee` (`fix(auth): resolve tenant profiles through memberships`) are complete on `feat/rbac-groups-invites`. Together they include backend migrations/models/API/tests, membership-based auth profile lookup, Slice 2 docs/schema, README index, and auth schema cross-reference. They have not yet been pushed or merged to `dev`.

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
- Slice 2 final local verification: 25 Django behavior tests passed using an isolated SQLite test database; `manage.py check`, `makemigrations --check --dry-run`, and `git diff --check` passed. The configured PostgreSQL `SELECT 1` smoke check passed without printing connection settings. PostgreSQL migration/row-lock behavior is not yet verified; migrations were not applied.
- Secret ignore check confirms `server/.env`, `server/.env.local`, and `server/secrets/` are ignored, and `server/.env` is not tracked. Existing root `?? .gitignore` and `?? skills-lock.json` remain unmodified and unstaged.

## Remaining
1. Push `feat/rbac-groups-invites` at `60969ee` (plus this handoff update) to `origin`.
2. Merge the feature branch into `dev` and push `dev`; never merge or push `main`.
3. Jira and authenticated GitHub smoke checks still need usable local configuration. The operator chose to continue while those checks remain blocked.

Resume command: `git switch feat/rbac-groups-invites`.
