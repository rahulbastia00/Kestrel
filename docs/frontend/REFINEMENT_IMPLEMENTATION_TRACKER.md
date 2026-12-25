# Refinement implementation tracker

Base: `dev`. Merge target: `dev` only. `main` is never updated from this work.

## Required skills applied on every slice

- pstack core/principles: `architect`, `benchmark-checklist`, `blast-radius`, `figure-it-out`, `how`, `interrogate`, `recall`, `show-me-your-work`, `why`, `principle-attack-the-premise`, `principle-boundary-discipline`, `principle-build-the-lever`, `principle-encode-lessons-in-structure`, `principle-exhaust-the-design-space`, `principle-experience-first`, `principle-explain-the-number`, `principle-fix-root-causes`, `principle-foundational-thinking`, `principle-guard-the-context-window`, `principle-laziness-protocol`, `principle-make-operations-idempotent`, `principle-migrate-callers-then-delete-legacy-apis`, `principle-minimize-reader-load`, `principle-model-the-domain`, `principle-never-block-on-the-human`, `principle-outcome-oriented-execution`, `principle-prove-it-works`, `principle-redesign-from-first-principles`, `principle-separate-before-serializing-shared-state`, `principle-sequence-verifiable-units`, `principle-subtract-before-you-add`, `principle-test-behavior-not-implementation`, `principle-type-system-discipline`.
- Verification/workflow: `tdd`, `create-verification-skill`, `maintain-verification-skill`, `create-formal-verification-skill`, `maintain-formal-verification-skill`, `technical-writing`, `no-comments`, `no-prose`, `swarm`.
- Frontend craft: `impeccable`, `emil-design-eng`, `design-taste-frontend`, `unslop`, `sharpen`, `make-bot-ui`.

## Reference callout mapping

- Calendar (`refrence/image copy.png`): 3 meeting count/status legend, 4 filter toolbar, 5 Schedule meeting button, 6 spacing between title and view switcher, 7 spacing between Today and title, 8 top-right workspace pill.
- Meetings (`refrence/image copy 2.png`): 7 Instant meeting + Schedule meeting actions, 8 top-right workspace pill and filter toolbar, 9 list-header space left of total count.
- Account (`refrence/image.png`): 1 sidebar organization/workspace switcher (removed), 2 profile menu consolidation, 8 top-right workspace pill.

## Slices

1. `fix/sidebar-hover-shell` — hover-expand only while unpinned, unhover always collapses, remove Box 1 workspace switcher, add Workspace Settings destination, fix pinned sidebar overlap over header/breadcrumb, align toolbar controls with Boxes 3–9.
2. `feat/auth-profile-otp-email` — password visibility toggles, consolidated profile/settings navigation, Django OTP email-change request/verify with session invalidation, Next.js proxy wiring.
3. `feat/composio-oauth-mcp` — Composio GitHub/Jira OAuth connection triggers in onboarding and Workspace Settings, server-scoped user IDs, remove static GitHub/Jira credentials and legacy probes, keep `COMPOSIO_API_KEY` server-only.
4. `feat/invites-multigroup-actions` — mandatory multi-group invite assignment and `group_ids`, resend/revoke/copy-link actions, Resend outbox preservation, bounce/failure telemetry.
5. `feat/livekit-embedded-media` — poll meeting detail while provisioning, embedded LiveKit media client for member/guest views, external join option, lifecycle checks.

## Evidence log

### Slice 2 — `feat/auth-profile-otp-email`

- **Skills applied:** all pstack principles listed above (purpose-scoped OTP domain model, server-owned token version invalidation, additive migration, behavior tests, shared settings navigation, subtract disabled copy before adding flow); `tdd` (server change-email behavior and client form/password toggle tests), `create-verification-skill` / `maintain-verification-skill` (Django tests, lint, typecheck, Vitest, build, browser checks), `technical-writing`, `no-comments`, `no-prose`; `impeccable`, `emil-design-eng`, `design-taste-frontend`, `unslop`, `sharpen`, `make-bot-ui` (password toggle affordance, settings tab nav, change-email form states).
- **Backend:** added `EmailOTP.purpose` (`SIGNUP`/`CHANGE_EMAIL`), `pending_email`, and `User.token_version` with migration `accounts/0004`; added authenticated `POST /api/auth/change-email/request` and `/verify`; signup OTP flows filter by `SIGNUP`; verification updates email/verified timestamp, increments token version (invalidating all existing signed tokens), consumes challenges, audits, and keeps the same user and memberships.
- **Frontend:** added shared `PasswordInput` visibility toggle on `/login` and `/signup`; enabled profile menu Change email link; added `/settings/account/email` two-step OTP form and `/api/auth/[action]` proxy actions forwarding the HttpOnly session token to Django and clearing session cookies after verification; added shared `ProfileSettingsNav` tabs across `/profile`, `/profile/edit`, `/settings/account`, `/settings/account/email`.
- **Checks:** Django `check`, `makemigrations --check`, and 65 tests passed (including 4 new change-email tests); client lint, typecheck, 57 Vitest tests, production build passed. Chrome DevTools live: login/signup password toggle changes input type and aria state; profile menu shows Change email link; account/profile/edit pages share four tabs with correct active state; change-email request returned 202 and queued SENT delivery; verification returned 200, success state rendered, existing session redirected to `/login`, and login with new email reached `/workspace`; no 4xx/5xx or page errors during flow.

### Slice 1 — `fix/sidebar-hover-shell`

- **Skills applied:** all pstack principles listed above (root-cause hover/focus state, boundary between pinned push layout and overlay hover, subtract sidebar switcher before adding Workspace Settings destination, type-level icon/nav typing); `tdd` (expanded shell test before implementation), `create-verification-skill` / `maintain-verification-skill` (lint, typecheck, Vitest, build, browser DOM/network checks), `technical-writing`, `no-comments`, `no-prose`; `impeccable`, `emil-design-eng`, `design-taste-frontend`, `unslop`, `sharpen`, `make-bot-ui` (hover/pin motion, layout bounds, toolbar grouping).
- **Root cause fixed:** removed `:focus-within` expansion selectors and explicit hover state; navigation clicks blur and clear hover so the rail always collapses when pointer leaves. Pinned state now drives `.app-frame.is-pinned` grid column to `268px`, pushing header/breadcrumb/content instead of overlaying them.
- **UI changes:** removed Box 1 sidebar organization/workspace switcher; added `/settings/workspace` with workspace switcher and GitHub/Jira Composio integration destination; added Workspace Settings nav item; grouped calendar legend/count with Schedule action (Boxes 3/4/5) and aligned header/breadcrumb labels for settings routes.
- **Checks:** `npm run lint`, `npm run typecheck`, `npm test` (5 files, 55 tests), `npm run build` passed. Chrome DevTools live: collapsed rail 76px; hover expands; click/navigation collapses and focus leaves sidebar; pinned width 268px with header/main left at 268px (no overlap); no workspace switcher; Workspace settings link and page render; calendar/meetings controls present; no 4xx/5xx network requests or page console errors (only pre-existing favicon 404).
