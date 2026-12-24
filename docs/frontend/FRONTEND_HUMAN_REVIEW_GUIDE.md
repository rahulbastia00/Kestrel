# Frontend Human Review Guide

This guide records the frontend work completed so far. The current integration branch is `dev`; `main` was not changed. File paths below are relative to the repository root.

## Branch history

| Branch | Parent | Objective | Created / commit | Merge status |
| --- | --- | --- | --- | --- |
| `docs/frontend-audit` | `dev` (`b32bca6`) | Organize central docs, audit the frontend/backend, and plan the work | `1beaa31` | Fast-forwarded into local `dev`; ancestor of current `dev` |
| `feat/next16-foundation` | Updated `dev` (`1beaa31`) | Add Next.js 16 foundation and API-backed sign-in, sign-up, and email OTP | `3c5fa52` | Fast-forwarded into local `dev`; current `dev` contains it |
| `feat/frontend-foundation` (existing second checkout) | Existing branch based on earlier `dev` | Prior foundation documentation | `9852dad` removes only `client/docs/DESIGN.md`, the rejected Linear-inspired design guide | Not merged into current `dev`; checkout and branch preserved. The worktree was clean before the targeted removal; its separate audit and plan files were left in place. |

The only worktrees are `/home/rahul-bastia/Desktop/Kestrel` (`dev`) and the pre-existing `/home/rahul-bastia/Desktop/Kestrel-frontend-docs` (`feat/frontend-foundation`). No additional worktree was created. The local `dev` is two commits ahead of `origin/dev` (the audit and auth commits); nothing was pushed.

## Commit history

| Commit | Message | Files and purpose |
| --- | --- | --- |
| `1beaa31` | `docs: audit frontend and organize project guides` | Root `.gitignore`, root `README.md`, `docs/README.md`, API and architecture guides, moved feature and database documents, and initial frontend audit/plan. Kept the local handoff file ignored. |
| `3c5fa52` | `feat(frontend): add API-backed authentication experience` | Added the Next.js app, auth routes/components/API adapter/tests, product facts, updated architecture and feature docs, setup instructions, and API/browser test reports. |
| `ec77a47` | `docs(frontend): add human review guide` | Added this review guide and updated `docs/README.md` to link it and record the resolved design decision. |
| `9852dad` | `docs: remove conflicting client design reference` | Deleted only the 314-line conflicting `client/docs/DESIGN.md` from the existing second worktree. The authoritative `docs/design/DESIGN.md` in the primary checkout was not changed. |

## Recommended review sequence

1. **Product and visual authority:** read `docs/PRODUCT.md`, then `docs/design/DESIGN.md`. Confirm the light Loom-inspired direction and that product facts reflect the user's decisions.
2. **Backend evidence and constraints:** read `docs/frontend/FRONTEND_AUDIT.md`, `docs/api/endpoint-reference.md`, and `docs/features/authentication/otp-onboarding.md`. Check the documented missing organization discovery endpoint and the separation between organization membership roles and Django platform superuser status.
3. **Implementation sequence and architecture:** read `docs/frontend/FRONTEND_IMPLEMENTATION_PLAN.md`, `docs/architecture/frontend-architecture.md`, and `docs/frontend/FRONTEND_SETUP.md`. The next workspace slice is explicitly blocked from implementing role/org redirects until the backend returns membership context.
4. **App entry and API boundary:** inspect `client/src/app/page.tsx`, `client/src/app/api/auth/[action]/route.ts`, and `client/src/lib/auth/backend.ts`. The root routes to login; the server adapter talks to the configured backend and keeps the access token in an HttpOnly cookie.
5. **User journeys:** inspect `client/src/components/auth/login-form.tsx`, `signup-form.tsx`, and `verify-email-form.tsx`, then their thin route pages under `client/src/app/`. Review validation, error, duplicate-submit, and completion states.
6. **Visual and responsive behavior:** inspect `client/src/components/auth/auth-frame.tsx` and `client/src/app/globals.css`; compare against the authoritative design and verify keyboard focus and narrow viewport behavior.
7. **Tests and observed results:** read `client/tests/login-form.test.tsx`, `docs/frontend/API_INTEGRATION_TEST_REPORT.md`, and `docs/frontend/BROWSER_TEST_REPORT.md`. These reports distinguish locally verified behavior from unavailable real email/workspace flows.
8. **Git evidence:** use `git show --stat 1beaa31`, `git show --stat 3c5fa52`, and `git show --stat 9852dad`. Verify `git branch --contains 3c5fa52` and `git worktree list` before further branch work.

## Complete file inventory

The following files were added or modified by the two commits currently integrated into `dev` (`1beaa31` and `3c5fa52`). No backend implementation file was modified.

### Frontend architecture and configuration

- **New:** `client/.env.example`, `client/.gitignore`, `client/AGENTS.md`, `client/README.md`, `client/eslint.config.mjs`, `client/next.config.ts`, `client/package-lock.json`, `client/package.json`, `client/tsconfig.json`, `client/vitest.config.mts`.
- **New:** `client/src/app/layout.tsx`, `client/src/app/page.tsx`.

### Pages and routes

- **New:** `client/src/app/login/page.tsx`, `client/src/app/signup/page.tsx`, `client/src/app/verify-email/page.tsx`, `client/src/app/auth/complete/page.tsx`.
- **New:** `client/src/app/api/auth/[action]/route.ts`.

### UI components

- **New:** `client/src/components/auth/auth-frame.tsx`, `client/src/components/auth/login-form.tsx`, `client/src/components/auth/logout-button.tsx`, `client/src/components/auth/signup-form.tsx`, `client/src/components/auth/verify-email-form.tsx`.
- **New:** `client/src/app/globals.css`.

### API integration and auth utilities

- **New:** `client/src/lib/auth/api-error.ts`, `client/src/lib/auth/backend.ts`, `client/src/lib/auth/submit.ts`.

### Tests

- **New:** `client/tests/login-form.test.tsx`, `client/tests/setup.ts`.

### Product, feature, API, and architecture documentation

- **New:** `docs/PRODUCT.md`.
- **Modified:** `docs/README.md`, `docs/api/api-contracts.md`, `docs/api/endpoint-reference.md`, `docs/architecture/backend-architecture.md`, `docs/architecture/frontend-architecture.md`, `docs/architecture/system-overview.md`, `docs/features/authentication/otp-onboarding.md`, `docs/features/rbac/groups-invites.md`.
- **Moved/renamed in audit commit:** `docs/db/auth-otp-onboarding-schema.md` to `docs/database/auth-otp-onboarding-schema.md`; `docs/db/integrations-jira-github-composio-schema.md` to `docs/database/integrations-jira-github-composio-schema.md`; `docs/db/livekit-meetings-schema.md` to `docs/database/livekit-meetings-schema.md`; `docs/db/rbac-groups-invites-schema.md` to `docs/database/rbac-groups-invites-schema.md`; feature guides moved from the docs root to `docs/features/authentication/otp-onboarding.md`, `docs/features/integrations/jira-github-composio.md`, `docs/features/meetings/livekit-meetings.md`, and `docs/features/rbac/groups-invites.md`.
- **Modified:** root `.gitignore`, root `README.md`.

### Frontend documentation

- **New:** `docs/frontend/API_INTEGRATION_TEST_REPORT.md`, `docs/frontend/BROWSER_TEST_REPORT.md`, `docs/frontend/FRONTEND_AUDIT.md`, `docs/frontend/FRONTEND_IMPLEMENTATION_PLAN.md`, `docs/frontend/FRONTEND_SETUP.md`.
- **Local-only, ignored:** root `handoff.md` remains present and is ignored by `.gitignore`.

### Existing second worktree

- **Deleted in that worktree only:** `client/docs/DESIGN.md` (commit `9852dad`). It was the conflicting Linear-inspired dark guide. This deletion is not part of current `dev`; the authoritative guide remains `docs/design/DESIGN.md` in the primary checkout.

## Verification summary

| Check | Result |
| --- | --- |
| Next.js production build | Pass, Next.js `16.5.3` |
| ESLint | Pass (`npm run lint`) |
| TypeScript | Pass (`npm run typecheck`) |
| Component tests | Pass, 5 tests (`npm test`) |
| Real local API/browser auth checks | Signup accepted, invalid OTP error, login, HttpOnly cookie, logout, stale organization-cookie removal, and mobile width behavior verified; details in the reports above |
| Backend regression suite | Pass, 48 tests; backend source was not modified |
| Production dependency audit | Pass, 0 vulnerabilities (`npm audit --omit=dev`) |
| Connected Chrome DevTools MCP | Unavailable; browser checks used local headless Google Chrome via CDP instead |

Known limitations: the legacy 2026-12-21 authentication slice had no organization discovery endpoint or role-discovery contract. The 2026-12-24 `feat/workspace-auth-foundation` slice adds `GET /api/auth/me` and `POST /api/auth/resend-otp`, plus the workspace shell, organization chooser, onboarding, and resend UX; see [WORKSPACE_AUTH_FOUNDATION_REPORT.md](WORKSPACE_AUTH_FOUNDATION_REPORT.md). External email worker/inbox delivery, LiveKit meetings, integrations, analytics, and notifications remain unverified or outside that slice. Logout clears local browser cookies; the backend has no token revoke endpoint, so an issued token remains valid until expiry.

The 2026-12-24 `feat/organization-rbac` slice adds protected Members, Groups, and Invitations pages, invitation acceptance at `/invite`, safe login `next` returns, pagination forwarding, and responsive management styles. It updates invitation link generation to use `APP_BASE_URL` plus the accepted invitation context. See [ORGANIZATION_RBAC_REPORT.md](ORGANIZATION_RBAC_REPORT.md) for review sequence, tests, browser evidence, and scope limits.

## Current integration state

`dev` contains `3c5fa52`; the documentation commits and later guide corrections are also present in the current `dev` history. No push was made. `main` is unchanged. The primary worktree is clean after this guide is committed. The separate pre-existing worktree remains available on `feat/frontend-foundation` and was not removed.

The 2026-12-24 `feat/meetings-calendar` slice adds meeting list/scheduling/detail/cancel, FullCalendar calendar views, public guest access, and tests; see [MEETINGS_CALENDAR_REPORT.md](MEETINGS_CALENDAR_REPORT.md). The 2026-12-24 `feat/team-management-refinement` slice unifies Members, Groups, and Invitations under `/team/*`, adds derived member/group detail views, a shared bulk invite workflow, legacy redirects, and tests; see [TEAM_MANAGEMENT_REPORT.md](TEAM_MANAGEMENT_REPORT.md).
