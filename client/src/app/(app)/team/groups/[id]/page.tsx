import Link from "next/link";
import { redirect } from "next/navigation";

import { GroupDetail } from "@/components/app/group-detail";
import { TeamTabs } from "@/components/app/team-tabs";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { isMembershipComplete } from "@/lib/workspace/types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function TeamGroupDetailPage({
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
  if (!UUID_PATTERN.test(id)) redirect("/team/groups");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Group details</h1>
          <p>Review this group and the memberships currently assigned to it.</p>
        </div>
        <Link className="secondary-button link-button" href="/team/groups">
          Back to groups
        </Link>
      </header>
      <TeamTabs />

      <GroupDetail groupId={id} organizationName={membership.organization.name} />
    </>
  );
}
