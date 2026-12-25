"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/profile", label: "View profile" },
  { href: "/profile/edit", label: "Edit profile" },
  { href: "/settings/account", label: "Account settings" },
  { href: "/settings/account/email", label: "Change email" },
];

export function ProfileSettingsNav() {
  const pathname = usePathname();

  return (
    <nav className="profile-settings-nav" aria-label="Profile and account settings">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`profile-settings-tab${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
