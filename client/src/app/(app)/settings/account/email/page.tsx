import { redirect } from "next/navigation";

import { ChangeEmailForm } from "@/components/app/change-email-form";
import { ProfileSettingsNav } from "@/components/app/profile-settings-nav";
import { Icon } from "@/components/ui/icon";
import { loadWorkspaceSession } from "@/lib/workspace/session";

export default async function ChangeEmailPage() {
  const session = await loadWorkspaceSession();
  if (!session) redirect("/login");

  return (
    <>
      <header className="page-header">
        <div className="page-title">
          <h1>Change email</h1>
          <p>Verify a new login email with a six-digit code sent to that address.</p>
        </div>
      </header>

      <ProfileSettingsNav />

      <div className="settings-grid">
        <section className="panel settings-card" aria-labelledby="change-email-title">
          <div className="section-heading">
            <div>
              <h2 id="change-email-title">Login email</h2>
              <p>Your email identifies your account across every organization you belong to.</p>
            </div>
          </div>
          <ChangeEmailForm currentEmail={session.user.email} />
        </section>

        <aside className="panel panel-blue settings-card" aria-labelledby="change-email-notes-title">
          <h2 id="change-email-notes-title">What happens next</h2>
          <ul className="check-list">
            <li>
              <span className="check-mark">
                <Icon name="check" size={14} />
              </span>
              A six-digit code is sent to the new address and expires in 10 minutes.
            </li>
            <li>
              <span className="check-mark">
                <Icon name="check" size={14} />
              </span>
              Your login email changes only after the code is confirmed.
            </li>
            <li>
              <span className="check-mark">
                <Icon name="check" size={14} />
              </span>
              Confirming signs out every session, so you sign in again with the new email.
            </li>
          </ul>
        </aside>
      </div>
    </>
  );
}
