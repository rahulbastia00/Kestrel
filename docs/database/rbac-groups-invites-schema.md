# Groups, memberships, and invitations database schema

The schema is PostgreSQL. This describes the state after `organizations.0003_invitation_multi_groups_and_resend_count`, `accounts.0002_emailotp_invitation`, and `accounts.0003_emailotp_last_sent_at_emailotp_resend_count_and_more`. Django's built-in auth and the shared audit/outbox tables are described in [the auth schema](auth-otp-onboarding-schema.md).

## `organizations_organization`

| Column | Type | Null | Default or rule |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `uuid4` primary key. |
| `name` | `varchar(160)` | No | Required; nonempty check. |
| `status` | `varchar(16)` | No | `PENDING`; `PENDING` or `ACTIVE`. |
| `created_at` | `timestamptz` | No | Django insert timestamp. |
| `updated_at` | `timestamptz` | No | Django insert/update timestamp. |

Constraints: `org_name_nonempty`, `organization_status_valid`. Index `organizatio_status_54bdfc_idx` on (`status`, `created_at`). The former unique `owner_id` FK is removed; membership now represents users in an organization.

## `organizations_group`

| Column | Type | Null | Default or rule |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `uuid4` primary key. |
| `organization_id` | `uuid` | No | FK to `organizations_organization.id`, cascade delete. |
| `name` | `varchar(80)` | No | Required, unique within organization, nonempty. |
| `status` | `varchar(16)` | No | `ACTIVE`; `ACTIVE` or `ARCHIVED`. |
| `created_at` | `timestamptz` | No | Django insert timestamp. |
| `updated_at` | `timestamptz` | No | Django insert/update timestamp. |

Constraints: unique `group_org_name_unique` on (`organization_id`, `name`); checks `group_name_nonempty`, `group_status_valid`. Composite indexes on (`organization_id`, `created_at`) and (`organization_id`, `status`).

## `organizations_membership`

| Column | Type | Null | Default or rule |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `uuid4` primary key. |
| `organization_id` | `uuid` | No | FK to organization, cascade delete. |
| `user_id` | `bigint` | No | FK to `accounts_user.id`, cascade delete. |
| `role` | `varchar(16)` | No | `MEMBER`; `SUPER_ADMIN` or `MEMBER`. |
| `status` | `varchar(16)` | No | `ACTIVE`; `ACTIVE` or `SUSPENDED`. |
| `created_at` | `timestamptz` | No | Django insert timestamp. |
| `updated_at` | `timestamptz` | No | Django insert/update timestamp. |

Constraints: unique `membership_org_user_unique` on (`organization_id`, `user_id`); checks `membership_role_valid`, `membership_status_valid`. Composite indexes on (`organization_id`, `created_at`) and (`organization_id`, `status`).

### `organizations_membership_groups` join table

Django's auto-created many-to-many table has a bigint primary key, `membership_id` FK to `organizations_membership.id`, and `group_id` FK to `organizations_group.id`; both cascade on delete. Django adds a unique constraint on (`membership_id`, `group_id`) and an index for each FK. API assignment validates groups against the membership's organization.

## `organizations_invitation`

| Column | Type | Null | Default or rule |
| --- | --- | --- | --- |
| `id` | `uuid` | No | `uuid4` primary key. |
| `organization_id` | `uuid` | No | FK to organization, cascade delete. |
| `email` | `varchar(254)` | No | Lowercase normalized by API. |
| `token_hash` | `varchar(256)` | No | Django password hash; raw token is never stored here. |
| `status` | `varchar(16)` | No | `PENDING`; `PENDING`, `ACCEPTED`, `REVOKED`, `EXPIRED`. |
| `created_by_id` | `uuid` | No | FK to membership, protect delete. |
| `resend_count` | `smallint` | No | Default `0`; incremented on each resend to scope outbox idempotency keys. |
| `created_at` | `timestamptz` | No | Django insert timestamp. |
| `updated_at` | `timestamptz` | No | Django insert/update timestamp. |
| `expires_at` | `timestamptz` | No | Set to seven days after creation. |
| `accepted_at` | `timestamptz` | Yes | Set on acceptance. |

Migration `organizations.0003_invitation_multi_groups_and_resend_count` adds the `organizations_invitation_groups` auto-created M2M join table (`invitation_id` FK to `organizations_invitation.id`, `group_id` FK to `organizations_group.id`, both cascade delete, unique on the pair plus FK indexes), copies each legacy `group_id` into the join table, drops `group_id`, and adds `resend_count`. Invitation API validation requires at least one group in the organization.

Constraints: conditional case-insensitive unique `invitation_pending_org_email_unique` on (`organization_id`, `lower(email)`) while `status = 'PENDING'`; check `invitation_status_valid`. Composite indexes on (`organization_id`, `created_at`) and (`organization_id`, `status`).

## Changed table: `organizations_onboardingprofile`

Slice 2 changes `organization_id` from unique one-to-one to a nonunique FK and adds required `user_id` FK to `accounts_user.id` (cascade delete). Unique `onboarding_org_user_unique` on (`organization_id`, `user_id`) ensures one profile per user per tenant. Existing fields and checks remain as listed in the auth schema; the two composite indexes remain on (`organization_id`, `created_at`) and (`organization_id`, `status`).

## Changed table: `accounts_emailotp`

Slice 2 adds nullable `invitation_id uuid` FK to `organizations_invitation.id` with `PROTECT`, allowing a signup challenge to bind to a particular invite. Other original columns, the attempts check, and index remain unchanged from the auth schema.

`accounts.0003_emailotp_last_sent_at_emailotp_resend_count_and_more` adds `last_sent_at timestamptz` (nullable) and `resend_count smallint` (default `0`), with check constraint `otp_resend_count_in_range` enforcing `0 <= resend_count <= 3`. Existing rows receive `resend_count = 0` and a null `last_sent_at`, so the first resend cooldown falls back to `created_at`.

## ERD

```mermaid
erDiagram
    organizations_organization ||--o{ organizations_group : contains
    organizations_organization ||--o{ organizations_membership : grants
    accounts_user ||--o{ organizations_membership : joins
    organizations_membership }o--o{ organizations_group : assigns
    organizations_organization ||--o{ organizations_invitation : issues
    organizations_membership ||--o{ organizations_invitation : creates
    organizations_invitation }o--o{ organizations_group : assigns
    organizations_organization ||--o{ organizations_onboardingprofile : scopes
    accounts_user ||--o{ organizations_onboardingprofile : owns
    organizations_invitation o|--o{ accounts_emailotp : binds
    accounts_user ||--o{ accounts_emailotp : verifies
```

## Migration notes

`organizations.0002_group_invitation_membership_and_more` creates groups, memberships, and invitations; changes profiles to a per-user/per-organization relation; copies each legacy `Organization.owner` into an active `SUPER_ADMIN` membership; assigns the existing profile to that owner; creates the `backend` and `sales` groups; then makes the profile user required and removes the legacy owner field. `organizations.0003_invitation_multi_groups_and_resend_count` adds the invitation-groups M2M relation, preserves legacy single-group assignments in the join table, drops the singular `group_id`, and adds `resend_count`. `accounts.0002_emailotp_invitation` adds the nullable OTP-to-invitation relation after the invitation table exists. `accounts.0003_...` adds OTP resend tracking fields and constraint.

The migration is data-preserving and reverse migration does not reconstruct the legacy owner field. Review the migration plan against the target database before applying it. Tests use an isolated SQLite test database; production locking and partial-index behavior should be validated on PostgreSQL during deployment.
