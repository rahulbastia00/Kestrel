# Frontend architecture

No frontend architecture is implemented on `dev` as of the audit dated 2026-12-21. `client/` is empty and has no package manifest or installed Next.js version to inspect.

The frontend implementation must use Next.js 16 with TypeScript and stay in `client/`. Establish the App Router, package manager, source layout, API boundary, session handling, and test tooling in the foundation slice after checking deployment constraints. Keep server-only secrets out of browser bundles. Do not build token refresh behavior because the backend has no refresh route.

The initial route and feature sequence is in [FRONTEND_IMPLEMENTATION_PLAN.md](../frontend/FRONTEND_IMPLEMENTATION_PLAN.md). The API owns tenant and role enforcement; route guards and hidden controls are usability measures only.
