# API contracts

The backend source is authoritative for runtime behavior. Route declarations live in each Django app's `urls.py`; serializers define accepted and emitted fields; views enforce authentication, tenant selection, and permissions. This summary was checked against those files on 2026-12-25. It does not replace the canonical feature guides.

## Common behavior

- API prefix: `/api/`. Current routes do not use trailing slashes.
- Body format: JSON for requests and responses where a body is present.
- Authentication: signed bearer token in `Authorization: Bearer <token>`; 30-minute expiry. No refresh or revoke endpoint exists.
- Tenant selection: authenticated organization routes use `X-Organization-ID` when membership is ambiguous. The backend validates membership and scopes queries.
- Login does not return organization memberships or roles. After login, authenticated clients discover the user's active organizations and roles with `GET /api/auth/me`, then send `X-Organization-ID` for tenant-scoped requests. The frontend selects an organization only from backend-returned active memberships; multi-organization users choose explicitly when no valid tenant cookie exists.
- Invitation emails use `APP_BASE_URL` and link to `/invite` with `invitation_id`, `organization_id`, and `token` query parameters. Raw invite tokens are never included in API responses; authenticated acceptance posts those fields to `POST /api/invites/accept`.
- `POST /api/organizations/meetings/{meeting_id}` adds participants to a ready or active meeting. Only its creator or an organization super-admin can invite. Member invitations use active organization memberships; guest links are returned once and both member and guest emails are queued through the encrypted Resend outbox. Later meeting reads never include raw capability links.
- `PATCH /api/organizations/meetings/{meeting_id}` reschedules only future `SCHEDULED` meetings whose room-create job is still `PENDING`. The meeting window and job availability update together under transaction locks.
- Invitations require at least one organization-owned group via `group_ids` (legacy `group_id` remains accepted). Accepted members join every assigned group. `POST /api/organizations/invites/{id}/resend` rotates the token and requeues delivery with a resend-scoped idempotency key; `POST /api/organizations/invites/{id}/revoke` marks the invite revoked and cancels pending outbox rows. Invitation list responses expose `group_ids`, `delivery_status`, and `delivery_error_code`; raw tokens and copyable invite links are never exposed.
- Errors: DRF validation objects or a `detail` field, with HTTP status codes. Frontend code must tolerate field-keyed validation arrays and safe detail responses.
- Pagination: organization lists use page-number pagination, default page size 25, returning `count`, `next`, `previous`, and `results`.
- Correlation: the server returns `X-Correlation-ID` on responses.
- Meeting member and guest room tokens are short-lived LiveKit JWTs (60–900 seconds) with room-scoped join/publish/subscribe grants and a `name` claim from the participant snapshot or guest capability. The Next.js client embeds `livekit-client@2.26.3` for member and guest rooms and exposes an explicit external `meet.livekit.io/custom` new-tab URL; raw room tokens are never logged or documented.

## Source references

| Contract area | Routes and serializer/view source |
| --- | --- |
| Auth and profile | `server/accounts/urls.py`, `serializers.py`, `views.py`, `authentication.py` |
| Groups, memberships, invitations | `server/organizations/urls.py`, `serializers.py`, `views.py`, `permissions.py` |
| Meetings | `server/meetings/urls.py`, `serializers.py`, `views.py` |

The route summary is in [endpoint-reference.md](endpoint-reference.md). Cross-layer behavior lives in [feature guides](../README.md#feature-guides).
