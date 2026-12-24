"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { LogoutButton } from "@/components/auth/logout-button";
import { Avatar } from "@/components/app/avatar";
import { Icon } from "@/components/ui/icon";
import type { Membership, WorkspaceSession } from "@/lib/workspace/types";

export function ProfileMenu({
  session,
  membership,
}: {
  session: WorkspaceSession;
  membership: Membership;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const name = membership.profile?.name?.trim() || session.user.email.split("@")[0] || "Account";

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div className="profile-menu-root" ref={rootRef}>
      <button
        className="profile-menu-trigger"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Avatar
          email={session.user.email}
          name={membership.profile?.name ?? ""}
          size="md"
          src={membership.profile?.avatar_url}
        />
        <span className="account-copy">
          <strong>{name}</strong>
          <span>{session.user.email}</span>
        </span>
        <Icon className="profile-menu-chevron" name="chevron-down" size={16} />
      </button>

      {open && (
        <div className="profile-menu-panel" role="menu" aria-label="Account menu">
          <div className="profile-menu-heading">
            <strong>{name}</strong>
            <span>{session.user.email}</span>
          </div>
          <Link
            className="profile-menu-item"
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <Icon name="user" size={18} />
            View profile
          </Link>
          <Link
            className="profile-menu-item"
            href="/profile/edit"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <Icon name="edit" size={18} />
            Edit profile
          </Link>
          <Link
            className="profile-menu-item"
            href="/settings/account"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <Icon name="settings" size={18} />
            Account settings
          </Link>
          <button
            className="profile-menu-item profile-menu-disabled"
            type="button"
            role="menuitem"
            aria-disabled="true"
            disabled
            title="Changing your login email requires backend support that is not yet available."
          >
            <Icon name="mail" size={18} />
            <span>
              Change email
              <small>Not available yet</small>
            </span>
          </button>
          <div className="profile-menu-divider" role="separator" />
          <LogoutButton
            className="profile-menu-item profile-menu-signout"
            label="Log out"
            role="menuitem"
          />
        </div>
      )}
    </div>
  );
}
