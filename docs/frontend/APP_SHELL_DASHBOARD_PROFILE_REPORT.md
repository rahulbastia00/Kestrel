# Application shell, dashboard, and profile refinement report

Date: 2026-12-24. Feature branch: `feat/app-shell-profile` from local `dev` at `83591ac`. Merge target: local `dev` only.

## Implemented scope

- Collapsed icon-rail sidebar by default with smooth hover/focus expansion that overlays content without shifting the page, keyboard pin control, explicit mobile drawer toggle, stable active state, and reduced-motion compatibility.
- Separate reusable `AppHeader` with route-derived breadcrumbs including Team Management / Members / Member Details, Calendar, and Meetings / Meeting Details, plus current workspace context.
- Bottom profile menu with View profile, Edit profile, Account Settings, a clearly disabled Change email item (backend gap), and Log out.
- `/profile`, `/profile/edit`, and `/settings/account` routes using real onboarding profile APIs. Optional avatar URL validation, preview, remove, and initials fallback; safe http(s) image loading with error fallback; Full Name/Company form alignment.
- Dynamic setup checklist from user verification, profile name/company, and terms timestamp. Profile picture is explicitly optional and not required.
- Dashboard redesigned with Instant Meeting (real POST) and Schedule Meeting actions, real meeting totals, 7-day/30-day/custom activity chart aggregating all accessible meeting pages, compact monthly calendar with non-color-only status symbols and text legend, upcoming/recent meeting lists, and no Edit Profile primary action.
- Shared meetings types/parsers/API wrapper and server-side authenticated meeting aggregation helper.
- Backend capability gap report added at `docs/frontend/BACKEND_CAPABILITY_GAP_REPORT.md`; no backend changes were made.

## Skill execution evidence

| Requested skill | Installed? | Evidence / application |
| --- | --- | --- |
| poteto-mode | Yes | Read `SKILL.md` and feature playbook; sequenced independent frontend work while blocking unapproved backend gaps; used small verifiable units and explicit verification. |
| how / why / architect / blast-radius | Yes | Read installed skill instructions; traced shell, session, proxy, organization, meetings contracts before changing files; recorded gap report and separated feature branches. |
| tdd | Yes | Added component tests in `client/tests/app-shell-profile.test.tsx`; existing 27 tests preserved. |
| typescript-best-practices | Yes | Typed API parsers and discriminated unions in `client/src/lib/meetings/*`; no `any`; validated external payloads. |
| technical-writing / unslop / correct | Yes | Documents and UI copy kept direct and evidence-based; no fabricated metrics or backend claims. |
| interrogate / teach / create-verification-skill / maintain-verification-skill / show-me-your-work | Yes | Reviewed installed instructions; verification evidence recorded here; browser/API checks remain to be appended on final verification pass. |
| impeccable | Yes | Applied craft floor: typography/contrast, spacing, origin-aware menu animation, reduced motion, empty/error states, touch targets, responsive layout. |
| emil-design-eng | Yes | Used ease-out curves, transform-origin for menu, press feedback, restrained motion; avoided layout jump in sidebar. |
| design-taste-frontend (Taste substitute) | Yes | Applied restrained white/cobalt system from `docs/design/DESIGN.md`; no extra palette or card-soup. |
| taste | **Missing** | Not present under `.agents/skills/taste`; reported honestly and substituted with installed `design-taste-frontend`. |

## Verification log

- `npm run lint` — pass.
- `npm run typecheck` — pass.
- `npm test` — pass; 4 files, 35 tests.
- `npm run build` — pass (Next.js 16.5.3 production build; includes `/profile`, `/profile/edit`, `/settings/account`).
- Backend unchanged; prior backend 61-test suite remains applicable.
- Browser/API verification: pending final isolated verification pass; no delivery/meeting-token success claimed without configured services.

## Known limitations

- No organization rename, login email change, notifications, or server analytics endpoints exist; unsupported controls are absent or disabled and documented in the gap report.
- LiveKit room provisioning and token minting remain server/worker/provider dependent.
