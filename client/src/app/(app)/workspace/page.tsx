import Link from "next/link";
import { redirect } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete, membershipRoleLabel } from "@/lib/workspace/types";

export default async function WorkspacePage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  const profile = membership.profile;
  const displayName = profile?.name?.trim() || session.user.email.split("@")[0];
  const organizationName = membership.organization.name;

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Welcome, {displayName}</h1>
          <p>
            You’re working in {organizationName}. Your organization profile is complete and your
            workspace is active.
          </p>
        </div>
        <Link className="primary-button link-button" href="/onboarding">
          <Icon name="profile" size={18} />
          Edit profile
        </Link>
      </header>

      <div className="dashboard-grid">
        <section className="panel panel-soft dashboard-lead" aria-labelledby="workspace-lead-title">
          <span className="status-pill is-positive">
            <Icon name="check" size={14} />
            Workspace active
          </span>
          <h2 id="workspace-lead-title">{organizationName} is ready for your team.</h2>
          <p>
            You’re signed in as {membershipRoleLabel(membership.role).toLowerCase()}. Organization
            data stays scoped to this workspace, and every action is checked against your
            membership on the server.
          </p>
          <Link className="text-link-arrow" href="/onboarding">
            Review your profile
            <Icon name="arrow-right" size={18} />
          </Link>
        </section>

        <section className="panel" aria-labelledby="workspace-status-title">
          <h2 id="workspace-status-title" className="panel-title">Workspace status</h2>
          <dl className="status-list">
            <div>
              <dt>Organization</dt>
              <dd>{organizationName}</dd>
            </div>
            <div>
              <dt>Your role</dt>
              <dd>{membershipRoleLabel(membership.role)}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{session.user.email}</dd>
            </div>
            <div>
              <dt>Email verified</dt>
              <dd>{session.user.email_verified_at ? "Verified" : "Pending"}</dd>
            </div>
            <div>
              <dt>Company</dt>
              <dd>{profile?.company_name || "Not provided"}</dd>
            </div>
            <div>
              <dt>Terms accepted</dt>
              <dd>{formatDate(profile?.terms_accepted_at)}</dd>
            </div>
            <div>
              <dt>Organizations</dt>
              <dd>{session.memberships.length}</dd>
            </div>
          </dl>
        </section>
      </div>

      {session.memberships.length > 1 && (
        <section className="panel notice-panel" aria-labelledby="switch-workspace-title">
          <span className="notice-icon" aria-hidden="true">
            <Icon name="dashboard" size={20} />
          </span>
          <div>
            <h2 id="switch-workspace-title">You belong to multiple organizations</h2>
            <p>
              Use the organization selector in the sidebar to switch workspaces. Your access and
              profile change with the selected organization.
            </p>
          </div>
        </section>
      )}
    </>
  );
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "Not accepted";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recorded";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}
