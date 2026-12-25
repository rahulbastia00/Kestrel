# Backend capability gap report

Date: 2026-12-25. Status: **approved refinement deltas are being implemented incrementally; see [REFINEMENT_IMPLEMENTATION_TRACKER.md](REFINEMENT_IMPLEMENTATION_TRACKER.md). Remaining gaps below still require approval.**

This report is the required ten-part review of backend capabilities requested by the frontend refinement brief that are not present in the current backend contracts. No backend model, migration, route, serializer, permission, or authentication-provider change has been made for these items. Frontend work that can use existing backend contracts proceeds independently on separate feature branches.

The report is based on the checked backend source at `dev` (`83591ac`) and the contract documents in `docs/api/`, `docs/features/`, and `docs/architecture/backend-architecture.md`.

## 1. Requested capability and current product behavior

| Capability | Requested frontend outcome | Current backend behavior | Gap |
| --- | --- | --- | --- |
| Organization display name | Edit workspace/organization name | `Organization` has `name`, but no organization settings update route | Missing endpoint, serializer, permission check, audit action |
| Group rename/delete/archive | Complete group management | `GET/POST /api/organizations/groups` only; `Group.status` supports `ACTIVE`/`ARCHIVED` | Missing detail/update/archive/delete routes |
| Group member add/remove | Assign/remove members from groups | Membership stores `groups` M2M; only `PATCH .../memberships/{id}/role` exists | Missing group membership mutation routes |
| Member removal/suspension | Suspend/remove organization members and inspect member details | Membership list and role update only; no membership detail, status update, or delete route | Missing membership detail and lifecycle endpoints |
| Invitation resend/revoke and multi-group assignment | Resend or revoke pending invites and assign several groups | Implemented in `feat/invites-multigroup-actions`: invitations require non-empty `group_ids` (legacy `group_id` accepted), M2M groups join table, `POST /organizations/invites/{id}/resend`, `POST /organizations/invites/{id}/revoke`, delivery error telemetry. Copy link is intentionally omitted because raw tokens are never returned. | Implemented; real external inbox delivery/bounce telemetry remains operational verification |
| Global login email change with OTP | Signed-in user changes login email after OTP verification | Implemented in `feat/auth-profile-otp-email`: purpose-scoped `EmailOTP` (`SIGNUP`/`CHANGE_EMAIL`) with pending email, `POST /api/auth/change-email/request` and `/verify`, `User.token_version` invalidation, audit events, and Next.js proxy wiring | Implemented; remaining security review is limited to production rate-limit/telemetry operations |
| Composio GitHub/Jira OAuth integrations | Connect GitHub and Jira through OAuth from onboarding/settings, show status, disconnect | Implemented in `feat/composio-oauth-mcp`: `POST /api/organizations/integrations/connect`, synced `GET /api/organizations/integrations`, revoking `DELETE`, server-derived Composio `user_id`, server-only `COMPOSIO_API_KEY`; legacy credential inputs/probes removed | Implemented; third-party OAuth consent completion and Composio tool execution remain external/deferred |
| Meeting update/reschedule/delete | Edit or drag meetings in calendar | Meeting create/detail/list/cancel and room token only; no PATCH/DELETE route. Meeting creation now opens a dedicated detail tab and auto-mints a fresh member token once the room is ready. | Missing mutation endpoints and lifecycle-job/audit handling; calendar drag/drop remains disabled |
| Post-creation participant management | Add/remove meeting participants or guests after creation | Participant snapshots and guest capabilities are created once at meeting creation | Missing snapshot amendment routes and invariants |
| Meeting guest capability listing | Show/resend/revoke guest links after creation | `guest_capabilities` returned only in create response; raw tokens are hashed at rest | Missing safe listing/rotation/revocation contract |
| Embedded LiveKit meeting media | Join member/guest meetings with camera, microphone, screen share, participants, and an external new-tab option | Implemented in `feat/livekit-embedded-media`: `livekit-client@2.26.3` embedded room for member and guest views, 2s provisioning polling, display-name JWT claim, fresh-token reconnect, explicit external URL | Implemented; external hosted room remains available as fallback, and hardware media depends on browser permissions/devices |
| Notifications | Notification center / unread state | No notification model or endpoint | Missing persistence and delivery model |
| Meeting analytics API | Server-side analytics and custom date filters | Meeting list supports only pagination (25/page, ordered by `-starts_at`) | No analytics endpoint; frontend may aggregate real paginated meeting data as a read-only substitute, without claiming server-side analytics |
| Workspace-wide server search | Search all records efficiently | No search/filter query parameters on list endpoints | Frontend may fetch paginated pages and filter client-side for bounded lists; server-side search is missing |

## 2. Business impact and user-visible consequences

Without approval, the frontend must either omit or clearly disable unsupported actions. The following requested outcomes therefore remain incomplete:

- Organization rename cannot persist; `company_name` on the onboarding profile must not be presented as the organization display name.
- Group rename/archive/delete and member assignment cannot be performed; the UI can only create, list, search, and inspect group membership counts/read-only assignments derived from membership `group_ids`.
- Members cannot be suspended or removed; member details can only show existing list fields and role updates.
- Invitations require at least one group, support multiple assigned groups, and expose Resend and Revoke row actions with delivery status/failure-code telemetry. Copy link remains intentionally absent because raw invite tokens are never returned by list/detail APIs; the UI resends a fresh emailed link instead.
- Global login email change is implemented via verified OTP, session invalidation, and shared profile/account settings navigation.
- GitHub and Jira connections are implemented through Composio-managed OAuth in onboarding and Workspace Settings; static provider token env dependencies and probes are removed. Completing provider consent still requires the user's external GitHub/Jira login.
- Meetings cannot be rescheduled, edited, or deleted; calendar drag/drop must remain disabled. Meeting creation opens a dedicated detail tab using a fresh room-token request on load; instant meetings auto-join when ready, and scheduled meetings wait for the provisioning window. Meeting details support cancel, server-validated room-token minting, provisioning polling, and an embedded LiveKit media room for eligible members and guests. The detail back action is hidden while connected and its breadcrumb is non-interactive; a 60-second empty-room timeout is configured, while host-absence warning/billing policy remains unimplemented.
- Guest links cannot be recovered after creation; they can only be shown once in the create response if the frontend surfaces them safely.
- Notification UI and server analytics cannot be implemented.

## 3. Proposed backend contracts (minimum viable, no unrelated scope)

All routes remain tenant-scoped, require the existing signed bearer authentication and active membership, and preserve current audit conventions.

1. `PATCH /api/organizations/current` with `{ "name": string }`, super-admin only; returns organization summary; records `organization.updated`.
2. `PATCH /api/organizations/groups/{group_id}` with `{ "name"?, "status"? }`, `DELETE /api/organizations/groups/{group_id}` (or archive via status), super-admin only; returns updated group or 204; audit actions; define archival/delete behavior for active invitations explicitly.
3. `PUT/DELETE /api/organizations/groups/{group_id}/members/{membership_id}` (or batch membership IDs), super-admin only; validates tenant membership; audit actions.
4. `GET /api/organizations/memberships/{membership_id}` returning membership and safe profile fields; `PATCH .../{id}/status` with `ACTIVE|SUSPENDED`; removal only if referential/audit constraints define soft-delete semantics; last-super-admin protection retained.
5. Invitation resend/revoke and multi-group assignment (implemented): `POST /api/organizations/invites/{invite_id}/resend` rotates token/hash, resets expiry, increments `resend_count`, and requeues delivery; `POST /api/organizations/invites/{invite_id}/revoke` idempotently marks `REVOKED`, cancels pending outbox rows, and blocks acceptance; `group_ids` is mandatory on create with legacy `group_id` compatibility.
6. Email change (implemented): `POST /api/auth/change-email/request` with `new_email` issues a purpose-scoped OTP with request limits, then authenticated `POST /api/auth/change-email/verify` with `code` updates email/verified timestamp, increments `User.token_version` to invalidate signed tokens, clears browser session cookies in the Next.js proxy, and preserves the same `User` primary key, memberships, roles, groups, ownership, snapshots, and audit references.
7. `PATCH/DELETE /api/organizations/meetings/{meeting_id}` validating lifecycle state, time window, effective role (creator or super admin), and queuing/canceling `RoomLifecycleJob` updates atomically; audit actions.
8. Participant amendment endpoints or explicit non-support; if added, keep snapshot email uniqueness, guest capability hashing, and meeting status/join-window checks consistent.
9. Guest capability management endpoint returning only capability metadata and status (never raw tokens) with separate rotate/revoke actions; raw token returned only at creation or rotation.
10. Notification model and list/read endpoints, or explicitly defer notifications outside this phase.
11. Optional meeting analytics endpoint aggregating real meeting rows; not required if the frontend clearly labels client-side aggregation over all accessible pages.

## 4. Data model and migration impact

- Organization rename: no migration.
- Group rename/archive: no migration for rename/status. Invitation multi-group support is implemented in `organizations.0003` (join table, legacy assignment copy, `group_id` drop, `resend_count`). Deletion needs an explicit policy for invitations and historical records.
- Group members: existing `Membership.groups` M2M is sufficient; no schema change.
- Membership detail/suspend: existing `status` supports `ACTIVE`/`SUSPENDED`; no migration unless removal requires a new soft-delete field.
- Invite resend/revoke: implemented migration `organizations/0003_invitation_multi_groups_and_resend_count.py` adds the groups M2M, `resend_count`, backfills legacy `group_id`, and drops the singular column.
- Email change: implemented migration `accounts/0004_emailotp_pending_email_emailotp_purpose_and_more.py` adding `EmailOTP.purpose`, `EmailOTP.pending_email`, and `User.token_version`; preserves `User` PK and existing FKs.
- Meeting update/delete: existing fields and lifecycle jobs may suffice; rescheduling requires rescheduling/updating pending room jobs; no migration if status/time fields and jobs are reused.
- Notifications/analytics: new models/indexes only if those capabilities are approved; not prerequisites for the current frontend slices.

## 5. Authorization, tenancy, and audit rules

- Every route must enforce active organization membership and organization scoping using existing querysets and permissions; cross-tenant IDs return 404/403 consistently.
- Super-admin-only actions: organization rename, group mutations, membership status changes, invite resend/revoke.
- Creator or super admin: meeting update/cancel/delete, consistent with existing cancellation.
- Email change applies to the authenticated account only; OTP must bind user ID, current email context, new email, purpose, expiry, attempt limits, and resend limits. Do not reveal whether another account owns an email beyond normal validation.
- Audit events must record actor, organization where applicable, target, safe metadata, and correlation ID. Never log raw invitation, OTP, guest, or room tokens.

## 6. Security and privacy considerations

- Raw invitation tokens, OTP codes, guest tokens, and room tokens must never be returned in list/detail APIs or logs.
- Invitation revoke and email change must invalidate outstanding acceptance/verification artifacts atomically.
- Email change must not recreate the user or cascade-delete memberships/meetings/audit records; foreign keys to `User` and historical snapshots remain intact.
- OTP endpoints require rate limits, cooldowns, constant-shape responses, and audit records; existing signup OTP logic must be separated by purpose.
- Rescheduling must not leave orphaned LiveKit rooms; pending create/delete jobs must be reconciled with the meeting's new time and status.
- Group deletion must not silently delete historical invariants or unrelated records; define whether it archives or blocks when referenced.

## 7. Backward compatibility and existing behavior

- Existing endpoints and response fields remain unchanged. New fields should be additive and optional in parsers until all clients migrate.
- Existing single-group invitation creation (`group_id`) remains accepted and is merged into `group_ids`; all list responses expose `group_ids` with a legacy `group_id` alias, while raw tokens remain absent.
- Existing login/session cookies and bearer token lifecycle stay unchanged except for explicit email-change session invalidation.
- Existing meeting create/cancel/room-token semantics remain intact; rescheduling must preserve join-window and provisioning checks.
- Frontend allows unsupported controls to be added later behind capability checks/feature flags without pretending a mutation succeeded.

## 8. Alternatives considered

- **Frontend-only local state:** rejected because persistence, multi-user correctness, authorization, audit, and historical integrity require backend enforcement.
- **Reusing signup OTP for email change:** rejected; different purpose, account state, and abuse/rate-limit semantics.
- **Cascade-deleting a user or recreating a user for email change:** rejected; violates ownership, memberships, audit, and historical snapshots.
- **Deleting groups/invitations with hard cascades:** rejected until referential/history policy is explicit; archive or block may be safer.
- **Drag/drop rescheduling with optimistic browser state:** rejected because backend does not validate or persist it.
- **Fake analytics/notification data:** rejected; dashboard and calendar aggregate only real meetings returned by the backend.

## 9. Test and verification plan if approved

- Backend unit/API tests per contract: role/tenant authorization, validation, idempotency, audit entries, token non-leakage, invite acceptance invalidation, last-super-admin protection, status transitions, lifecycle job scheduling, and migration checks.
- Email-change tests: OTP expiry/cooldown/attempts, duplicate email rejection, session invalidation, and preservation of user PK, memberships, groups, roles, meeting ownership, participant snapshots, and audit history.
- Meeting reschedule tests: validation of time windows/status, LiveKit job reconciliation, cancel/delete conflicts, and calendar refresh behavior.
- Frontend component/API tests for each new capability and browser verification using isolated synthetic accounts; no external email/LiveKit/provider claims without configured services.
- Migration check on isolated SQLite; note PostgreSQL locking remains separately verified only when available.

## 10. Recommendation and approval request

Approve only the backend capabilities needed for the next slice, rather than all gaps at once. Recommended order:

1. Approve organization rename, group update/archive/member assignment, membership detail/suspend, and invite resend/revoke as a contained organization-management contract.
2. Decide separately on multi-group invitations and deletion semantics.
3. Treat global email change + OTP as a security-sensitive standalone slice with explicit session invalidation and preservation tests.
4. Approve meeting update/reschedule/delete and participant/guest management together with lifecycle-job behavior.
5. Defer notifications and server analytics unless a concrete product need is prioritized.

**Approval status:** the five refinement deltas in the brief are approved and tracked in [REFINEMENT_IMPLEMENTATION_TRACKER.md](REFINEMENT_IMPLEMENTATION_TRACKER.md). The sidebar shell fix, email change, Composio OAuth integrations, multi-group invites/actions, and embedded LiveKit media are implemented and merged into `dev` only for manual verification before `main`. Unrelated gaps above remain not approved.
