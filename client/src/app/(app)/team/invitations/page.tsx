import { redirect } from "next/navigation";

import { InvitesManager } from "@/components/app/invites-manager";
import { TeamTabs } from "@/components/app/team-tabs";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

export default async function TeamInvitationsPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Invitations</h1>
          <p>
            Invite people to {membership.organization.name} and track group assignment,
            acceptance, and email delivery.
          </p>
        </div>
      </header>
      <TeamTabs />

      <InvitesManager
        canManage={membership.role === "SUPER_ADMIN"}
        organizationName={membership.organization.name}
      />
    </>
  );
}
