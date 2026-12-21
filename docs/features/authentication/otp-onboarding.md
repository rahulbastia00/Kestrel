# Email, password, and OTP onboarding

## Concepts

Kestrel verifies an email address before it activates an account. A signup request stores a password hash, a salted OTP hash, and an encrypted email payload. A separate worker sends the email through Resend.

At the end of Slice 1, each verified user received one placeholder organization and an organization profile. Slice 2 replaces ownership with `Membership` and makes profiles per-user-per-organization. The API selects an organization through the authenticated membership, using `X-Organization-ID` when the user belongs to more than one organization; a query parameter cannot grant or change access.

The login API returns a Django-signed bearer token that expires after 30 minutes. The token contains the user ID. Django signs it with `DJANGO_SECRET_KEY`.

## Architecture and flow

1. `POST /api/auth/signup` validates the email and password. The server creates an inactive user and an OTP challenge inside a database transaction.
2. The server hashes the six-digit OTP with Django's password hasher and `OTP_PEPPER`. It stores the email body in `notifications.EmailDelivery` as Fernet ciphertext.
3. The server returns `202 Accepted`. The response does not contain the OTP. A worker claims the outbox row and calls Resend with a 10-second timeout and an idempotency key.
4. The worker retries network failures, `429`, and `5xx` responses with exponential backoff. Resend receives the same idempotency key and body on each retry.
5. `POST /api/auth/verify-email` locks the user and OTP rows with `select_for_update()` inside `transaction.atomic()`. A valid code activates the account, records `email_verified_at`, creates an organization, a `SUPER_ADMIN` membership, the default groups, a per-user profile, and an audit entry. Invite-bound verification accepts the locked invitation and joins its organization instead.
6. `POST /api/auth/login` checks the email and password. It returns a signed bearer token only for a verified account.
7. `GET` and `PATCH /api/onboarding/profile` scope profile access by the authenticated user's organization. The server sets `terms_accepted_at` when the user sends `terms_accepted: true`.

Run the email worker as a separate process:

```sh
cd server
.venv/bin/python manage.py process_email_outbox
```

Use `--once` to process one queued delivery and exit.

## API contracts

All routes use JSON. Auth routes are public and rate-limited by IP. OTP creation is also limited to five requests per email per hour. The default anonymous API limit is 60 requests per hour, with an auth-route limit of 10 requests per hour.

### `POST /api/auth/signup`

Request:

```json
{"email":"person@example.com","password":"a-long-password"}
```

Response: `202 Accepted` with a generic confirmation. The response does not reveal whether the email already has an active account. Passwords must pass Django's validators, including a 12-character minimum.

### `POST /api/auth/verify-email`

Request:

```json
{"email":"person@example.com","code":"012345"}
```

Success returns `access_token`, `token_type`, `expires_in`, and `organization_id`. Invalid, expired, consumed, or exhausted challenges return `400`. The API allows five guesses per challenge.

### `POST /api/auth/login`

Request:

```json
{"email":"person@example.com","password":"a-long-password"}
```

Success returns `access_token`, `token_type`, and `expires_in`. Invalid credentials and unverified accounts return `401`.

### `GET` and `PATCH /api/onboarding/profile`

Send `Authorization: Bearer <access_token>`.

`GET` returns the user's organization ID, name, company name, avatar URL, profile status, verified organization email, and terms timestamp.

`PATCH` accepts `name`, `company_name`, `avatar_url`, and `terms_accepted`. The server ignores client-supplied `terms_accepted_at`. It marks the profile and organization active after the user has a verified email, a name, a company name, and accepted the terms.

The API has no list endpoints in this slice. DRF's default page size is 25 for later list endpoints.

## Edge cases and security

### Frontend integration

The frontend provides sign-up, email verification, and sign-in forms. It sends requests through same-origin Next.js route handlers, which call the Django endpoints using the server-only `KESTREL_API_URL` setting. The access token is stored in an HttpOnly, SameSite=Lax cookie by the Next.js layer and is not returned to browser JavaScript. Local sign-out clears that cookie; it does not revoke the Django token.

There is no resend-code endpoint. The UI does not claim to resend an OTP. There is also no password reset endpoint in this backend slice.

The verify response includes `organization_id`, while login returns only the token and expiry. No endpoint lists a user's organizations or roles. The current frontend stops at a signed-in continuation page; it cannot choose the right organization or route a multi-organization user by role. A backend contract change is required before that behavior can be implemented safely.

- Signup does not expose an OTP or account-existence result.
- OTP requests expire after ten minutes. The database stores only a password hash of the code.
- OTP verification increments the attempt counter even when the API returns an error. The transaction commits that counter before returning the error.
- OTP verification locks the user and challenge rows. A challenge can activate an account once.
- The email worker stores OTP email content as Fernet ciphertext. It reads `OUTBOX_FERNET_KEY`, or derives a Fernet key from `DJANGO_SECRET_KEY` when the setting is blank.
- The worker does not log the email body, OTP, Resend key, or provider response body.
- The API creates structured logs with a request correlation ID and returns the ID in `X-Correlation-ID`.
- `AuditLog` rejects application-level updates and deletes.
- `server/.env` contains local secrets. `server/.gitignore` excludes it, local environment variants, key files, and the `secrets/` directory.

## Verification

The Slice 1 auth and outbox suite had 16 passing Django behavior tests on an isolated SQLite test database. Slice 2 adds further coverage; see [RBAC and invitations](../rbac/groups-invites.md). Django's system check passes, and `makemigrations --check --dry-run` reports no model drift. A direct PostgreSQL `SELECT 1` against `server/.env` succeeded during preflight.

The tests cover hashed passwords and OTPs, encrypted outbox content, one-time verification, OTP request limits, login gating, tenant-scoped profile access, server-owned terms timestamps, Resend idempotency headers, retry backoff, and append-only audit records. The suite uses SQLite for isolation, so it does not prove PostgreSQL lock behavior.

The separate Slice 0 probes found no Jira base URL. GitHub `/user` and authenticated repository reads returned `401`; the repository read returned `200` without authentication. Fix those local settings before relying on the Jira and GitHub probes.

## Model summary

- `accounts.User` stores email identity, a Django password hash, activation state, and email verification time.
- `accounts.EmailOTP` stores a hashed code, expiry, attempt count, and consumption time.
- `organizations.Organization` is the pending or active tenant.
- `organizations.Membership` associates users with organizations and provides `SUPER_ADMIN` or `MEMBER` roles.
- `organizations.OnboardingProfile` stores a user's profile and server-stamped terms acceptance within an organization.
- `notifications.EmailDelivery` stores an idempotent, encrypted asynchronous email job and its retry state.
- `core.AuditLog` stores append-only organization actions with actor and request IDs.
