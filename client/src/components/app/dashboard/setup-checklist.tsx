import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import type { Membership, SessionUser } from "@/lib/workspace/types";

type ChecklistItem = {
  key: string;
  label: string;
  description: string;
  done: boolean;
  href: string;
  action: string;
};

export function SetupChecklist({
  user,
  membership,
}: {
  user: SessionUser;
  membership: Membership;
}) {
  const profile = membership.profile;
  const items: ChecklistItem[] = [
    {
      key: "email",
      label: "Verify your email address",
      description: "Required before you can sign in and collaborate.",
      done: Boolean(user.email_verified_at),
      href: "/settings/account",
      action: "Review account",
    },
    {
      key: "profile",
      label: "Add your name and company name",
      description: "Shown on your organization profile and meeting records.",
      done: Boolean(profile?.name.trim() && profile?.company_name.trim()),
      href: "/profile/edit",
      action: "Edit profile",
    },
    {
      key: "terms",
      label: "Accept the organization terms",
      description: "The server records your acceptance timestamp.",
      done: Boolean(profile?.terms_accepted_at),
      href: "/profile/edit",
      action: "Review terms",
    },
  ];

  const remaining = items.filter((item) => !item.done);
  if (remaining.length === 0) return null;

  return (
    <section className="panel setup-checklist" aria-labelledby="setup-checklist-title">
      <div className="section-heading">
        <div>
          <h2 id="setup-checklist-title">Finish workspace setup</h2>
          <p>
            {remaining.length} of {items.length} required steps remain. A profile picture is
            optional and not part of setup.
          </p>
        </div>
        <span className="count-badge">{remaining.length} remaining</span>
      </div>
      <ul className="setup-checklist-list">
        {items.map((item) => (
          <li className={item.done ? "is-done" : undefined} key={item.key}>
            <span className="checklist-mark" aria-hidden="true">
              {item.done ? <Icon name="check" size={14} /> : <span />}
            </span>
            <div>
              <strong>
                {item.label}
                <span className="sr-only">{item.done ? " — complete" : " — incomplete"}</span>
              </strong>
              <p>{item.description}</p>
            </div>
            {!item.done && (
              <Link className="text-link-arrow" href={item.href}>
                {item.action}
                <Icon name="arrow-right" size={16} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
