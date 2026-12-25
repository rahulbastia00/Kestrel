# Organization groups, memberships, and invitations

## Concepts and architecture

An `Organization` is the tenant boundary. Users enter an organization through an active `Membership`, with either the `SUPER_ADMIN` or `MEMBER` role. More than one active super-admin is supported, and a super-admin can promote another member by changing that membership role. The backend prevents demotion of the final active super-admin. Membership group assignments reference organization-owned groups. Newly verified, uninvited accounts receive a pending organization, a super-admin membership, and default `backend` and `sales` groups. An invited account joins the invitation's organization as a member.

Organization roles are separate from Django's platform-level `is_superuser` field. The current API exposes organization-scoped actions only and has no platform administration API. Do not treat platform superusers as organization administrators or add platform UI without an implemented contract.

Every organization API requires a signed bearer token and an active membership. A caller can select a tenant with `X-Organization-ID`; without it the server selects the only active membership and rejects ambiguous accounts. Client supplied query parameters never grant tenant access. All tenant list and lookup queries use `for_organization(organization_id)`, and all list routes paginate at 25 rows.

Invitation tokens are random, stored only as Django password hashes, and expire after seven days. Every invitation requires at least one organization-owned group via `group_ids`; the legacy singular `group_id` is accepted and merged into the selection. Bulk invite requests create one invitation, attach all selected groups, and create one encrypted email-outbox job per normalized email. Resend runs in the separate outbox worker with a stable `invite:<invitation_id>:<email>` idempotency key (and a `:resend:<count>` suffix for rotated links), a bounded HTTP timeout, and exponential retry on transient failures. Response results report each email's queue status. An expired pending invite is transitioned to `EXPIRED` before replacement. `POST /api/organizations/invites/<id>/resend` rotates the token, resets expiry to seven days, increments `resend_count`, and requeues delivery; `POST /api/organizations/invites/<id>/revoke` is idempotent for non-accepted invites, marks them `REVOKED`, cancels pending outbox rows with `invitation_revoked`, and prevents acceptance.

New users submit `invitation_id`, `organization_id`, and `invite_token` with signup. The OTP challenge stores the invitation foreign key; OTP verification locks and accepts that same invitation in one transaction. Existing users accept through the authenticated endpoint, which checks the invitation email against the account. Invitation, organization, OTP, and membership mutations are locked with `select_for_update()` where competing acceptance could race. Role changes lock the organization and membership; the last active super admin cannot be demoted.

## API contracts

All endpoints return JSON. Authenticated organization endpoints take `X-Organization-ID` when a user has more than one membership.

| Method and route | Contract |
| --- | --- |
| `GET /api/organizations/groups` | Paginated groups for the selected tenant. |
| `POST /api/organizations/groups` | Super admin creates a group with `{"name":"design"}`. |
| `GET /api/organizations/memberships` | Paginated memberships, role/status, email, and group IDs for this tenant. |
| `PATCH /api/organizations/memberships/<id>/role` | Super admin changes role with `{"role":"MEMBER"}` or `{"role":"SUPER_ADMIN"}`. |
| `GET /api/organizations/invites` | Paginated invitations with `group_ids`, `delivery_status`, and `delivery_error_code` for this tenant. |
| `POST /api/organizations/invites` | Super admin sends one or many invites with required non-empty `{"emails":[...],"group_ids":[...]}`; legacy `group_id` is accepted. Results include one status per email. |
| `POST /api/organizations/invites/<id>/resend` | Super admin rotates the token, extends expiry, requeues email, and returns updated invitation metadata. |
| `POST /api/organizations/invites/<id>/revoke` | Super admin idempotently revokes a non-accepted invitation, cancels pending deliveries, and returns updated metadata. |
| `POST /api/invites/accept` | Existing verified user accepts with invitation ID, organization ID, and invite token. |

Signup for invite-bound onboarding takes the same three invitation fields alongside email and password. `POST /api/auth/verify-email` accepts the invitation ID so the user can verify the matching OTP challenge. The server returns the joined organization ID on success.

Invitation emails link to `settings.APP_BASE_URL` as `/invite?invitation_id=<invitation-uuid>&organization_id=<organization-uuid>&token=<raw-token>`, using URL-encoded query parameters. This carries the exact context required by `POST /api/invites/accept` and invite-bound signup without exposing the raw token in any API response. The frontend `/invite` route asks unauthenticated visitors to sign in or sign up with the invitation preserved, and authenticated users confirm acceptance before selecting the joined organization. Because raw tokens are never returned by list or action APIs, the invitations table offers Resend and Revoke only; there is no Copy link action.

## Edge cases and security

- Organization membership is checked before any group, invite, membership, or profile lookup. An ID from another organization does not reveal the record.
- Every invitation requires at least one group. Duplicate `group_ids` are collapsed, missing/empty selections are rejected, and every group is validated within the selected organization.
- Invitation resend and revoke are super-admin-only and tenant-scoped; cross-tenant IDs return 404. Accepted invitations cannot be resent or revoked; revoked invitations cannot be accepted.
- The database prevents duplicate memberships and duplicate pending invitations per organization/email. Expired invitations are transitioned before creating a replacement.
- Duplicate emails in a batch are normalized and collapsed. A preexisting pending invite returns `ALREADY_INVITED` without sending another message.
- Invite acceptance is one-time. An invalid, expired, mismatched, or already accepted invite returns a validation error.
- Role changes and invitation acceptance append `AuditLog` entries with the actor, organization, action, target, and request correlation ID. Group creation, invite creation, resend (`invitation.resent`), and revoke (`invitation.revoked`) are also audited.
- Invitation HTML, including its raw token, is encrypted in `EmailDelivery`; the invitation table contains only a password hash. API responses never contain the raw invite token.
- SQLite behavior tests cover API and lifecycle behavior. SQLite does not prove PostgreSQL row-lock behavior; production row-lock guarantees rely on the PostgreSQL backend.

## Verification

From `server/`, run:

```sh
DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py test --verbosity 1
DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py check
DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py makemigrations --check --dry-run
```

The test suite covers unauthenticated access, organization isolation, invite batch queueing, mandatory multi-group validation and legacy `group_id` compatibility, multi-group acceptance, resend token rotation/expiry/requeue, revoke idempotency/delivery cancellation/acceptance blocking, delivery failure telemetry, expired invite replacement, member authorization, hashed invite acceptance, invite-bound signup and OTP verification, last-super-admin protection, onboarding, OTP/outbox behavior, and correlation IDs. The configured PostgreSQL connection was separately checked with `SELECT 1` during preflight. Real inbox delivery to an approved external recipient was not exercised; local outbox status and failure metadata were verified.

## Database model summary

- `Organization`: tenant identity and onboarding state.
- `Group`: named group within one organization.
- `Membership`: user role/status within one organization, with a many-to-many group assignment.
- `Invitation`: normalized address, hashed token, many-to-many assigned groups, resend count, expiry, and acceptance/revocation state.
- `OnboardingProfile`: per-user profile and terms acceptance within an organization.
- `EmailOTP`: hashed OTP challenge optionally bound to an invitation.
- `EmailDelivery`: encrypted asynchronous message with a unique idempotency key and retry state.
- `AuditLog`: append-only record of tenant actions.

See the [Slice 2 schema specification](../../database/rbac-groups-invites-schema.md) for exact columns, constraints, indexes, and migration order.
