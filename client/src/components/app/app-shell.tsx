"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { LogoutButton } from "@/components/auth/logout-button";
import { Icon, type IconName } from "@/components/ui/icon";
import { switchOrganization } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/types";
import {
  isMembershipComplete,
  membershipRoleLabel,
  type Membership,
  type WorkspaceSession,
} from "@/lib/workspace/types";

type NavItem = { href: string; label: string; icon: IconName };

const navigation: NavItem[] = [
  { href: "/workspace", label: "Dashboard", icon: "dashboard" },
  { href: "/members", label: "Members", icon: "users" },
  { href: "/groups", label: "Groups", icon: "groups" },
  { href: "/invites", label: "Invitations", icon: "mail" },
  { href: "/onboarding", label: "Profile setup", icon: "profile" },
];

export function AppShell({
  session,
  membership,
  children,
}: {
  session: WorkspaceSession;
  membership: Membership;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [openAtPath, setOpenAtPath] = useState<string | null>(null);
  const menuOpen = openAtPath === pathname;
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState("");

  async function handleOrganizationChange(organizationId: string) {
    if (!organizationId || organizationId === membership.organization.id || switching) return;
    setSwitching(true);
    setSwitchError("");
    const result = await switchOrganization(organizationId);
    if (!result.ok) {
      setSwitching(false);
      setSwitchError(apiErrorMessage(result.body, "We couldn't switch workspaces. Try again."));
      return;
    }
    const nextMembership = session.memberships.find(
      (item) => item.organization.id === organizationId,
    );
    const destination = nextMembership && isMembershipComplete(nextMembership)
      ? "/workspace"
      : "/onboarding";
    router.push(destination);
    router.refresh();
    setSwitching(false);
  }

  const initials = (membership.profile?.name || session.user.email)
    .trim()
    .slice(0, 1)
    .toUpperCase();

  return (
    <div className="app-frame">
      <aside className={`app-sidebar${menuOpen ? " is-open" : ""}`} aria-label="Workspace navigation">
        <div className="sidebar-top">
          <Link className="wordmark" href="/workspace" onClick={() => setOpenAtPath(null)}>
            kestrel<span aria-hidden="true">.</span>
          </Link>
          <button
            className="icon-button sidebar-close"
            onClick={() => setOpenAtPath(null)}
            type="button"
            aria-label="Close navigation"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="workspace-switcher">
          <label htmlFor="workspace-select">Organization</label>
          <div className="select-wrap">
            <select
              id="workspace-select"
              value={membership.organization.id}
              onChange={(event) => handleOrganizationChange(event.target.value)}
              disabled={switching || session.memberships.length < 2}
            >
              {session.memberships.map((item) => (
                <option key={item.organization.id} value={item.organization.id}>
                  {item.organization.name}
                </option>
              ))}
            </select>
            <Icon name="chevron-down" size={16} />
          </div>
          <div className="workspace-meta">
            <span>{membershipRoleLabel(membership.role)}</span>
            <span aria-hidden="true">·</span>
            <span>{membership.organization.status === "ACTIVE" ? "Active" : "Setup pending"}</span>
          </div>
          {switchError && (
            <p className="inline-error" role="alert">
              {switchError}
            </p>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Primary">
          {navigation.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpenAtPath(null)}
                className={`nav-link${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-account">
          <div className="account-row">
            <span className="avatar" aria-hidden="true">
              {initials}
            </span>
            <div className="account-copy">
              <strong>{membership.profile?.name?.trim() || session.user.email.split("@")[0]}</strong>
              <span>{session.user.email}</span>
            </div>
          </div>
          <LogoutButton className="sidebar-signout" />
        </div>
      </aside>

      {menuOpen && (
        <button
          className="app-backdrop"
          onClick={() => setOpenAtPath(null)}
          type="button"
          aria-label="Close navigation"
        />
      )}

      <div className="app-column">
        <header className="mobile-bar">
          <Link className="wordmark" href="/workspace">
            kestrel<span aria-hidden="true">.</span>
          </Link>
          <button
            className="icon-button"
            onClick={() => setOpenAtPath(pathname)}
            type="button"
            aria-label="Open navigation"
            aria-expanded={menuOpen}
          >
            <Icon name="menu" />
          </button>
        </header>
        <main className="app-main">
          <div className="app-content">{children}</div>
        </main>
      </div>
    </div>
  );
}
