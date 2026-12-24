# System overview

Kestrel currently has a Django REST Framework backend in `server/` and a Next.js 16 client in `client/` implementing the authentication slice. The client has no public marketing page or workspace shell yet. Authenticated workspace routes follow in a later slice. Login currently lacks organization and role discovery, so the backend contract cannot yet support correct routing for a user in multiple organizations.

The backend owns identity, organization tenancy, RBAC, meetings, integration configuration, asynchronous jobs, and persistence. The browser should use HTTP APIs documented in [the API index](../api/api-contracts.md); it must not access the database or infer authorization from presentation state.

The initial frontend slice is the authentication experience: sign-in, sign-up, and OTP verification. It has no public marketing page and no workspace shell. Authenticated workspace routes follow in a later slice. Login currently lacks organization and role discovery, so the backend contract cannot yet support correct routing for a user in multiple organizations.

Backend endpoints are composed in `server/config/urls.py`. Django settings use PostgreSQL through `DATABASE_URL`, signed bearer authentication, and organization scoping. Email, meeting room lifecycle, and provider probes are handled by background management commands. External provider and LiveKit availability depends on deployment configuration.

The root design document [DESIGN.md](../design/DESIGN.md) is the authoritative visual reference. The conflicting Linear-inspired design file was removed from the separate `feat/frontend-foundation` worktree in commit `9852dad`. See [the frontend audit](../frontend/FRONTEND_AUDIT.md) and the [project development history and reading roadmap](../PROJECT_DEVELOPMENT_HISTORY_AND_READING_ROADMAP.md) for full history, current verification status, and known gaps.
