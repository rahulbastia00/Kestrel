import { redirect } from "next/navigation";

import { MeetingsManager } from "@/components/meetings/meetings-manager";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

export default async function MeetingsPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Meetings</h1>
          <p>
            Create, review, and join meetings in {membership.organization.name}. Room
            provisioning is managed by the backend worker.
          </p>
        </div>
      </header>
      <MeetingsManager />
    </>
  );
}
