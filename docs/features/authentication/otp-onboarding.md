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
6. `POST /api/auth/resend-otp` rotates the active verification challenge's code and expiry after a 30-second cooldown, up to three resends per verification flow. It preserves invitation binding and returns only safe metadata.
7. `POST /api/auth/login` checks the email and password. It returns a signed bearer token only for a verified account.
8. `GET /api/auth/me` returns the authenticated user's active memberships with organization, role, group IDs, and per-organization onboarding profile.
9. `GET` and `PATCH /api/onboarding/profile` scope profile access by the authenticated user's organization. The server sets `terms_accepted_at` when the user sends `terms_accepted: true`.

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

Success returns `access_token`, `token_type`, `expires_in`, and a selected `organization_id`. Invalid, expired, consumed, or exhausted challenges return `400`. The API allows five guesses per challenge.

### `POST /api/auth/resend-otp`

Request:

```json
{"email":"person@example.com","invitation_id":"optional-invitation-uuid"}
```

Success returns `202` with a generic detail, `cooldown_seconds: 30`, and `resends_remaining`. The code is rotated and the expiry reset to ten minutes, and the OTP expiry/attempt window starts again. A request during the cooldown returns `429` with `code: "resend_cooldown"`, `retry_after_seconds`, and `resends_remaining`, plus a `Retry-After` header. After three resends, another request returns `429` with `code: "resend_limit_reached"`. Unknown or already verified emails receive the same generic `202` without sending mail. Invite-bound challenges require a matching `invitation_id`; mismatches are treated generically. OTP codes are never returned.

### `POST /api/auth/login`

Request:

```json
{"email":"person@example.com","password":"a-long-password"}
```

Success returns `access_token`, `token_type`, and `expires_in`. Invalid credentials and unverified accounts return `401`.

### `GET /api/auth/me`

Send `Authorization: Bearer <access_token>`. Returns the authenticated user and active memberships only; each membership includes organization ID/name/status, role, active group IDs, and the user's onboarding profile for that organization when present. Suspended memberships are excluded. Tenants are not accepted from this endpoint; it is a discovery summary for selecting an organization.

### `GET` and `PATCH /api/onboarding/profile`

Send `Authorization: Bearer <access_token>`.

`GET` returns the user's organization ID, name, company name, avatar URL, profile status, verified organization email, and terms timestamp.

`PATCH` accepts `name`, `company_name`, `avatar_url`, and `terms_accepted`. The server ignores client-supplied `terms_accepted_at`. It marks the profile and organization active after the user has a verified email, a name, a company name, and accepted the terms.

The API has no list endpoints in this slice. DRF's default page size is 25 for later list endpoints.

## Edge cases and security

### Frontend integration

The frontend provides sign-up, email verification with resend controls, sign-in, profile onboarding, and the authenticated workspace shell. It sends requests through same-origin Next.js route handlers, which call the Django endpoints using the server-only `KESTREL_API_URL` setting. The access token is stored in an HttpOnly, SameSite=Lax cookie by the Next.js layer and is not returned to browser JavaScript. A selected organization ID is kept in a separate HttpOnly cookie and sent server-side as `X-Organization-ID`. Local sign-out clears those cookies; it does not revoke the Django token.

The resend UI starts a 30-second countdown from the signup response, disables resend during cooldown, shows the remaining resend count (maximum three), and displays backend-enforced cooldown and limit errors. It keeps the email and optional invitation ID from pending cookies.

After authentication, the frontend loads `/api/auth/me`. A sole active membership is selected automatically; a user with multiple active memberships chooses explicitly, with no guessed tenant or role. Invalid organization cookies fall back to the chooser. Incomplete profiles route to onboarding. There is no password reset endpoint in this backend slice.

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

The current full backend suite has 57 passing Django behavior tests on an isolated SQLite test database. The auth/resend/session tests cover hashed passwords and OTPs, encrypted outbox content, one-time verification, OTP request limits, resend cooldown and maximum three resends, code rotation, invitation-bound resend matching, no OTP leakage, login gating, `/api/auth/me` authentication and active-membership filtering, tenant-scoped profile access, server-owned terms timestamps, Resend idempotency headers, retry backoff, and append-only audit records. Django's system check passes, and `makemigrations --check --dry-run` reports no model drift. The suite uses SQLite for isolation, so it does not prove PostgreSQL lock behavior.

The separate Slice 0 probes found no Jira base URL. GitHub `/user` and authenticated repository reads returned `401`; the repository read returned `200` without authentication. Fix those local settings before relying on the Jira and GitHub probes.

## Model summary

- `accounts.User` stores email identity, a Django password hash, activation state, and email verification time.
- `accounts.EmailOTP` stores a hashed code, expiry, attempt count, consumption time, resend count (0–3), and last sent timestamp.
- `organizations.Organization` is the pending or active tenant.
- `organizations.Membership` associates users with organizations and provides `SUPER_ADMIN` or `MEMBER` roles.
- `organizations.OnboardingProfile` stores a user's profile and server-stamped terms acceptance within an organization.
- `notifications.EmailDelivery` stores an idempotent, encrypted asynchronous email job and its retry state.
- `core.AuditLog` stores append-only organization actions with actor and request IDs.
