import Link from "next/link";
import { redirect } from "next/navigation";

import { ProfileSettingsNav } from "@/components/app/profile-settings-nav";
import { Icon } from "@/components/ui/icon";
import { loadWorkspaceSession } from "@/lib/workspace/session";
import { membershipRoleLabel } from "@/lib/workspace/types";

export default async function AccountSettingsPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Account settings</h1>
          <p>Manage your account identity and review workspace access for this session.</p>
        </div>
      </header>

      <ProfileSettingsNav />

      <div className="settings-grid">
        <section className="panel settings-card" aria-labelledby="account-identity-title">
          <div className="section-heading">
            <div>
              <h2 id="account-identity-title">Login email</h2>
              <p>Your email identifies your account across every organization you belong to.</p>
            </div>
            <span className="status-pill">
              {session.user.email_verified_at ? "Verified" : "Verification pending"}
            </span>
          </div>
          <div className="account-email-display">
            <Icon name="mail" size={19} />
            <strong>{session.user.email}</strong>
          </div>
          <p className="form-context-note">
            Changing your login email requires a six-digit code sent to the new address. All
            sessions are invalidated after confirmation.
          </p>
          <div className="form-actions">
            <Link className="primary-button link-button" href="/settings/account/email">
              <Icon name="mail" size={17} />
              Change email
            </Link>
            <Link className="secondary-button link-button" href="/profile">
              View profile
            </Link>
            <Link className="secondary-button link-button" href="/profile/edit">
              Edit profile
            </Link>
          </div>
        </section>

        <aside className="panel settings-card" aria-labelledby="session-workspace-title">
          <h2 id="session-workspace-title">Current workspace</h2>
          <dl className="profile-detail-grid profile-detail-single">
            <div>
              <dt>Organization</dt>
              <dd>{membership.organization.name}</dd>
            </div>
            <div>
              <dt>Your role</dt>
              <dd>{membershipRoleLabel(membership.role)}</dd>
            </div>
            <div>
              <dt>Workspace status</dt>
              <dd>{membership.organization.status === "ACTIVE" ? "Active" : "Setup pending"}</dd>
            </div>
            <div>
              <dt>Memberships</dt>
              <dd>{session.memberships.length}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}
