# Kestrel

Kestrel's backend lives in `server/`. It uses Django, Django REST Framework, and PostgreSQL.

## Documentation

The cross-layer documentation index is [docs/README.md](docs/README.md).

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

Set a PostgreSQL `DATABASE_URL`, a strong `DJANGO_SECRET_KEY`, an `OTP_PEPPER`, a Resend API key, and the applicable Fernet keys in `server/.env` before you run migrations. Configure `INTEGRATION_FERNET_KEY` to save Jira or GitHub credentials.

```sh
cd server
python -m venv .venv
.venv/bin/pip install -r requirements.txt
if [ ! -f .env ]; then cp .env.example .env; fi
.venv/bin/python manage.py migrate
.venv/bin/python manage.py runserver
```

Keep `server/.env` out of version control.
