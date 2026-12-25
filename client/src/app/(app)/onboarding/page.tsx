import { redirect } from "next/navigation";

import { ComposioIntegrations } from "@/components/app/composio-integrations";
import { OnboardingForm } from "@/components/app/onboarding-form";
import { Icon } from "@/components/ui/icon";
import { serverLoadIntegrations } from "@/lib/integrations/server";
import { loadOnboardingProfile, loadWorkspaceSession } from "@/lib/workspace/session";

export default async function OnboardingPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");
  const membership = session.selectedMembership;
  if (!membership) return null;

  const loaded = await loadOnboardingProfile();
  const initialProfile = loaded.ok ? loaded.profile : membership.profile;
  const complete = initialProfile?.status === "COMPLETE";
  const canManage = membership.role === "SUPER_ADMIN";
  const integrations = canManage ? await serverLoadIntegrations() : null;
  const integrationConnections = integrations?.ok ? integrations.connections : [];
  const integrationError = integrations && !integrations.ok ? integrations.message : "";

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>{complete ? "Profile settings" : "Set up your workspace"}</h1>
          <p>
            {complete
              ? `Update how you appear in ${membership.organization.name}.`
              : `Add your details to activate ${membership.organization.name}.`}
          </p>
        </div>
      </header>

      <div className="onboarding-layout">
        <OnboardingForm
          initialProfile={initialProfile}
          organizationName={membership.organization.name}
        />

        <aside className="panel panel-blue onboarding-aside" aria-labelledby="setup-notes-title">
          <h2 id="setup-notes-title">What completes setup</h2>
          <ul className="check-list">
            <li>
              <span className="check-mark"><Icon name="check" size={14} /></span>
              Verified email address
            </li>
            <li>
              <span className="check-mark"><Icon name="check" size={14} /></span>
              Your name and company name
            </li>
            <li>
              <span className="check-mark"><Icon name="check" size={14} /></span>
              Accepted organization terms
            </li>
          </ul>
          <p className="aside-note">
            The server records the terms timestamp and marks the profile complete. You can return
            here at any time to change your details.
          </p>
          {!loaded.ok && (
            <p className="inline-error" role="alert">
              {loaded.message}
            </p>
          )}
        </aside>
      </div>

      <section
        className="panel integration-section"
        aria-labelledby="onboarding-integrations-title"
      >
        <div className="section-heading">
          <div>
            <h2 id="onboarding-integrations-title">Connect GitHub and Jira</h2>
            <p>
              Optional: authorize developer tools through Composio OAuth now, or return from
              Workspace settings later.
            </p>
          </div>
        </div>
        <ComposioIntegrations
          initialConnections={integrationConnections}
          initialError={integrationError}
          canManage={canManage}
        />
      </section>
    </>
  );
}
