"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/team/members", label: "Members" },
  { href: "/team/groups", label: "Groups" },
  { href: "/team/invitations", label: "Invitations" },
];

export function TeamTabs() {
  const pathname = usePathname();
  const inviteActive = pathname === "/team/invite" || pathname.startsWith("/team/invite/");

  return (
    <nav className="team-tabs" aria-label="Team management sections">
      {tabs.map((tab) => {
        const isInvitations = tab.href === "/team/invitations";
        const active =
          pathname === tab.href ||
          pathname.startsWith(`${tab.href}/`) ||
          (isInvitations && inviteActive);
        return (
          <Link
            key={tab.href}
            className={`team-tab${active ? " is-active" : ""}`}
            href={tab.href}
            aria-current={active ? "page" : undefined}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
