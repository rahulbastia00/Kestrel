import { redirect } from "next/navigation";

import { WorkspaceSwitcher } from "@/components/app/workspace-switcher";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { membershipRoleLabel } from "@/lib/workspace/types";

export default async function WorkspaceSettingsPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Workspace settings</h1>
          <p>Manage your active workspace.</p>
        </div>
      </header>

      <section className="panel settings-card" aria-labelledby="workspace-general-title">
        <div className="section-heading">
          <div>
            <h2 id="workspace-general-title">Workspace</h2>
            <p>Workspace switching moved out of the sidebar into Settings.</p>
          </div>
          <span className="status-pill">
            {membership.organization.status === "ACTIVE" ? "Active" : "Setup pending"}
          </span>
        </div>
        <WorkspaceSwitcher
          currentOrganizationId={membership.organization.id}
          memberships={session.memberships}
        />
        <dl className="profile-detail-grid profile-detail-single">
          <div>
            <dt>Organization</dt>
            <dd>{membership.organization.name}</dd>
          </div>
          <div>
            <dt>Your role</dt>
            <dd>{membershipRoleLabel(membership.role)}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
