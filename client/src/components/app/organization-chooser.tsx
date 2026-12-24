"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { LogoutButton } from "@/components/auth/logout-button";
import { Icon } from "@/components/ui/icon";
import { switchOrganization } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/types";
import {
  isMembershipComplete,
  membershipRoleLabel,
  type WorkspaceSession,
} from "@/lib/workspace/types";

export function OrganizationChooser({ session }: { session: WorkspaceSession }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function choose(organizationId: string, complete: boolean) {
    if (pendingId) return;
    setPendingId(organizationId);
    setError("");
    const result = await switchOrganization(organizationId);
    if (!result.ok) {
      setPendingId(null);
      setError(apiErrorMessage(result.body, "We couldn't open that workspace. Try again."));
      return;
    }
    router.push(complete ? "/workspace" : "/onboarding");
    router.refresh();
  }

  return (
    <main className="auth-page chooser-page">
      <header className="auth-brand">
        <Link className="wordmark" href="/login">
          kestrel<span aria-hidden="true">.</span>
        </Link>
        <span className="brand-note">Choose a workspace</span>
      </header>
      <section className="auth-panel chooser-panel" aria-labelledby="chooser-title">
        <div className="auth-heading">
          <h1 id="chooser-title">Choose a workspace</h1>
          <p>
            You belong to more than one organization. Pick the one you want to work in.
          </p>
        </div>
        <div className="chooser-list">
          {session.memberships.map((membership) => {
            const pending = pendingId === membership.organization.id;
            return (
              <button
                key={membership.organization.id}
                className="chooser-option"
                disabled={pendingId !== null}
                aria-busy={pending}
                onClick={() =>
                  choose(
                    membership.organization.id,
                    isMembershipComplete(membership),
                  )
                }
                type="button"
              >
                <span className="chooser-initial" aria-hidden="true">
                  {membership.organization.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="chooser-copy">
                  <strong>{membership.organization.name}</strong>
                  <span>
                    {membershipRoleLabel(membership.role)} ·{" "}
                    {membership.organization.status === "ACTIVE" ? "Active" : "Setup pending"}
                  </span>
                </span>
                {pending ? (
                  <span className="chooser-pending">Opening…</span>
                ) : (
                  <Icon name="arrow-right" size={18} />
                )}
              </button>
            );
          })}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <p className="chooser-account">Signed in as {session.user.email}</p>
        <div className="chooser-signout">
          <span>Wrong account?</span>
          <LogoutButton className="text-button" />
        </div>
      </section>
      <footer className="page-footer">
        <span>© {new Date().getFullYear()} Kestrel</span>
        <span>Organization-scoped access</span>
      </footer>
    </main>
  );
}
