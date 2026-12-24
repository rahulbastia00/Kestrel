import { redirect } from "next/navigation";

import { ScheduleMeetingForm } from "@/components/meetings/schedule-meeting-form";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

export default async function NewMeetingPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Schedule meeting</h1>
          <p>Set the time, agenda, participants, and optional guest access for {membership.organization.name}.</p>
        </div>
      </header>
      <ScheduleMeetingForm currentMembershipId={membership.id} />
    </>
  );
}
