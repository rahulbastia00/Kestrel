"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Crumb = { label: string; href?: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function titleCase(segment: string): string {
  return segment
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function breadcrumbsForPath(pathname: string): Crumb[] {
  if (pathname === "/workspace" || pathname === "/") {
    return [{ label: "Dashboard" }];
  }
  const segments = pathname.split("/").filter(Boolean);

  if (segments[0] === "members" || (segments[0] === "team" && segments[1] === "members")) {
    const memberId = segments[0] === "members" ? segments[1] : segments[2];
    if (memberId && UUID_PATTERN.test(memberId)) {
      return [
        { label: "Team Management", href: "/team/members" },
        { label: "Members", href: "/team/members" },
        { label: "Member Details" },
      ];
    }
    return [
      { label: "Team Management", href: "/team/members" },
      { label: "Members" },
    ];
  }
  if (segments[0] === "groups" || (segments[0] === "team" && segments[1] === "groups")) {
    const groupId = segments[0] === "groups" ? segments[1] : segments[2];
    if (groupId && UUID_PATTERN.test(groupId)) {
      return [
        { label: "Team Management", href: "/team/members" },
        { label: "Groups", href: "/team/groups" },
        { label: "Group Details" },
      ];
    }
    return [
      { label: "Team Management", href: "/team/members" },
      { label: "Groups" },
    ];
  }
  if (segments[0] === "invites" || (segments[0] === "team" && segments[1] === "invitations")) {
    return [
      { label: "Team Management", href: "/team/members" },
      { label: "Invitations" },
    ];
  }
  if (segments[0] === "team" && segments[1] === "invite") {
    return [
      { label: "Team Management", href: "/team/members" },
      { label: "Invitations", href: "/team/invitations" },
      { label: "Invite Members" },
    ];
  }
  if (segments[0] === "team" && segments.length === 1) {
    return [
      { label: "Team Management", href: "/team/members" },
      { label: "Members" },
    ];
  }
  if (segments[0] === "calendar") return [{ label: "Calendar" }];
  if (segments[0] === "meetings") {
    const rest = segments.slice(1);
    if (rest.length === 0) {
      return [{ label: "Meetings" }];
    }
    if (rest[0] === "new") {
      return [
        { label: "Meetings", href: "/meetings" },
        { label: "Schedule Meeting" },
      ];
    }
    return [
      { label: "Meetings", href: "/meetings" },
      { label: "Meeting Details" },
    ];
  }
  if (segments[0] === "profile") {
    if (segments[1] === "edit") {
      return [
        { label: "Profile", href: "/profile" },
        { label: "Edit Profile" },
      ];
    }
    return [{ label: "Profile" }];
  }
  if (segments[0] === "settings") {
    if (segments[1] === "account") {
      if (segments[2] === "email") {
        return [
          { label: "Account Settings", href: "/settings/account" },
          { label: "Change Email" },
        ];
      }
      return [{ label: "Account Settings" }];
    }
    if (segments[1] === "workspace") return [{ label: "Workspace Settings" }];
    return [{ label: "Settings" }];
  }
  if (segments[0] === "onboarding") return [{ label: "Profile Setup" }];

  return segments.map((segment, index) => ({
    label: UUID_PATTERN.test(segment) ? titleCase(segments[index - 1] ?? "Details") : titleCase(segment),
    href: index < segments.length - 1 ? `/${segments.slice(0, index + 1).join("/")}` : undefined,
  }));
}

export function AppHeader({
  organizationName,
  onOpenMobileNav,
}: {
  organizationName: string;
  onOpenMobileNav?: () => void;
}) {
  const pathname = usePathname();
  const crumbs = breadcrumbsForPath(pathname);

  return (
    <header className="app-header">
      <div className="app-header-left">
        {onOpenMobileNav && (
          <button
            className="icon-button app-header-menu"
            onClick={onOpenMobileNav}
            type="button"
            aria-label="Open navigation"
          >
            <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
              <path
                d="M4 7h16M4 12h16M4 17h16"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="1.8"
              />
            </svg>
          </button>
        )}
        <nav aria-label="Breadcrumb">
          <ol className="breadcrumb-list">
            {crumbs.map((crumb, index) => {
              const current = index === crumbs.length - 1;
              return (
                <li key={`${crumb.label}-${index}`}>
                  {crumb.href && !current ? (
                    <Link href={crumb.href}>{crumb.label}</Link>
                  ) : (
                    <span aria-current={current ? "page" : undefined}>{crumb.label}</span>
                  )}
                  {!current && (
                    <span className="breadcrumb-separator" aria-hidden="true">
                      /
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
      <span className="app-header-org" title={`Current organization: ${organizationName}`}>
        {organizationName}
      </span>
    </header>
  );
}
