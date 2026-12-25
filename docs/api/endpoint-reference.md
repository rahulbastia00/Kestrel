# Endpoint reference

Paths below are relative to `/api`. Methods and authorization were verified in Django URL declarations and view classes. Request and response fields are documented in the linked feature guides and serializers.

| Method | Path | Access | Behavior |
| --- | --- | --- | --- |
| POST | `/auth/signup` | Public, throttled | Start signup, return 202 generic confirmation, queue verification email. Accepts optional `invitation_id`, `organization_id`, and `invite_token` for invite-bound signup. |
| POST | `/auth/verify-email` | Public, throttled | Verify six-digit OTP; returns bearer token, expiry, and a selected organization ID. Invite-bound fields are supported. |
| POST | `/auth/resend-otp` | Public, throttled | Rotate an active verification code after a 30-second cooldown, up to three resends per verification flow. Returns safe remaining-count metadata and never returns the code. |
| POST | `/auth/login` | Public, throttled | Password login; returns bearer token and expiry. |
| POST | `/auth/change-email/request` | Bearer | Start verified login-email change with a purpose-scoped OTP. |
| POST | `/auth/change-email/verify` | Bearer | Verify email-change OTP, update login email, increment token version to invalidate signed tokens, and audit the change. |
| GET | `/auth/me` | Bearer | Return the authenticated user and active memberships with organization, role, group IDs, and per-organization onboarding profile. |
| GET, PATCH | `/onboarding/profile` | Bearer and active organization membership | Read/update current user's organization profile. |
| GET, POST | `/organizations/groups` | Bearer and active organization membership; create is super-admin only | List paginated groups or create a group. |
| GET, POST | `/organizations/invites` | Bearer and active organization membership; create is super-admin only | List paginated invitations or submit a batch requiring non-empty `group_ids`; legacy singular `group_id` is accepted for compatibility. |
| POST | `/organizations/invites/{invitation_id}/resend` | Super-admin | Rotate the invitation token, extend expiry seven days, requeue email, and return updated invitation metadata; rejected for accepted/revoked invites. |
| POST | `/organizations/invites/{invitation_id}/revoke` | Super-admin | Idempotently mark an invitation `REVOKED`, cancel pending deliveries, block acceptance, and return updated invitation metadata; accepted invites cannot be revoked. |
| GET | `/organizations/memberships` | Bearer and active organization membership | List paginated tenant memberships. |
| PATCH | `/organizations/memberships/{membership_id}/role` | Super-admin | Change a tenant membership role, subject to retaining an active super-admin. |
| POST | `/invites/accept` | Bearer | Accept a valid invitation for the authenticated user's email. |
| GET, POST | `/organizations/meetings` | Bearer and active organization membership | List paginated meetings or create a meeting and participant snapshots. |
| GET | `/organizations/meetings/{meeting_id}` | Bearer and active organization membership | Read a tenant meeting. |
| POST | `/organizations/meetings/{meeting_id}/cancel` | Bearer; creator or super-admin | Cancel an eligible meeting. |
| POST | `/organizations/meetings/{meeting_id}/room-token` | Bearer and active organization membership | Mint a short-lived member room token for an eligible participant; used by the embedded LiveKit client and external new-tab option. |
| POST | `/meetings/guest-room-token` | Public capability flow | Validate guest capability and mint a short-lived guest room token; used by the embedded guest LiveKit client and external new-tab option. |
| GET | `/organizations/integrations` | Super-admin | List paginated GitHub/Jira Composio connections and sync enabled account status. |
| POST | `/organizations/integrations/connect` | Super-admin | Start Composio OAuth link for `GITHUB` or `JIRA`; returns sanitized connection plus `redirect_url` and `expires_at`. |
| DELETE | `/organizations/integrations/{connection_id}` | Super-admin | Disable connection, clear Composio references, and revoke the connected account; returns 204. |

No refresh, revoke/logout, password-reset, notification, usage-analytics, websocket, or API schema endpoint is declared in `server/`. `/auth/me` is the authenticated user's own active membership summary, not a platform-admin listing. Organization roles are `SUPER_ADMIN` and `MEMBER`; do not invent a separate administrator role.
