# Kestrel documentation

This directory is the canonical home for project documentation across the frontend, backend, database, API, product features, and design.

See [Product](PRODUCT.md) for confirmed product facts and the current RBAC boundaries.

- [Architecture](architecture/): system and application layer responsibilities.
- [API](api/): verified endpoint contracts and implementation references.
- [Database](database/): schema and relationship notes for backend models.
- [Features](features/): one cross-layer guide for each product feature.
- [Design](design/): authoritative frontend design reference.
- [Frontend](frontend/): audit, implementation sequence, setup, verification, and review records. Start with [setup](frontend/FRONTEND_SETUP.md), [audit](frontend/FRONTEND_AUDIT.md), and [implementation plan](frontend/FRONTEND_IMPLEMENTATION_PLAN.md). Verification reports live in [API integration](frontend/API_INTEGRATION_TEST_REPORT.md) and [browser testing](frontend/BROWSER_TEST_REPORT.md).
- [Decisions](decisions/): architecture decision records.

## Canonical design reference

Use [design/DESIGN.md](design/DESIGN.md) as the authoritative visual reference for the current `dev` branch. A separate Linear-inspired `client/docs/DESIGN.md` exists on the already checked out `feat/frontend-foundation` worktree. It conflicts with the Loom-inspired root document. Neither has been overwritten or deleted. Before frontend implementation, the project owner should resolve whether the branch document was intentional; keep one reference after that decision.

## Feature guides

- [OTP onboarding](features/authentication/otp-onboarding.md)
- [Groups and invitations](features/rbac/groups-invites.md)
- [LiveKit meetings](features/meetings/livekit-meetings.md)
- [Jira, GitHub, and Composio](features/integrations/jira-github-composio.md)

The database directory contains the four schema guides corresponding to those features. API contracts are summarized in [api/api-contracts.md](api/api-contracts.md) and the [endpoint reference](api/endpoint-reference.md).
