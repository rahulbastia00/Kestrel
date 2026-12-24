# Backend architecture

The existing backend is Django with Django REST Framework. `server/config/urls.py` includes `accounts`, `organizations`, `meetings`, and `integrations` routes beneath `/api/`. `accounts.authentication.SignedBearerAuthentication` verifies signed bearer tokens. Organization middleware/permissions and scoped querysets enforce tenant access.

Organization membership roles are `SUPER_ADMIN` and `MEMBER`. An organization may have multiple active super-admins; role changes are authorized to an active super-admin and cannot demote the last active super-admin. Django platform `is_superuser` is a distinct account flag. No platform administration API is exposed. Login returns only an access token, token type, and expiry; `GET /api/auth/me` returns the user's active memberships, roles, groups, and onboarding profiles for tenant discovery. `POST /api/auth/resend-otp` enforces a 30-second cooldown and a maximum of three resends per verification flow while rotating the code and preserving invitation binding. Invitation emails embed an `APP_BASE_URL`-based `/invite` link carrying the invitation UUID, organization UUID, and raw token as query parameters; raw tokens remain stored hashed and are never returned by the API.

Feature logic is split into Django apps. Email deliveries, meeting room lifecycle operations, and integration probes use persistent job/outbox records and management command workers. Detailed responsibilities and constraints are documented in the canonical cross-layer feature guides under `docs/features/` and the database guides under `docs/database/`.

Frontend work must treat this implementation as stable. If a verified backend defect blocks a UI flow, document the route, source evidence, and smallest proposed fix before changing backend code.
