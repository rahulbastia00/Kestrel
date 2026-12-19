# Kestrel

Kestrel's backend lives in `server/`. It uses Django, Django REST Framework, and PostgreSQL.

## Backend feature guides

| Document | Scope |
| --- | --- |
| [Email, password, and OTP onboarding](docs/auth-otp-onboarding.md) | Signup, email verification, password login, onboarding profile, API contracts, verification results, and model summary. |

## Database schema guides

| Document | Scope |
| --- | --- |
| [Auth and onboarding schema](docs/db/auth-otp-onboarding-schema.md) | Tables, columns, types, nullability, defaults, foreign keys, constraints, indexes, migrations, and ERD for the auth slice. |

## Run the backend

Set a PostgreSQL `DATABASE_URL`, a strong `DJANGO_SECRET_KEY`, an `OTP_PEPPER`, a Resend API key, and a Fernet key in `server/.env` before you run migrations.

```sh
cd server
python -m venv .venv
.venv/bin/pip install -r requirements.txt
if [ ! -f .env ]; then cp .env.example .env; fi
.venv/bin/python manage.py migrate
.venv/bin/python manage.py runserver
```

Keep `server/.env` out of version control.
