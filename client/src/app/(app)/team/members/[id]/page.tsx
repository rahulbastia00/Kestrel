import Link from "next/link";
import { redirect } from "next/navigation";

import { MemberDetail } from "@/components/app/member-detail";
import { TeamTabs } from "@/components/app/team-tabs";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function TeamMemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  if (!isMembershipComplete(membership)) redirect("/onboarding");
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) redirect("/team/members");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Member details</h1>
          <p>Review this membership, its role, and current group assignments.</p>
        </div>
        <Link className="secondary-button link-button" href="/team/members">
          Back to members
        </Link>
      </header>
      <TeamTabs />

      <MemberDetail
        membershipId={id}
        currentMembershipId={membership.id}
        canManage={membership.role === "SUPER_ADMIN"}
        organizationName={membership.organization.name}
      />
    </>
  );
}
