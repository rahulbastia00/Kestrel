# LiveKit meetings database schema

The schema targets PostgreSQL. It is added by `meetings.0001_initial` and `meetings.0002_roomlifecyclejob_correlation_id`. UUID primary keys are generated with `uuid4`; timestamps use PostgreSQL `timestamptz`.

## `meetings_meeting`

| Column | Type | Null | Default or rule |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `uuid4` primary key. |
| `organization_id` | `uuid` | No | FK to `organizations_organization.id`, cascade delete. |
| `created_by_id` | `bigint` | No | FK to `accounts_user.id`, protect delete. |
| `meeting_type` | `varchar(16)` | No | `INSTANT` or `SCHEDULED`; supplied at creation. |
| `status` | `varchar(16)` | No | Set by API/lifecycle: `PROVISIONING`, `SCHEDULED`, `READY`, `ACTIVE`, `ENDED`, `CANCELED`, or `FAILED`. |
| `allow_guests` | `boolean` | No | `false`. |
| `starts_at` | `timestamptz` | No | Instant meetings use creation time; scheduled meetings require a client time. |
| `ends_at` | `timestamptz` | No | Required, after start, maximum 12 hours after start at API validation. |
| `agenda` | `text` | No | Empty string by default. |
| `created_at` | `timestamptz` | No | Django insert timestamp. |
| `updated_at` | `timestamptz` | No | Django insert/update timestamp. |

Constraints: checks `meeting_type_valid`, `meeting_status_valid`, and `meeting_end_after_start`. Composite indexes on (`organization_id`, `created_at`), (`organization_id`, `status`), and (`organization_id`, `starts_at`). Room name is derived as `kstl-<meeting UUID hex>` and is not stored separately.

## `meetings_meetingguestcapability`

| Column | Type | Null | Default or rule |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `uuid4` primary key. |
| `organization_id` | `uuid` | No | FK to organization, cascade delete. |
| `meeting_id` | `uuid` | No | FK to meeting, cascade delete. |
| `name` | `varchar(160)` | No | Trimmed guest display name. |
| `email` | `varchar(254)` | No | Normalized to lowercase by model save. |
| `token_hash` | `varchar(256)` | No | Django password hash of the random capability. |
| `expires_at` | `timestamptz` | No | Two hours after meeting end. |
| `revoked_at` | `timestamptz` | Yes | Null until revoked. |
| `created_at` | `timestamptz` | No | Django insert timestamp. |

Constraint: case-insensitive unique `meeting_guest_email_unique_ci` on (`meeting_id`, `lower(email)`). Composite indexes on (`organization_id`, `created_at`) and (`organization_id`, `expires_at`).

## `meetings_meetingparticipantsnapshot`

| Column | Type | Null | Default or rule |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `uuid4` primary key. |
| `organization_id` | `uuid` | No | FK to organization, cascade delete. |
| `meeting_id` | `uuid` | No | FK to meeting, cascade delete. |
| `user_id` | `bigint` | Yes | Optional member FK to `accounts_user.id`, protect delete. |
| `guest_capability_id` | `uuid` | Yes | Optional FK to guest capability, protect delete. |
| `name` | `varchar(160)` | No | Snapshot display name; empty string allowed. |
| `email` | `varchar(254)` | No | Snapshot email. |
| `created_at` | `timestamptz` | No | Django insert timestamp. |

Exactly one of `user_id` and `guest_capability_id` must be non-null (`meeting_snapshot_has_member_or_guest`). Case-insensitive unique `meeting_snapshot_email_unique_ci` on (`meeting_id`, `lower(email)`) prevents duplicate invitees. Conditional unique `meeting_snapshot_user_unique` on (`meeting_id`, `user_id`) applies when a user is present. Composite indexes on (`organization_id`, `meeting_id`) and (`organization_id`, `created_at`). Snapshot rows are created under a transaction that locks the meeting and selected memberships.

## `meetings_roomlifecyclejob`

| Column | Type | Null | Default or rule |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `uuid4` primary key. |
| `organization_id` | `uuid` | No | FK to organization, cascade delete. |
| `meeting_id` | `uuid` | No | FK to meeting, cascade delete. |
| `action` | `varchar(16)` | No | `CREATE_ROOM` or `DELETE_ROOM`. |
| `status` | `varchar(16)` | No | `PENDING`; `PENDING`, `PROCESSING`, `COMPLETED`, or `FAILED`. |
| `idempotency_key` | `varchar(256)` | No | Unique stable meeting/action key. |
| `attempts` | `smallint` | No | `0`; constrained from zero through eight. |
| `available_at` | `timestamptz` | No | Earliest worker execution time; scheduled create jobs use `starts_at`. |
| `claimed_at` | `timestamptz` | Yes | Current worker claim time. |
| `last_error_code` | `varchar(64)` | No | Empty until failure; stores safe error codes only. |
| `correlation_id` | `uuid` | Yes | Request ID propagated from meeting creation. |
| `created_at` | `timestamptz` | No | Django insert timestamp. |
| `updated_at` | `timestamptz` | No | Django insert/update timestamp. |

Constraints: unique `room_job_meeting_action_unique` on (`meeting_id`, `action`); unique `idempotency_key`; checks `room_job_action_valid`, `room_job_status_valid`, and `room_job_attempts_in_range`. Indexes on (`status`, `available_at`), (`organization_id`, `created_at`), and (`organization_id`, `status`).

## ERD

```mermaid
erDiagram
    organizations_organization ||--o{ meetings_meeting : owns
    accounts_user ||--o{ meetings_meeting : creates
    meetings_meeting ||--o{ meetings_meetingparticipantsnapshot : snapshots
    accounts_user o|--o{ meetings_meetingparticipantsnapshot : joins
    meetings_meeting ||--o{ meetings_meetingguestcapability : grants
    meetings_meetingguestcapability o|--o{ meetings_meetingparticipantsnapshot : identifies
    organizations_organization ||--o{ meetings_meetingguestcapability : scopes
    organizations_organization ||--o{ meetings_meetingparticipantsnapshot : scopes
    meetings_meeting ||--o{ meetings_roomlifecyclejob : schedules
    organizations_organization ||--o{ meetings_roomlifecyclejob : scopes
```

## Migration notes

`meetings.0001_initial` creates the four tenant-scoped meeting tables after Slice 2's organization/membership migration. `meetings.0002_roomlifecyclejob_correlation_id` adds request correlation propagation to background room lifecycle work. These are additive migrations; no existing meeting or organization data is rewritten. Review migrations before applying them to PostgreSQL. SQLite tests exercise the migrations and constraints, but do not prove PostgreSQL lock behavior.
