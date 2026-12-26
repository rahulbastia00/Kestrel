# LiveKit meetings

## Concepts and architecture

`Meeting` belongs to one organization and records its type, lifecycle state, guest policy, time window, and agenda. Creating a meeting writes the meeting row, member and guest participant snapshots, a `RoomLifecycleJob`, and an audit entry in one transaction. The meeting row is explicitly locked while snapshots are written. Room creation runs in a background worker; the HTTP request does not call LiveKit.

Member snapshots capture the user's name and email at meeting creation. Guest entries create a capability row with the guest's name and email, plus a guest snapshot. Each capability token is random and stored only as a Django password hash. Its URL places the token in a URL fragment, so it is not sent in the HTTP request for the link. The guest endpoint requires both organization and capability IDs and checks the hash, expiry, revocation state, meeting guest policy, and meeting lifecycle.

Room names are derived from meeting UUIDs and contain no user data. Member token minting requires an active organization membership and a participant snapshot in the same organization. Guest token minting requires a valid, unexpired guest capability in the specified organization. Both routes lock the meeting and related ACL rows before signing a short-lived LiveKit JWT with only a room-scoped join grant. Tokens expire within 60 to 900 seconds; publishing audio/video and subscribing are enabled, while publishing data is disabled. Tokens carry the participant display name in the `name` claim from the member snapshot or guest capability, falling back to the participant email.

The pinned `livekit-api` SDK is used for server room APIs. LiveKit's access tokens encode identity, room, and capabilities, and the Python SDK provides `VideoGrants(room_join=True, room=...)` for room-limited tokens. See [LiveKit access tokens and grants](https://docs.livekit.io/frontends/reference/tokens-grants/) and the [Python room service API](https://docs.livekit.io/reference/python/livekit/api/room_service.html).

`RoomLifecycleJob` is an idempotent outbox with retry state and correlation ID. `process_room_lifecycle` creates or deletes rooms with a five-second HTTP timeout. It retries network failures, `429`, and `5xx` responses with exponential backoff, capped at eight attempts. Room creation checks for an existing room first, so retrying an interrupted create is safe. `reconcile_livekit_rooms` updates `READY`/`ACTIVE`/`ENDED` state from remote room presence, removes Kestrel-prefixed rooms with no database meeting after a ten-minute grace period, and queues deletion for expired meetings.

## API contracts

Organization routes require a bearer token and active membership. Send `X-Organization-ID` for users who belong to multiple organizations. All list routes paginate at 25 rows.

| Method and route | Contract |
| --- | --- |
| `GET /api/organizations/meetings` | Paginated meetings in the selected organization. |
| `POST /api/organizations/meetings` | Creates an instant or scheduled meeting, snapshots selected active memberships, and optionally creates guest capabilities. |
| `GET /api/organizations/meetings/<meeting_id>` | Tenant-scoped detail and participant snapshots. |
| `POST /api/organizations/meetings/<meeting_id>` | Creator or super admin adds active member and guest snapshots to a ready or active room; queues invite mail and returns newly created guest links once. |
| `PATCH /api/organizations/meetings/<meeting_id>` | Creator or super admin changes a future scheduled meeting while room provisioning is still pending. |
| `POST /api/organizations/meetings/<meeting_id>/cancel` | Creator or super admin cancels the meeting and queues room deletion when applicable. |
| `POST /api/organizations/meetings/<meeting_id>/room-token` | Active snapshotted member obtains a short-lived scoped room token. |
| `POST /api/meetings/guest-room-token` | Guest capability holder obtains a short-lived scoped room token. |

Instant request example:

```json
{
  "meeting_type": "INSTANT",
  "allow_guests": true,
  "agenda": "Weekly planning",
  "participant_membership_ids": ["membership-uuid"],
  "guests": [{"name": "Guest One", "email": "guest@example.com"}]
}
```

Instant meetings start at creation and default to one hour. Scheduled meetings require `starts_at` and `ends_at`. Meetings cannot exceed 12 hours or 100 participant snapshots. A successful create returns `PROVISIONING` for instant meetings or `SCHEDULED` for scheduled meetings, plus any one-time guest URLs. Poll meeting detail until the room job sets the meeting to `READY`; reconciliation changes it to `ACTIVE` while participants are present.

Member token request bodies are empty. Guest token requests contain `organization_id`, `capability_id`, and `token`. A guest URL contains `organization_id` and `capability_id` in the query and the raw capability in the fragment; the guest client reads the fragment and sends the token in the POST body. The endpoint response contains `token`, the configured public LiveKit URL, and `expires_in`.

Start the asynchronous workers:

```sh
cd server
.venv/bin/python manage.py process_room_lifecycle
.venv/bin/python manage.py reconcile_livekit_rooms
```

`process_room_lifecycle --once` processes at most one due room job. Schedule reconciliation periodically, such as once per minute. Configure `LIVEKIT_URL`, `LIVEKIT_PUBLIC_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_TOKEN_TTL_SECONDS`, and `APP_BASE_URL` in `server/.env`; the checked-in `.env.example` contains only placeholders/local defaults.

## Edge cases and security

- Every meeting, snapshot, capability, and lifecycle job lookup is tenant-scoped. Cross-organization membership IDs and guest capability IDs are rejected.
- A room token cannot be minted before room readiness, before the meeting start, after the meeting end, after cancellation, or for a member without a participant snapshot.
- Guests cannot mint tokens when `allow_guests` is false. Revoked and expired capabilities are rejected with the same response as invalid tokens.
- Guest tokens are hashed at rest and never returned by the token endpoint. Member identities in LiveKit are opaque snapshot UUIDs; room names are derived opaque meeting IDs.
- A database transaction locks the organization, active memberships, and meeting before creating participant snapshots. Token minting locks the meeting and authorization records. Cancellation and lifecycle completion use a consistent meeting-then-job lock order.
- LiveKit room calls occur only in the lifecycle worker or reconciler. They use an explicit five-second timeout; logs include job IDs, correlation IDs, and safe error classes without provider messages or credentials.
- Reconciliation only touches room names with the `kstl-` prefix. Unknown rooms receive a ten-minute grace period before deletion to cover a room-create request interrupted before its database completion.
- Test JWTs are verified locally with the SDK. SQLite tests do not prove PostgreSQL lock behavior or reach a LiveKit server.

## Frontend experience

The Next.js client implements `/meetings`, `/meetings/new`, `/meetings/[id]`, `/calendar`, and public `/meeting/guest` using these contracts. Meeting pages list all paginated records, create instant/scheduled meetings, show participant snapshots, request creator/super-admin cancellation with confirmation, and request member/guest room tokens. Creating an instant or scheduled meeting reserves a new tab during the submit gesture and sends it to the meeting detail route with `join=1`; the route mints a fresh member token after the meeting is ready. Scheduled meetings keep the new tab on the detail view until their start window, then follow the same ready/poll/token path. The main view stays open and can refresh its meeting list. Meeting detail polls every two seconds while `PROVISIONING` and stops on `READY`/`ACTIVE`, terminal status, or `401`/`403`/`404`; Join enables without a reload. While an embedded room is mounted, the detail-page “Back to meetings” action is hidden and the breadcrumb is non-interactive; it returns after leaving the room. FullCalendar v6.1.19 renders month/week/day/year views with real meetings, filters, status symbols/legend, and an event-details panel. Its interaction plugin permits authorized scheduled meetings to be dragged or resized; failed PATCH requests revert and successful changes reload meeting data. In a connected room, creator/super-admin users can invite active organization members and guests when guest access is enabled. The server snapshots participants transactionally and queues email through the existing encrypted outbox. New guest links are returned only in the invite response and are also emailed; normal reads never expose them. The room warns when the creator's participant identity is absent.

`client/src/components/meetings/livekit-room.tsx` mounts `livekit-client@2.26.3` with the minted server URL and token. It attaches local/remote camera and screen-share tracks, renders participant and screen tiles, provides mic/camera/screen controls, reports device errors, displays the token expiry countdown, refreshes access on reconnect, and disconnects on leave. Member join and guest Continue mount the embedded room; both expose an explicit `Open in new tab` link to `https://meet.livekit.io/custom?liveKitUrl=<server-url>&token=<token>` as an external fallback. Raw room tokens are kept out of logs and documentation.

LiveKit rooms are created with a 60-second empty-room timeout; this is the backend teardown grace period once no participants remain. The host-absence warning is informational and does not change billing or room lifecycle.

See [MEETINGS_CALENDAR_REPORT.md](../../frontend/MEETINGS_CALENDAR_REPORT.md) for verification evidence and limitations.

## Verification

From `server/`, run:

```sh
DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py test --verbosity 1
DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py check
DJANGO_DEBUG=true DATABASE_URL=sqlite:///local.sqlite3 .venv/bin/python manage.py makemigrations --check --dry-run
```

Behavior tests cover meeting creation/scheduling, rescheduling authorization and lifecycle state, post-creation participant invites, one-time guest-link disclosure, token claims, cancellation, room workers, and reconciliation. Client tests cover meeting/guest access, provisioning polling, embedded room controls, reschedule API payloads, and new-tab launch. Authenticated browser checks for calendar drag/drop and the in-room invite dialog remain pending because the available Chrome session redirects protected routes to login. No real Resend delivery was attempted because no authorized test recipient was provided.

## Database model summary

- `Meeting`: tenant, creator, instant/scheduled kind, state, time window, guest policy, and agenda.
- `MeetingParticipantSnapshot`: member or guest identity captured when the meeting is created.
- `MeetingGuestCapability`: guest name/email, password-hashed capability token, expiry, and revocation timestamp.
- `RoomLifecycleJob`: idempotent asynchronous create/delete job, retries, and correlation ID.

See the [meeting schema specification](../../database/livekit-meetings-schema.md) for exact fields, constraints, indexes, migration order, and ERD.
