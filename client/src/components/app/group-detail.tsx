"use client";

import Link from "next/link";
import { useMemo } from "react";

import { ManagementError, ManagementLoading } from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import { formatDate, formatGroupStatus, formatRole } from "@/lib/organization/format";
import { useTeamDirectory } from "@/lib/organization/use-team-directory";

export function GroupDetail({
  groupId,
  organizationName,
}: {
  groupId: string;
  organizationName: string;
}) {
  const directory = useTeamDirectory();

  const group = useMemo(
    () => (directory.groups ?? []).find((item) => item.id === groupId) ?? null,
    [directory.groups, groupId],
  );

  const members = useMemo(
    () =>
      (directory.memberships ?? []).filter((membership) =>
        membership.groupIds.includes(groupId),
      ),
    [directory.memberships, groupId],
  );

  if (directory.loading && !directory.groups) {
    return (
      <section className="panel">
        <ManagementLoading label="Loading group details…" />
      </section>
    );
  }

  if (directory.error) {
    return (
      <section className="panel">
        <ManagementError
          status={directory.error.status}
          message={directory.error.message}
          onRetry={directory.reload}
        />
      </section>
    );
  }

  if (!group) {
    return (
      <section className="panel resource-error" role="alert">
        <span className="resource-error-icon" aria-hidden="true">
          <Icon name="alert" size={20} />
        </span>
        <div>
          <h3>Group not found</h3>
          <p>That group isn&apos;t part of this organization or is no longer listed.</p>
          <Link className="secondary-button link-button" href="/team/groups">
            Back to groups
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="management-stack">
      <section className="panel" aria-labelledby="group-detail-title">
        <div className="member-detail-head">
          <div className="member-detail-identity">
            <span className="mini-avatar detail-avatar" aria-hidden="true">
              {group.name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <span
                className={`status-pill${
                  group.status === "ACTIVE" ? " is-positive" : ""
                }`}
              >
                {formatGroupStatus(group.status)}
              </span>
              <h2 id="group-detail-title">{group.name}</h2>
              <p>Group in {organizationName}.</p>
            </div>
          </div>
          <div className="meeting-detail-actions">
            <Link className="secondary-button link-button" href="/team/groups">
              Back to groups
            </Link>
          </div>
        </div>
        <div className="capability-note">
          <Icon name="info" size={18} />
          <div>
            <strong>Read-only group record</strong>
            <p>
              The backend currently exposes group list and create endpoints only. Rename,
              archive, delete, and member add/remove actions are intentionally omitted.
            </p>
          </div>
        </div>
      </section>

      <div className="meeting-detail-grid">
        <section className="panel" aria-labelledby="group-fields-title">
          <h2 id="group-fields-title" className="panel-title">
            Group details
          </h2>
          <dl className="status-list">
            <div>
              <dt>Name</dt>
              <dd>{group.name}</dd>
            </div>
            <div>
              <dt>Organization</dt>
              <dd>{organizationName}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{formatGroupStatus(group.status)}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(group.createdAt)}</dd>
            </div>
            <div>
              <dt>Group ID</dt>
              <dd>
                <code>{group.id}</code>
              </dd>
            </div>
          </dl>
        </section>

        <section className="panel" aria-labelledby="group-members-title">
          <div className="section-heading">
            <div>
              <h2 id="group-members-title">Members</h2>
              <p>Memberships currently assigned to this group.</p>
            </div>
            <span className="count-badge">{members.length} total</span>
          </div>
          {members.length === 0 ? (
            <div className="empty-inline">
              <Icon name="users" size={20} />
              <div>
                <strong>No members assigned</strong>
                <p>No organization membership currently references this group.</p>
              </div>
            </div>
          ) : (
            <ul className="participant-list">
              {members.map((member) => (
                <li key={member.id}>
                  <span className="mini-avatar" aria-hidden="true">
                    {member.email.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <strong>
                      <Link className="meeting-link" href={`/team/members/${member.id}`}>
                        {member.email}
                      </Link>
                    </strong>
                    <span>
                      {formatRole(member.role)} ·{" "}
                      {member.status === "ACTIVE" ? "Active" : "Suspended"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="panel-note">
            This list is derived from organization membership group IDs; there is no separate
            group-members endpoint.
          </p>
        </section>
      </div>
    </div>
  );
}
