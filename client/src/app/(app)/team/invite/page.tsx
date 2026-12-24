import Link from "next/link";
import { redirect } from "next/navigation";

import { InviteMembersForm } from "@/components/app/invite-members-form";
import { TeamTabs } from "@/components/app/team-tabs";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

export default async function TeamInvitePage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Invite Members</h1>
          <p>
            Send individual invitations to {membership.organization.name} with optional group
            assignment.
          </p>
        </div>
        <Link className="secondary-button link-button" href="/team/invitations">
          Back to invitations
        </Link>
      </header>
      <TeamTabs />

      <InviteMembersForm
        canManage={membership.role === "SUPER_ADMIN"}
        organizationName={membership.organization.name}
      />
    </>
  );
}
