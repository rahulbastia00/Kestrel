import { redirect } from "next/navigation";

import { MembersManager } from "@/components/app/members-manager";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

export default async function MembersPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Members</h1>
          <p>
            Review who belongs to {membership.organization.name}, their role, and their group
            assignments.
          </p>
        </div>
      </header>

      <MembersManager
        currentMembershipId={membership.id}
        canManage={membership.role === "SUPER_ADMIN"}
      />
    </>
  );
}
