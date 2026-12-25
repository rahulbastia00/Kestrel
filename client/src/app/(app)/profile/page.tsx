import Link from "next/link";
import { redirect } from "next/navigation";

import { Avatar } from "@/components/app/avatar";
import { ProfileSettingsNav } from "@/components/app/profile-settings-nav";
import { Icon } from "@/components/ui/icon";
import { loadOnboardingProfile, loadWorkspaceSession } from "@/lib/workspace/session";
import { membershipRoleLabel } from "@/lib/workspace/types";

export default async function ProfilePage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;
  const loaded = await loadOnboardingProfile();
  const profile = loaded.ok ? loaded.profile : membership.profile;
  const name = profile?.name?.trim() || session.user.email.split("@")[0];

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Profile</h1>
          <p>How you appear in {membership.organization.name} and on meeting participant records.</p>
        </div>
        <Link className="primary-button link-button" href="/profile/edit">
          <Icon name="edit" size={17} />
          Edit profile
        </Link>
      </header>

      <ProfileSettingsNav />

      {!loaded.ok && (
        <p className="form-error" role="alert">
          {loaded.message} Showing your session profile instead.
        </p>
      )}

      <section className="panel profile-card" aria-labelledby="profile-card-title">
        <div className="profile-card-head">
          <Avatar
            email={profile?.organization_email || session.user.email}
            name={profile?.name ?? ""}
            size="xl"
            src={profile?.avatar_url}
          />
          <div className="profile-card-copy">
            <h2 id="profile-card-title">{name}</h2>
            <p>{profile?.company_name || membership.organization.name}</p>
            <div className="profile-pill-row">
              <span className="status-pill is-info">{membershipRoleLabel(membership.role)}</span>
              <span
                className={`status-pill${
                  profile?.status === "COMPLETE" ? " is-positive" : ""
                }`}
              >
                {profile?.status === "COMPLETE" ? "Profile complete" : "Profile incomplete"}
              </span>
            </div>
          </div>
        </div>

        <dl className="profile-detail-grid">
          <div>
            <dt>Full name</dt>
            <dd>{profile?.name || "Not provided"}</dd>
          </div>
          <div>
            <dt>Company name</dt>
            <dd>{profile?.company_name || "Not provided"}</dd>
          </div>
          <div>
            <dt>Organization email</dt>
            <dd>{profile?.organization_email || session.user.email}</dd>
          </div>
          <div>
            <dt>Workspace</dt>
            <dd>{membership.organization.name}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{membershipRoleLabel(membership.role)}</dd>
          </div>
          <div>
            <dt>Terms accepted</dt>
            <dd>{formatProfileDate(profile?.terms_accepted_at)}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}

function formatProfileDate(value: string | null | undefined): string {
  if (!value) return "Not accepted";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recorded";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}
