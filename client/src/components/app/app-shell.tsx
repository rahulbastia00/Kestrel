"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { AppHeader } from "@/components/app/app-header";
import { ProfileMenu } from "@/components/app/profile-menu";
import { Icon, type IconName } from "@/components/ui/icon";
import { switchOrganization } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/types";
import {
  isMembershipComplete,
  membershipRoleLabel,
  type Membership,
  type WorkspaceSession,
} from "@/lib/workspace/types";

type NavItem = { href: string; label: string; icon: IconName; match: string[] };

const navigation: NavItem[] = [
  { href: "/workspace", label: "Dashboard", icon: "dashboard", match: ["/workspace"] },
  {
    href: "/team/members",
    label: "Team Management",
    icon: "users",
    match: ["/team", "/members", "/groups", "/invites"],
  },
  { href: "/calendar", label: "Calendar", icon: "calendar", match: ["/calendar"] },
  { href: "/meetings", label: "Meetings", icon: "video", match: ["/meetings"] },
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
  const [mobileOpenAtPath, setMobileOpenAtPath] = useState<string | null>(null);
  const mobileOpen = mobileOpenAtPath === pathname;
  const setMobileOpen = (open: boolean) => setMobileOpenAtPath(open ? pathname : null);
  const [pinned, setPinned] = useState(false);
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
    const destination =
      nextMembership && isMembershipComplete(nextMembership) ? "/workspace" : "/onboarding";
    router.push(destination);
    router.refresh();
    setSwitching(false);
  }

  return (
    <div className="app-frame">
      <aside
        className={`app-sidebar${mobileOpen ? " is-open" : ""}`}
        aria-label="Workspace navigation"
        data-pinned={pinned ? "true" : "false"}
      >
        <div className="sidebar-inner">
          <div className="sidebar-top">
            <Link className="wordmark sidebar-wordmark" href="/workspace">
              <span className="wordmark-full">
                kestrel<span aria-hidden="true">.</span>
              </span>
              <span className="wordmark-mark" aria-hidden="true">
                k<span>.</span>
              </span>
            </Link>
            <button
              className="icon-button sidebar-toggle"
              type="button"
              onClick={() => setPinned((value) => !value)}
              aria-label={pinned ? "Collapse navigation" : "Pin navigation open"}
              aria-expanded={pinned}
              title={pinned ? "Collapse navigation" : "Pin navigation open"}
            >
              <Icon name="panel-left" size={18} />
            </button>
            <button
              className="icon-button sidebar-close"
              onClick={() => setMobileOpen(false)}
              type="button"
              aria-label="Close navigation"
            >
              <Icon name="close" />
            </button>
          </div>

          <div className="workspace-switcher">
            <span className="workspace-avatar" aria-hidden="true">
              {membership.organization.name.trim().slice(0, 1).toUpperCase()}
            </span>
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
              const active = item.match.some(
                (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
              );
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`nav-link${active ? " is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  title={item.label}
                >
                  <Icon name={item.icon} />
                  <span className="nav-label">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="sidebar-account">
            <ProfileMenu membership={membership} session={session} />
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <button
          className="app-backdrop"
          onClick={() => setMobileOpen(false)}
          type="button"
          aria-label="Close navigation"
        />
      )}

      <div className="app-column">
        <AppHeader
          organizationName={membership.organization.name}
          onOpenMobileNav={() => setMobileOpen(true)}
        />
        <main className="app-main">
          <div className="app-content">{children}</div>
        </main>
      </div>
    </div>
  );
}
