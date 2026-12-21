# Backend architecture

The existing backend is Django with Django REST Framework. `server/config/urls.py` includes `accounts`, `organizations`, `meetings`, and `integrations` routes beneath `/api/`. `accounts.authentication.SignedBearerAuthentication` verifies signed bearer tokens. Organization middleware/permissions and scoped querysets enforce tenant access.

Feature logic is split into Django apps. Email deliveries, meeting room lifecycle operations, and integration probes use persistent job/outbox records and management command workers. Detailed responsibilities and constraints are documented in the canonical cross-layer feature guides under `docs/features/` and the database guides under `docs/database/`.

Frontend work must treat this implementation as stable. If a verified backend defect blocks a UI flow, document the route, source evidence, and smallest proposed fix before changing backend code.
