import { redirect } from "next/navigation";

import { MeetingCalendar } from "@/components/meetings/meeting-calendar";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

export default async function CalendarPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Calendar</h1>
          <p>
            View real scheduled and instant meetings for {membership.organization.name} in month,
            week, day, or year layouts.
          </p>
        </div>
      </header>
      <MeetingCalendar
        currentUserId={session.user.id}
        canManageAny={membership.role === "SUPER_ADMIN"}
      />
    </>
  );
}
