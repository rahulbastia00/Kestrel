# Meetings, calendar, and guest access report

Date: 2026-12-24. Feature branch: `feat/meetings-calendar` from local `dev` at `1ec2127`. Merge target: local `dev` only. Backend source was not modified.

## Slice 5 update — embedded LiveKit media (2026-12-25)

Follow-up branch `feat/livekit-embedded-media` supersedes the earlier no-media limitation: member and guest views embed `livekit-client@2.26.3`, poll provisioning until `READY`/`ACTIVE`, and expose an explicit external new-tab option. Live Chrome DevTools verification against the configured local LiveKit server confirmed provisioning transitions, embedded member/guest rooms, simultaneous participants, camera/mic/screen-share toggles, leave cleanup, responsive bounds, and clean console/network responses. See [REFINEMENT_IMPLEMENTATION_TRACKER.md](REFINEMENT_IMPLEMENTATION_TRACKER.md) for exact evidence; the sections below record the original Slice 3c isolated run.

## Git information

- Base branch and commit: local `dev` at `1ec2127` (`Merge branch 'feat/app-shell-profile' into dev`).
- Feature branch: `feat/meetings-calendar`.
- Target merge branch: local `dev` only, after final verification. `main` was not modified, and nothing was pushed.
- Scope: meeting list, scheduling, instant meetings, meeting detail/cancel/room access, FullCalendar calendar views, public guest access page, proxy support for the public guest token route, tests, and documentation.

## Backend contract verification

The implementation uses only existing backend routes and fields verified in `server/meetings/`:

- `GET /api/organizations/meetings` — paginated 25 per page, newest `starts_at` first.
- `POST /api/organizations/meetings` — instant or scheduled meeting creation with selected active membership IDs and optional guests; returns one-time `guest_capabilities` containing `capability_id`, `email`, and `guest_url`.
- `GET /api/organizations/meetings/{meeting_id}` — tenant-scoped meeting detail with participant snapshots.
- `POST /api/organizations/meetings/{meeting_id}/cancel` — creator or super-admin cancellation; queues room cleanup when applicable.
- `POST /api/organizations/meetings/{meeting_id}/room-token` — eligible member room access token.
- `POST /api/meetings/guest-room-token` — public capability flow validated with organization ID, capability ID, and fragment token.

No meeting update, delete, reschedule, participant amendment, or guest capability listing endpoint exists. The UI therefore omits edit/delete/reschedule controls, disables calendar drag/drop, and shows guest links only once in the create response. The raw guest token stays in the URL fragment; the guest page sends it only in the token request body and never renders it in reports or server logs.

## Implemented scope

### Meetings

- `/meetings` lists all accessible meetings loaded across every paginated backend page, with client-side search, time/type/status filters, safe loading/error/empty states, and 10-row pagination.
- `/meetings/new` schedules a meeting with agenda, start/end time, active participant selection, optional guest access, and one or more one-time guest rows. The current user is included automatically and their checkbox is disabled to match the copy.
- The dashboard and meetings toolbar reuse `InstantMeetingButton`, which posts a real instant meeting and routes to its detail page.
- `/meetings/[id]` shows status, time window, duration, agenda, guest policy, room name, participant snapshots, and guest snapshots exposed by the serializer. Cancel is shown only to the creator or a super admin and requires confirmation through the reusable `ConfirmDialog`.
- Join requests a member room token only when the meeting status is `READY` or `ACTIVE`; backend validation remains authoritative for participation, join window, cancellation, and LiveKit configuration. Slice 5 now mounts the embedded LiveKit room from the issued token with an external new-tab action; the original Slice 3c run below verified token issuance only.
- Meeting creation surfaces backend field errors, invalid guest input, duplicate guest emails, and safe general errors without inventing response data.

### Calendar

- `/calendar` uses FullCalendar v6.1.19 (`core`, `react`, `daygrid`, `timegrid`, `multimonth`) with React 19.
- Month, week, day, and year views include previous/next/today navigation, a real range label, status-coloured events with non-colour-only status symbols/legend, search/status/type filters, and loading/empty/error states.
- Clicking an event opens a details side panel with meeting facts and a link to the meeting detail route.
- Drag/drop and date selection are disabled because no backend update endpoint exists; the limitation is stated in the UI. Calendar data uses all paginated meeting pages, not fake events.

### Guest access

- Public `/meeting/guest` accepts `organization_id` and `capability_id` query parameters and reads the capability token from the URL fragment client-side.
- The page asks the backend for a short-lived guest room token and displays backend errors such as a room that is not ready. It does not require or forward a logged-in session, and the allowlisted proxy permits only the public guest-room-token `POST` without session/tenant forwarding.
- Guest links are surfaced once after scheduled meeting creation; raw tokens are not returned by meeting list/detail APIs and are not recorded in documentation.

### Accessibility, responsive, and design

- Shared `docs/design/DESIGN.md` white/cobalt visual language is preserved; meeting and calendar UI uses existing panels, pills, typography, spacing, and focus treatment.
- Added responsive rules for mobile toolbars, stacked meeting rows, form fieldsets, guest rows, detail layouts, calendar panels, and room access. Verified 390 × 844 mobile layout has no horizontal overflow on `/meetings`, `/meetings/new`, `/meetings/[id]`, `/calendar`, and `/workspace`.
- Confirmation dialog traps the destructive action behind an explicit cancel/confirm choice; status is communicated with label, symbol, and colour; controls maintain visible focus and 44px-class touch targets where practical; reduced-motion rules from the existing design system remain in force.

### Tests added

- `client/tests/meetings-calendar.test.tsx` covers meeting parsers and validation, calendar event/filter helpers, schedule form submission and guest-link output, meeting detail cancellation permission and confirmation, guest room-token request, and the reusable destructive confirm dialog.
- Existing auth, workspace, organization, and app-shell tests remain intact.

## Verification log

| Check | Result |
| --- | --- |
| `npm run lint` | Pass |
| `npm run typecheck` | Pass |
| `npm test` | Pass — 5 files, 43 tests |
| `npm run build` | Pass — Next.js 16.5.3 production build |
| Backend suite | Not rerun in this slice because no backend files changed; earlier 61-test suite remains the last backend result. |

### Isolated browser/API/DB verification

Environment: isolated Django on `127.0.0.1:8010` using `/tmp/opencode/kestrel-meetings-browser.sqlite3`, Next.js production on `127.0.0.1:3010` with `KESTREL_API_URL=http://127.0.0.1:8010`, synthetic accounts (`host@example.com`, `member@example.com`) and synthetic guest address in a separate application organization. Ports 8000 and 3000 and unrelated local Next processes were left untouched. No external email, LiveKit server, or provider services were used.

- **Authentication and navigation:** signed in as the synthetic super admin, reached `/workspace`, saw dashboard totals/activity/calendar/upcoming/recent populated from real API data, and navigated to `/meetings`, `/meetings/new`, `/meetings/[id]`, and `/calendar` with expected breadcrumbs.
- **Instant meeting:** dashboard Instant meeting action created a real `INSTANT`/`PROVISIONING` meeting with one participant snapshot in the database.
- **Scheduled meeting with guests:** `/meetings/new` accepted agenda, time window, participant selection, and one guest; redirect detail showed the scheduled meeting and one-time guest link. Isolated SQLite confirmed `SCHEDULED` meeting with `allow_guests=true`, three participant snapshots, and one guest capability. The meeting was later canceled through the detail confirmation flow, confirming `CANCELED` persistence.
- **Calendar:** `/calendar` rendered real meetings, FullCalendar navigation controls, status legend, filters, and event details for the seeded meeting; mobile width had no horizontal overflow.
- **Guest access:** the public guest page loaded without an authenticated session, correctly showed a backend denial while the meeting room was not ready, then returned a short-lived guest room token after the isolated test meeting was set to `READY` inside its join window. The URL query carried only organization/capability IDs; the token stayed in the fragment.
- **Database:** isolated SQLite held the instant meeting (`INSTANT`, `PROVISIONING`, 1 participant) and scheduled meeting (`SCHEDULED` then `CANCELED`, `allow_guests=true`, 3 participants, 1 guest capability). No live LiveKit media session or external email delivery was claimed in that isolated run; Slice 5 above later verified live embedded LiveKit media separately.
- **Console:** only expected local 404/negative resource entries appeared; no uncaught client exceptions occurred.

## 15-point final report

1. **Objective:** Delivered the meetings/calendar/guest frontend slice using only real backend contracts while preserving existing auth, workspace, organization, and RBAC behavior.
2. **Backend verdict:** Creation, paginated listing, detail, cancellation, member room-token, and public guest room-token routes were confirmed in source and exercised through the Next.js proxy; no missing endpoint was invented.
3. **Instant meetings:** Dashboard and meetings toolbar actions persist real `INSTANT` meetings and route to detail.
4. **Scheduled meetings:** Form posts validated time, agenda, active participant selection, optional guest access, and guest rows to the real creation endpoint; one-time guest links are displayed safely.
5. **Meeting list:** All backend pages are validated and aggregated; search, time/type/status filters, pagination, and loading/error/empty states work.
6. **Meeting detail:** Real fields and participant/guest snapshots are shown; cancellation is restricted in the UI to creator/super admin with a confirmation dialog and backend error display.
7. **Room access:** Member join requests are allowed only for `READY`/`ACTIVE` meetings; guest access is public only for the token route; backend remains authoritative for every eligibility rule.
8. **Calendar:** FullCalendar v6.1.19 provides month/week/day/year navigation, real events, filters, event detail panel, legends, and responsive layout; drag/drop is intentionally disabled and explained.
9. **Security:** Browser credentials remain server-side; public guest token handling uses URL fragment and a narrowly allowlisted proxy exception; raw guest tokens are not included in list/detail APIs or reports.
10. **Authorization and RBAC:** Existing organization/session plumbing is unchanged; meeting visibility and cancellation/token checks remain backend-enforced; no new permission inference replaces backend enforcement.
11. **Design consistency:** UI follows `docs/design/DESIGN.md` with existing tokens/components, clear status symbols plus labels/colours, accessible forms, focus treatment, and reduced-motion compatibility.
12. **Responsive verification:** 390 × 844 checks showed `innerWidth == documentElement.scrollWidth` on all meeting, calendar, and workspace routes after fixing mobile grid overflow.
13. **Automated tests:** Lint, TypeScript, 43 Vitest tests across 5 files, and production build pass; added tests cover parsers, form flows, guest links, cancellation authorization/confirmation, calendar helpers, and guest token requests.
14. **Live verification:** Isolated browser/API/SQLite checks confirmed real meeting creation, scheduled guest creation, calendar rendering, guest-link denial and success paths, cancellation persistence, and mobile layout; limitations are explicit (no live media client or external email in that isolated run; Slice 5 above later added embedded LiveKit verification).
15. **Git and documentation:** Changes remain on `feat/meetings-calendar` for a conventional commit and verified local merge into `dev`; this report, implementation plan, API/browser reports, architecture/feature docs, and history roadmap were updated. No push, `main` change, or destructively reset work occurred.

## Skill execution evidence

| Requested skill | Installed? | Evidence / application |
| --- | --- | --- |
| poteto-mode | Yes | Followed feature playbook: verified contracts first, worked in a small feature branch, kept backend gaps separate, and recorded real checks. |
| how / why | Yes | Read instructions and inspected backend meeting serializers/views/services and existing frontend patterns before editing. |
| show-me-your-work | Yes | Recorded exact commands, isolated environment, database states, and limitations in this report. |
| architect | Yes | Reused existing meeting API/parser/hook layers, shared `ConfirmDialog`, and narrowly extended the proxy rather than duplicating flows. |
| blast-radius | Yes | Kept backend untouched; reviewed proxy allowlist, shared CSS media queries, and public guest exception impact on all tenant routes. |
| tdd | Yes | Added focused tests for parser/form/detail/guest/calendar/dialog behavior alongside implementation and reran full suite. |
| typescript-best-practices | Yes | Added validated parsers and discriminated result types for meeting payloads; no `any`; handled external JSON defensively. |
| interrogate | Yes | Checked unsupported fields/endpoints, authorization edge cases, and whether token/cancel/join states were truly backend-supported. |
| technical-writing / unslop / correct | Yes | Report and UI copy state evidence and constraints directly; corrected inaccurate claims (for example explicit no LiveKit player). |
| teach | Yes | Documented architecture, contract boundaries, mobile fixes, and verification procedure for a human reviewer. |
| create-verification-skill / maintain-verification-skill | Yes | Read installed instructions and maintained the report/checklist evidence instead of claiming unrun checks. |
| impeccable | Yes | Applied craft details: active state clarity, dialog behavior, empty/error states, responsive collapse, focus and contrast. |
| emil-design-eng | Yes | Used restrained panel/menu motion, transform/opacity animation, confirmation interaction, and avoided disruptive layout jumps. |
| design-taste-frontend (Taste substitute) | Yes | Applied the installed design-taste guidance against the repository's authoritative `docs/design/DESIGN.md` visual direction. |
| taste | **Missing** | No `taste` skill directory exists under `.agents/skills/taste`; reported honestly and used installed `design-taste-frontend`. |

## Known limitations and unresolved backend gaps

- No meeting update, delete, or reschedule endpoint; no drag/drop, edit, or delete UI.
- No participant or guest mutation/list endpoints; participant snapshots and guest capabilities are creation-only in the UI.
- No notifications, server analytics, or dedicated search endpoints; meeting filtering/aggregation is client-side across real paginated records.
- Slice 3c did not embed a LiveKit media client; Slice 5 above superseded this with embedded `livekit-client` verified against local LiveKit. External email delivery remains outside this report.
- All organization-management gaps remain unchanged in `docs/frontend/BACKEND_CAPABILITY_GAP_REPORT.md`; backend approval is still pending.
