# Database architecture

The backend is configured for PostgreSQL through `DATABASE_URL`. Django models and migrations define users and email OTP challenges, organizations and memberships, onboarding profiles, groups and invitations, meetings and participant snapshots, integration connections and probe jobs, email outbox records, and audit logs.

Organization-owned records carry an organization foreign key and use scoped querysets in API access paths. The schema guides under `docs/database/` record feature-specific fields, constraints, indexes, migrations, and relationships. Frontend request and response types must follow serializers; browser code has no direct database access.
