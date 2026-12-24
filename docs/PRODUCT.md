# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js 16 with TypeScript in `client/`, as required for this frontend phase. No package manager was present in the repository; npm is selected because it is installed in the development environment.

## Users

Organization administrators and team members have equal product importance. Start with authentication, then organization setup and management. The first verified user in a new organization is a super-admin. An organization can have multiple super-admins. Members use organization features according to their membership and group assignments.

## Product purpose

Kestrel is a B2B multi-tenant SaaS platform. It gives organizations separate users, workspaces, meetings, integrations, and organizational data. The frontend must make organization boundaries clear and rely on backend authorization for access decisions.

## Capabilities and constraints

The backend supports email/password signup, email OTP verification with cooldown-limited resends, password login, authenticated organization discovery through `/api/auth/me`, organization profile onboarding, groups, memberships, invitations, meetings, and Jira/GitHub/Composio integration configuration. Organization membership roles currently are `SUPER_ADMIN` and `MEMBER`. Multiple active super-admin memberships per organization are allowed. The backend prevents demotion of the final active super-admin.

The frontend workspace now includes organization/RBAC management backed by those existing contracts: member and role views, group creation/listing, invitation batches with per-address outcomes and status, and invitation-link acceptance. Role changes, group creation, and invitations are available to active super admins; members see read-only organization records. Actions without a backend route, such as group deletion, invite revocation, membership removal, or organization settings changes, are not exposed.

Django `is_superuser` is a separate platform-level account property. The current API exposes no platform administration routes. Login returns a token and expiry but no organization or role list; the frontend uses authenticated `GET /api/auth/me` for active membership discovery and never invents roles, permissions, endpoints, or platform administration UI. Backend source and serializers remain authoritative.

The signed bearer token lasts 30 minutes. The backend has no refresh or revoke endpoint. The browser client must handle expiry and local logout without claiming token revocation. No frontend API URL, deployment topology, CORS configuration, or production host is established yet.

## Brand commitments

Use the Loom-inspired light guide at `docs/design/DESIGN.md` as the authoritative frontend visual system. The user explicitly rejected the conflicting Linear-inspired dark guide. Do not introduce a second design system or Linear visual language.

## Evidence on hand

Backend routes, serializers, models, permissions, and tests exist under `server/`. Canonical feature and schema guides live under `docs/features/` and `docs/database/`. No frontend implementation or deployment evidence existed on `dev` at the start of this phase.

## Product principles

- Keep each organization's data and access isolated.
- Support delegated organization administration through the backend's existing roles.
- Treat the backend as the authority for identity, tenant membership, and authorization.
- Explain failures and recovery steps clearly in authentication flows.
- Build the authentication experience before authenticated workspace pages.

## Accessibility and inclusion

Use semantic forms, visible keyboard focus, accessible labels and error association, and touch targets consistent with the design reference. Follow reduced-motion preferences for any authored motion.
