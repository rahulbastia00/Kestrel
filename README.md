# Kestrel

Kestrel's backend lives in `server/`. It uses Django, Django REST Framework, and PostgreSQL.

## Documentation

The cross-layer documentation index is [docs/README.md](docs/README.md). For the end-to-end development history, architecture diagrams, reading order, roadmap, and human verification checklist, start with [Project development history and reading roadmap](docs/PROJECT_DEVELOPMENT_HISTORY_AND_READING_ROADMAP.md).

## Backend feature guides

| Document | Scope |
| --- | --- |
| [Email, password, and OTP onboarding](docs/features/authentication/otp-onboarding.md) | Signup, email verification, password login, onboarding profile, API contracts, verification results, and model summary. |
| [Organization groups, memberships, and invitations](docs/features/rbac/groups-invites.md) | Tenant-scoped groups and roles, single/bulk invitations, invite-bound onboarding, API contracts, and verification results. |
| [LiveKit meetings](docs/features/meetings/livekit-meetings.md) | Instant/scheduled meetings, participant snapshots, guest capabilities, room-scoped tokens, lifecycle workers, and verification results. |
| [Jira, GitHub, and Composio configuration](docs/features/integrations/jira-github-composio.md) | Encrypted credentials, tenant-scoped read-only probes, health states, async retry worker, and Composio config stub. |

## Database schema guides

| Document | Scope |
| --- | --- |
| [Auth and onboarding schema](docs/database/auth-otp-onboarding-schema.md) | Tables, columns, types, nullability, defaults, foreign keys, constraints, indexes, migrations, and ERD for the auth slice. |
| [Groups, memberships, and invitations schema](docs/database/rbac-groups-invites-schema.md) | Tenant tables, membership and invitation constraints, indexes, profile/OTP changes, migration order, and ERD for Slice 2. |
| [Meetings schema](docs/database/livekit-meetings-schema.md) | Meeting, participant snapshot, guest capability, and room job tables, constraints, indexes, migration notes, and ERD. |
| [Integrations schema](docs/database/integrations-jira-github-composio-schema.md) | Integration connections and probe jobs, columns, constraints, indexes, migration notes, and ERD. |

## Run the backend

Set a PostgreSQL `DATABASE_URL`, a strong `DJANGO_SECRET_KEY`, an `OTP_PEPPER`, a Resend API key, and `OUTBOX_FERNET_KEY` in `server/.env` before you run migrations. Configure `COMPOSIO_API_KEY` on the server for GitHub and Jira Composio OAuth connections; static GitHub/Jira tokens and `INTEGRATION_FERNET_KEY` are no longer used.

```sh
cd server
python -m venv .venv
.venv/bin/pip install -r requirements.txt
if [ ! -f .env ]; then cp .env.example .env; fi
.venv/bin/python manage.py migrate
.venv/bin/python manage.py runserver
```

Keep `server/.env` out of version control.

## Start the local development stack

After installing the client and backend dependencies and configuring `server/.env`, run this from the repository root:

```sh
./start-kestrel.sh
```

The script validates required `server/.env` configuration without printing secrets, checks PostgreSQL connectivity and `manage.py migrate --check`, and probes LiveKit with the configured credentials. It reuses a running Kestrel Next.js client on `KESTREL_CLIENT_PORT` only when it is verified as this `client/` directory with the expected `KESTREL_API_URL`; otherwise it starts the client or fails clearly if the port belongs to another process. It reuses or starts a LiveKit Docker container, then starts Django and the email outbox, meeting room lifecycle, and integration probe workers, waiting for HTTP readiness and stopping tracked processes on Ctrl+C.

PostgreSQL must already be available and migrated at the `DATABASE_URL` configured in `server/.env`; the script checks the schema state but does not create, reset, or modify a database. `RESEND_API_KEY` may be left empty for local checks: queued mail fails safely with `missing_api_key` instead of calling Resend. See the [human verification checklist](docs/PROJECT_DEVELOPMENT_HISTORY_AND_READING_ROADMAP.md#section-h--human-verification-checklist) for local setup details.
