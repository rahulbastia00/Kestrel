"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import { switchOrganization } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/types";
import { isMembershipComplete, type Membership } from "@/lib/workspace/types";

export function WorkspaceSwitcher({
  memberships,
  currentOrganizationId,
}: {
  memberships: Membership[];
  currentOrganizationId: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleChange(organizationId: string) {
    if (!organizationId || organizationId === currentOrganizationId || pending) return;
    setPending(true);
    setError("");
    const result = await switchOrganization(organizationId);
    if (!result.ok) {
      setPending(false);
      setError(apiErrorMessage(result.body, "We couldn't switch workspaces. Try again."));
      return;
    }
    const next = memberships.find((item) => item.organization.id === organizationId);
    router.push(next && isMembershipComplete(next) ? "/workspace" : "/onboarding");
    router.refresh();
    setPending(false);
  }

  return (
    <div className="field">
      <label htmlFor="workspace-settings-switcher">Active workspace</label>
      <div className="select-wrap">
        <select
          id="workspace-settings-switcher"
          value={currentOrganizationId}
          onChange={(event) => void handleChange(event.target.value)}
          disabled={pending || memberships.length < 2}
        >
          {memberships.map((membership) => (
            <option key={membership.organization.id} value={membership.organization.id}>
              {membership.organization.name}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={16} />
      </div>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
      <span className="field-hint">
        {memberships.length < 2
          ? "You belong to one workspace. Additional workspaces appear here when available."
          : "Switching workspaces changes the organization scoped to this session."}
      </span>
    </div>
  );
}
