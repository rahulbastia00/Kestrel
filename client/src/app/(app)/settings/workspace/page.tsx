import { redirect } from "next/navigation";

import { ComposioIntegrations } from "@/components/app/composio-integrations";
import { WorkspaceSwitcher } from "@/components/app/workspace-switcher";
import { serverLoadIntegrations } from "@/lib/integrations/server";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { membershipRoleLabel } from "@/lib/workspace/types";

export default async function WorkspaceSettingsPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;

  const canManage = membership.role === "SUPER_ADMIN";
  const integrations = canManage ? await serverLoadIntegrations() : null;
  const integrationConnections = integrations?.ok ? integrations.connections : [];
  const integrationError = integrations && !integrations.ok ? integrations.message : "";

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Workspace settings</h1>
          <p>Manage your active workspace and organization-scoped integrations.</p>
        </div>
      </header>

      <div className="settings-grid">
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

        <aside className="panel settings-card" aria-labelledby="workspace-integrations-title">
          <div className="section-heading">
            <div>
              <h2 id="workspace-integrations-title">Integrations</h2>
              <p>Connect GitHub and Jira with Composio OAuth.</p>
            </div>
          </div>
          <ComposioIntegrations
            initialConnections={integrationConnections}
            initialError={integrationError}
            canManage={canManage}
          />
        </aside>
      </div>
    </>
  );
}
