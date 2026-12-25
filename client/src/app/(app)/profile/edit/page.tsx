import Link from "next/link";
import { redirect } from "next/navigation";

import { OnboardingForm } from "@/components/app/onboarding-form";
import { ProfileSettingsNav } from "@/components/app/profile-settings-nav";
import { Icon } from "@/components/ui/icon";
import { loadOnboardingProfile, loadWorkspaceSession } from "@/lib/workspace/session";

export default async function EditProfilePage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;

  const loaded = await loadOnboardingProfile();
  const profile = loaded.ok ? loaded.profile : membership.profile;

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Edit profile</h1>
          <p>Update your name, company name, or optional profile image for {membership.organization.name}.</p>
        </div>
        <Link className="secondary-button link-button" href="/profile">
          Back to profile
        </Link>
      </header>

      <ProfileSettingsNav />

      {!loaded.ok && (
        <p className="form-error" role="alert">
          {loaded.message} Saving will retry against the workspace service.
        </p>
      )}

      <div className="onboarding-layout">
        <OnboardingForm
          initialProfile={profile}
          organizationName={membership.organization.name}
          redirectTo="/profile"
        />
        <aside className="panel panel-blue onboarding-aside" aria-labelledby="edit-notes-title">
          <h2 id="edit-notes-title">Profile details</h2>
          <ul className="check-list">
            <li>
              <span className="check-mark"><Icon name="check" size={14} /></span>
              Your name and company name appear in this workspace.
            </li>
            <li>
              <span className="check-mark"><Icon name="check" size={14} /></span>
              A profile image is optional and can be removed at any time.
            </li>
            <li>
              <span className="check-mark"><Icon name="check" size={14} /></span>
              Changes apply only inside the selected organization.
            </li>
          </ul>
          <p className="aside-note">
            Your login email is managed separately under Account Settings. Use Change email to
            verify a new address with a six-digit code.
          </p>
        </aside>
      </div>
    </>
  );
}
