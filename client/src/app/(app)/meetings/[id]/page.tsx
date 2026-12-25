import Link from "next/link";
import { redirect } from "next/navigation";

import { MeetingDetail } from "@/components/meetings/meeting-detail";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function MeetingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ join?: string }>;
}) {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!UUID_PATTERN.test(id)) redirect("/meetings");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Meeting details</h1>
          <p>Review the meeting, participants, room state, and permitted actions.</p>
        </div>
        <Link className="secondary-button link-button" href="/meetings">
          Back to meetings
        </Link>
      </header>
      <MeetingDetail
        meetingId={id}
        currentUserId={session.user.id}
        canManageAny={membership.role === "SUPER_ADMIN"}
        autoJoin={query.join === "1"}
      />
    </>
  );
}
