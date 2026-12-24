import { redirect } from "next/navigation";

import { GroupsManager } from "@/components/app/groups-manager";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

export default async function GroupsPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Groups</h1>
          <p>
            Organize members and invitation defaults within {membership.organization.name}.
          </p>
        </div>
      </header>

      <GroupsManager
        canManage={membership.role === "SUPER_ADMIN"}
        organizationName={membership.organization.name}
      />
    </>
  );
}
