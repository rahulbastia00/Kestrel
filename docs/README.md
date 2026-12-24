# Kestrel documentation

This directory is the canonical home for project documentation across the frontend, backend, database, API, product features, and design.

See [Product](PRODUCT.md) for confirmed product facts and the current RBAC boundaries.

- [Architecture](architecture/): system and application layer responsibilities.
- [API](api/): verified endpoint contracts and implementation references.
- [Database](database/): schema and relationship notes for backend models.
- [Features](features/): one cross-layer guide for each product feature.
- [Design](design/): authoritative frontend design reference.
- [Project development history and reading roadmap](PROJECT_DEVELOPMENT_HISTORY_AND_READING_ROADMAP.md): chronological Git history, current architecture diagrams, code-reading sequence, feature-to-code map, technical roadmap, known issues, and human verification checklist.
- [Frontend](frontend/): audit, implementation sequence, setup, verification, and review records. Start with [setup](frontend/FRONTEND_SETUP.md), [audit](frontend/FRONTEND_AUDIT.md), and [implementation plan](frontend/FRONTEND_IMPLEMENTATION_PLAN.md). Verification reports live in [API integration](frontend/API_INTEGRATION_TEST_REPORT.md) and [browser testing](frontend/BROWSER_TEST_REPORT.md); the [human review guide](frontend/FRONTEND_HUMAN_REVIEW_GUIDE.md) records the file inventory and Git history. The reports and review guide include dated 2026-12-21 snapshots and 2026-12-24 addenda; slice reports are [workspace authentication foundation](frontend/WORKSPACE_AUTH_FOUNDATION_REPORT.md), [organization/RBAC management](frontend/ORGANIZATION_RBAC_REPORT.md), [meetings/calendar/guest access](frontend/MEETINGS_CALENDAR_REPORT.md), and [team management refinement](frontend/TEAM_MANAGEMENT_REPORT.md).
- [Decisions](decisions/): architecture decision records.

## Canonical design reference

Use [design/DESIGN.md](design/DESIGN.md) as the sole authoritative visual reference. The conflicting Linear-inspired `client/docs/DESIGN.md` was removed in commit `9852dad` from the pre-existing `feat/frontend-foundation` worktree after the project owner selected the Loom-inspired light guide. That worktree and its unrelated audit and plan files remain preserved.

## Feature guides

- [OTP onboarding](features/authentication/otp-onboarding.md)
- [Groups and invitations](features/rbac/groups-invites.md)
- [LiveKit meetings](features/meetings/livekit-meetings.md)
- [Jira, GitHub, and Composio](features/integrations/jira-github-composio.md)

The database directory contains the four schema guides corresponding to those features. API contracts are summarized in [api/api-contracts.md](api/api-contracts.md) and the [endpoint reference](api/endpoint-reference.md).
