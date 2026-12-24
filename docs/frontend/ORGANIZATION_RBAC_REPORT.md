# Organization and RBAC management report

Date: 2026-12-24. This report covers the second dependency-ordered frontend slice: organization members and roles, groups, invitations, invitation acceptance, and the associated navigation and API integration.

## Git information

- Base branch and commit: local `dev` at `3951713` (workspace authentication foundation merged).
- Feature branch: `feat/organization-rbac`.
- Target merge branch: local `dev` only, after verification. `main` was not modified, and nothing was pushed.
- Scope: organization/RBAC frontend routes, manager components, shared management states, safe login return support for invitations, validated pagination proxy support, invitation link generation fix, responsive/accessibility styles, tests, and documentation.
- After the local merge, inspect `git log --oneline dev -2` for the implementation commit and merge commit.

## Implementation summary

### Backend integration and contract alignment

- Updated `server/organizations/views.py` so invitation emails build links from `settings.APP_BASE_URL` using URL-encoded `invitation_id`, `organization_id`, and `token` query parameters. This replaces the hardcoded frontend hostname and supplies the exact context required by `POST /api/invites/accept` and invite-bound signup.
- Raw invitation tokens remain hashed in storage and encrypted in the email outbox; they are never returned in API responses.
- No new backend endpoints, fields, roles, permissions, or migrations were invented. The slice uses the existing routes:
  - `GET/POST /api/organizations/groups`
  - `GET /api/organizations/memberships`
  - `PATCH /api/organizations/memberships/{membership_id}/role`
  - `GET/POST /api/organizations/invites`
  - `POST /api/invites/accept`
- Added backend regression tests in `server/organizations/tests/test_invite_api.py` for the generated invitation link context and non-leakage of raw tokens, promotion/demotion audit behavior, member read access with denied RBAC mutations, and email-bound single-use acceptance.

### Frontend details

- Protected pages under `client/src/app/(app)/`:
  - `/members`: tenant membership list, role/status/group counts, role actions for active super admins, read-only state for members, self-role refresh, and last-super-admin denial display.
  - `/groups`: group list/create form, duplicate-name field errors, empty/loading/error states, and read-only state for members.
  - `/invites`: invitation batch form with normalized email parsing and validation, optional group assignment, per-address `QUEUED`/`ALREADY_INVITED` results, delivery/status listing, pagination, and read-only state for members.
  - All three redirect unauthenticated users to `/login` and incomplete profiles to `/onboarding`.
- Public `/invite`: validates UUIDs and token presence, renders safe sign-in/signup links for unauthenticated visitors with the invitation preserved, and shows an authenticated confirmation view. On acceptance it posts to `/api/invites/accept`, selects the joined organization through `/api/session/organization`, and routes to `/workspace` (which redirects incomplete profiles to `/onboarding`).
- `/login`: accepts only safe internal `next` paths, returns to the invitation after sign-in, and preserves the invitation when linking to signup. Unsafe absolute/protocol-relative/path-traversal/newline values are ignored.
- API/utility architecture: typed parsers in `client/src/lib/organization/api.ts` and `types.ts`; formatting in `format.ts`; server-backed page loading in `use-paged-resource.ts`; shared loading/empty/error/pagination components in `management-ui.tsx`.
- Same-origin proxy `client/src/app/api/kestrel/[...path]/route.ts` now forwards only a validated positive integer `page` query parameter to backend paginated lists while retaining the method/path allowlist and server-only bearer/tenant headers.
- Navigation shell now includes Dashboard, Members, Groups, Invitations, and Profile setup with active-route highlighting. The mobile off-canvas drawer remains hidden from focus/assistive technology while closed and is visible/focusable when opened.
- Visual implementation follows `docs/design/DESIGN.md` and the existing Loom-inspired light system: shared panels, pill status badges, inline success/error states, responsive single-column cards at narrower widths, 44px touch targets, semantic labels, `aria-invalid`/error associations, live regions, and reduced-motion support.
- Deliberately omitted controls without backend support: group rename/archive/delete, invite revoke/resend, membership suspend/remove, and organization settings updates.

## Automated testing

### Backend

Command:

```sh
cd server
DJANGO_DEBUG=true DATABASE_URL=sqlite:////tmp/opencode/kestrel-org-rbac.sqlite3 \
  .venv/bin/python manage.py test --verbosity 1
```

Result: **61 tests passed**. Also passed:

```sh
.venv/bin/python manage.py check
.venv/bin/python manage.py makemigrations --check --dry-run
```

The check reported no issues and no migration drift.

### Frontend

| Command | Result |
| --- | --- |
| `npm run lint` | Pass |
| `npm run typecheck` | Pass |
| `npm test` | Pass — 3 files, 27 tests |
| `npm run build` | Pass — Next.js 16.5.3 production build |

`client/tests/organization.test.tsx` covers group creation/reload, member role changes with session refresh, last-super-admin error handling, read-only member views, pagination requests, invitation normalization/batch results, field error validation, invitation acceptance success/error/switch-failure states, and safe `next` paths. Existing auth/workspace tests remain passing.

### Real browser verification

Environment: isolated Django on `127.0.0.1:8010` with `/tmp/opencode/kestrel-org-rbac-browser.sqlite3`, Next.js production build on `127.0.0.1:3010` with `KESTREL_API_URL=http://127.0.0.1:8010`, and Chrome DevTools MCP with isolated browser contexts for super-admin and invitee flows. Synthetic `.example` accounts were used. Invitation links were read from the local encrypted email outbox; no external email, LiveKit, or provider services were used.

Verified workflows:

- Super admin created a group and received the backend duplicate-name error on a repeat submission.
- Super admin promoted/demoted a member. Attempting to demote the last active super admin displayed the backend denial message and changed no role.
- Super admin sent an invitation assigned to a group, saw per-address results (`1 invitation queued`, then `1 address was already invited` for a normalized duplicate), and saw the invitation listed with queued/pending state.
- Guest opened the generated invitation link, saw sign-in/signup choices preserving the invitation, signed in through `/login?next=...`, accepted, selected the joined organization, and reached onboarding for the incomplete profile.
- After completing onboarding, the new member reached the workspace, saw the invitation as accepted, and saw read-only Members/Groups/Invitations pages without mutation controls.
- Mobile verification at 390 × 844 showed `innerWidth === document.documentElement.scrollWidth === 390` on Members, Groups, and Invitations. The closed drawer was `visibility: hidden`, opened at 310px with a backdrop and `aria-expanded="true"`, and closed on navigation. No unexpected client exceptions were observed.

## Documentation updated

- `docs/frontend/ORGANIZATION_RBAC_REPORT.md` (this report)
- `docs/frontend/FRONTEND_IMPLEMENTATION_PLAN.md`
- `docs/frontend/FRONTEND_SETUP.md`
- `docs/frontend/API_INTEGRATION_TEST_REPORT.md` addendum
- `docs/frontend/BROWSER_TEST_REPORT.md` addendum
- `docs/frontend/FRONTEND_HUMAN_REVIEW_GUIDE.md` addendum
- `docs/architecture/frontend-architecture.md`
- `docs/architecture/backend-architecture.md`
- `docs/features/rbac/groups-invites.md`
- `docs/api/api-contracts.md`
- `docs/PRODUCT.md`
- `docs/PROJECT_DEVELOPMENT_HISTORY_AND_READING_ROADMAP.md`
- `docs/README.md`

## Known limitations and deferred work

- No live Resend delivery, worker queue processing, LiveKit meeting/calendar, integrations UI, notifications, meeting history, usage analytics, or platform super-admin analytics were added or claimed.
- No group update/archive/delete, invite revoke/resend, membership suspend/remove, or organization settings endpoints exist, so no UI controls were added for them.
- Browser verification used an isolated SQLite backend and local encrypted outbox; PostgreSQL lock behavior and external provider services remain outside this slice.
- Backend tokens still expire after 30 minutes with no refresh/revoke endpoint; local logout clears frontend cookies only.

## Human review guidance

1. Review the invitation link change in `server/organizations/views.py` and its test in `server/organizations/tests/test_invite_api.py` for URL encoding, `APP_BASE_URL` usage, and non-return of raw tokens.
2. Review the proxy allowlist and page validation in `client/src/app/api/kestrel/[...path]/route.ts`. Confirm only documented methods/paths and page numbers are forwarded, with credentials remaining server-side.
3. Inspect `client/src/components/app/{members,groups,invites}-manager.tsx`, `management-ui.tsx`, and `client/src/lib/organization/*` for pagination, safe parsing, error/empty/loading states, and server-error display.
4. Inspect `client/src/app/invite/page.tsx`, `client/src/components/auth/invite-accept-form.tsx`, `client/src/app/login/page.tsx`, and `client/src/lib/auth/next-path.ts` for safe return paths, invitation preservation into signup, and organization switching after acceptance.
5. Review `client/src/app/globals.css` management styles and mobile drawer visibility behavior against `docs/design/DESIGN.md`; verify keyboard focus, 390px layout, and reduced-motion behavior.
6. Re-run the backend and frontend commands above, then optionally reproduce the isolated browser flow with synthetic accounts. Do not use real invites or external provider credentials.
7. Confirm Git state: changes belong on `feat/organization-rbac`, merge only into local `dev` after review, leave `main` unchanged, and do not push automatically.
