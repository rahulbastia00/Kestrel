# Kestrel documentation

This directory is the canonical home for project documentation across the frontend, backend, database, API, product features, and design.

See [Product](PRODUCT.md) for confirmed product facts and the current RBAC boundaries.

- [Architecture](architecture/): system and application layer responsibilities.
- [API](api/): verified endpoint contracts and implementation references.
- [Database](database/): schema and relationship notes for backend models.
- [Features](features/): one cross-layer guide for each product feature.
- [Design](design/): authoritative frontend design reference.
- [Frontend](frontend/): audit, implementation sequence, setup, verification, and review records. Start with [setup](frontend/FRONTEND_SETUP.md), [audit](frontend/FRONTEND_AUDIT.md), and [implementation plan](frontend/FRONTEND_IMPLEMENTATION_PLAN.md). Verification reports live in [API integration](frontend/API_INTEGRATION_TEST_REPORT.md) and [browser testing](frontend/BROWSER_TEST_REPORT.md); the [human review guide](frontend/FRONTEND_HUMAN_REVIEW_GUIDE.md) records the file inventory and Git history.
- [Decisions](decisions/): architecture decision records.

## Canonical design reference

Use [design/DESIGN.md](design/DESIGN.md) as the sole authoritative visual reference. The conflicting Linear-inspired `client/docs/DESIGN.md` was removed in commit `9852dad` from the pre-existing `feat/frontend-foundation` worktree after the project owner selected the Loom-inspired light guide. That worktree and its unrelated audit and plan files remain preserved.

## Feature guides

- [OTP onboarding](features/authentication/otp-onboarding.md)
- [Groups and invitations](features/rbac/groups-invites.md)
- [LiveKit meetings](features/meetings/livekit-meetings.md)
- [Jira, GitHub, and Composio](features/integrations/jira-github-composio.md)

The database directory contains the four schema guides corresponding to those features. API contracts are summarized in [api/api-contracts.md](api/api-contracts.md) and the [endpoint reference](api/endpoint-reference.md).
