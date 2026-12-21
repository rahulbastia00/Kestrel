# System overview

Kestrel currently has a Django REST Framework backend in `server/` and no frontend implementation on `dev`. The planned browser application must use Next.js 16 and keep all frontend code in `client/`.

The backend owns identity, organization tenancy, RBAC, meetings, integration configuration, asynchronous jobs, and persistence. The browser should use HTTP APIs documented in [the API index](../api/api-contracts.md); it must not access the database or infer authorization from presentation state.

Backend endpoints are composed in `server/config/urls.py`. Django settings use PostgreSQL through `DATABASE_URL`, signed bearer authentication, and organization scoping. Email, meeting room lifecycle, and provider probes are handled by background management commands. External provider and LiveKit availability depends on deployment configuration.

The root design document [DESIGN.md](../design/DESIGN.md) is the `dev` design reference pending resolution of the conflicting design file on the existing `feat/frontend-foundation` worktree. See [the frontend audit](../frontend/FRONTEND_AUDIT.md).
