# Handoff

## Objective
Phase: Slice 3 (`feat/livekit-meetings`), branch `feat/livekit-meetings`. Target outcome: implement tenant-scoped instant/scheduled meetings, participant snapshots, guest capability URLs, ACL-checked short-lived LiveKit room tokens, and stale-room reconciliation. Keep LiveKit isolated to meeting creation, ACL token minting, and room lifecycle hooks; do not edit LiveKit Docker/server files.

## Completed
- Slice 0 commits `d4b90c8` and `c9d1c1e` are on `chore/backend-preflight` and merged into `dev`.
- Slice 1 commit `50e9ce1` adds the Django/DRF scaffold, email/password auth, hashed and rate-limited OTP verification, signed bearer tokens, tenant-scoped onboarding, an encrypted asynchronous Resend outbox, audit logs, tests, migrations, and feature docs.
- Slice 1 handoff commit `72d616b` records delivery. `feat/auth-otp-onboarding` is pushed, merged into `dev`, and `origin/dev` is pushed at `72d616b`.
- No migrations have been applied to the configured PostgreSQL database.
- Slice 2 is complete. Feature commits `0af9fba`, `60969ee`, and `7d0cdc3` are on `feat/rbac-groups-invites`, pushed to origin, and merged into `dev` by merge commit `ddd7b25`.
- Slice 2 includes organization-scoped groups/memberships/invitations and profiles, owner-to-super-admin data migration, invite-bound OTP signup and authenticated acceptance, hashed invite tokens, encrypted asynchronous per-invite email jobs, row-locked role/acceptance operations, pagination, audit entries, behavior tests, and dual-track docs indexed in README.
- Slice 3 started from pushed `dev` at `391de1b` on `feat/livekit-meetings`. The initial route behavior tests failed on missing-route `404`s before implementation. Completed the `meetings` app in `server/meetings/`: tenant-scoped meeting/snapshot/capability/job models and migrations `0001_initial`/`0002_roomlifecyclejob_correlation_id`; meeting/list/detail/cancel/member-token/guest-token APIs; hashed guest capability links; room lifecycle worker and reconciler; pinned `livekit-api==2.0.1`; placeholder-only LiveKit settings in `server/.env.example`; behavior tests and feature/schema docs indexed in README.
- Slice 3 feature commit `ac843c5` (`feat(meetings): add tenant scoped LiveKit meetings`) is committed on `feat/livekit-meetings`; it has not yet been pushed or merged into `dev`.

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
- Slice 3 verification: all 41 Django behavior tests pass on isolated SQLite; `manage.py check`, `makemigrations --check --dry-run`, and `git diff --check` pass. PostgreSQL `SELECT 1` passed. Local settings report LiveKit API config absent, so no remote LiveKit API call was made; JWT signing/verification uses the SDK locally and room APIs are mocked in tests. Jira and authenticated GitHub remain blocked by Slice 0 local configuration.
- Secret ignore check confirms `server/.env`, `server/.env.local`, and `server/secrets/` are ignored, and `server/.env` is not tracked. Existing root `?? .gitignore` and `?? skills-lock.json` remain unmodified and unstaged.

## Remaining
1. Push `feat/livekit-meetings` at `ac843c5` (plus this handoff update) to origin.
2. Merge the feature branch into `dev` and push `dev`; never merge or push `main`.
3. Slice 4 (`feat/integrations-jira-github-composio`) remains after Slice 3. Keep Composio limited to the non-AI config/health-check stub.
4. Jira, authenticated GitHub, and LiveKit live API smoke checks need valid local configuration. The operator chose to continue while Jira and GitHub checks remain blocked; LiveKit config is also absent.

Resume command: `git switch feat/livekit-meetings`.
