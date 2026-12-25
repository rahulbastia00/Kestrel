"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { AppHeader } from "@/components/app/app-header";
import { ProfileMenu } from "@/components/app/profile-menu";
import { Icon, type IconName } from "@/components/ui/icon";
import type { Membership, WorkspaceSession } from "@/lib/workspace/types";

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
  {
    href: "/settings/workspace",
    label: "Workspace settings",
    icon: "settings",
    match: ["/settings/workspace"],
  },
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
  const [mobileOpenAtPath, setMobileOpenAtPath] = useState<string | null>(null);
  const mobileOpen = mobileOpenAtPath === pathname;
  const setMobileOpen = (open: boolean) => setMobileOpenAtPath(open ? pathname : null);
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const expanded = pinned || hovered;

  return (
    <div className={`app-frame${pinned ? " is-pinned" : ""}`}>
      <aside
        className={`app-sidebar${mobileOpen ? " is-open" : ""}`}
        aria-label="Workspace navigation"
        data-pinned={pinned ? "true" : "false"}
        data-hovered={hovered ? "true" : "false"}
        data-expanded={expanded ? "true" : "false"}
        onPointerEnter={() => {
          if (!pinned) setHovered(true);
        }}
        onPointerLeave={() => setHovered(false)}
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

          <nav className="sidebar-nav" aria-label="Primary">
            {navigation.map((item) => {
              const active = item.match.some(
                (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
              );
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(event) => {
                    event.currentTarget.blur();
                    setHovered(false);
                    setMobileOpen(false);
                  }}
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
