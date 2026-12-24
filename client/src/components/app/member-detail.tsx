"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { ManagementError, ManagementLoading } from "@/components/app/management-ui";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import { changeMembershipRole } from "@/lib/organization/api";
import { formatDate, formatRole } from "@/lib/organization/format";
import type { MembershipRecord, OrganizationRole } from "@/lib/organization/types";
import { useTeamDirectory } from "@/lib/organization/use-team-directory";

type PendingRoleChange = {
  member: MembershipRecord;
  nextRole: OrganizationRole;
};

export function MemberDetail({
  membershipId,
  currentMembershipId,
  canManage,
  organizationName,
}: {
  membershipId: string;
  currentMembershipId: string;
  canManage: boolean;
  organizationName: string;
}) {
  const router = useRouter();
  const directory = useTeamDirectory();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmRole, setConfirmRole] = useState<PendingRoleChange | null>(null);

  const groupNameById = useMemo(
    () => new Map((directory.groups ?? []).map((group) => [group.id, group.name])),
    [directory.groups],
  );

  const member = useMemo(
    () => (directory.memberships ?? []).find((item) => item.id === membershipId) ?? null,
    [directory.memberships, membershipId],
  );

  async function applyRoleChange() {
    if (!confirmRole) return;
    const { member: target, nextRole } = confirmRole;
    setPendingId(target.id);
    setActionError("");
    setSuccess("");
    const result = await changeMembershipRole(target.id, nextRole);
    setPendingId(null);
    setConfirmRole(null);
    if (!result.ok) {
      setActionError(
        apiErrorMessage(
          result.body,
          "We couldn't change that role. Only an active super admin can change roles.",
        ),
      );
      return;
    }
    setSuccess(`${target.email} is now ${formatRole(result.data.role).toLowerCase()}.`);
    directory.reload();
    if (target.id === currentMembershipId) router.refresh();
  }

  if (directory.loading && !directory.memberships) {
    return (
      <section className="panel">
        <ManagementLoading label="Loading member details…" />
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

  if (!member) {
    return (
      <section className="panel resource-error" role="alert">
        <span className="resource-error-icon" aria-hidden="true">
          <Icon name="alert" size={20} />
        </span>
        <div>
          <h3>Member not found</h3>
          <p>That membership isn&apos;t part of this organization or is no longer listed.</p>
          <Link className="secondary-button link-button" href="/team/members">
            Back to members
          </Link>
        </div>
      </section>
    );
  }

  const isSelf = member.id === currentMembershipId;
  const nextRole: OrganizationRole =
    member.role === "SUPER_ADMIN" ? "MEMBER" : "SUPER_ADMIN";
  const pending = pendingId === member.id;

  return (
    <>
      <div className="management-stack">
        <section className="panel" aria-labelledby="member-detail-title">
          <div className="member-detail-head">
            <div className="member-detail-identity">
              <span className="mini-avatar detail-avatar" aria-hidden="true">
                {member.email.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <div className="meeting-status-row">
                  <span
                    className={`status-pill${
                      member.role === "SUPER_ADMIN" ? " is-info" : ""
                    }`}
                  >
                    {formatRole(member.role)}
                  </span>
                  <span
                    className={`status-pill${
                      member.status === "ACTIVE" ? " is-positive" : " is-danger"
                    }`}
                  >
                    {member.status === "ACTIVE" ? "Active" : "Suspended"}
                  </span>
                  {isSelf && <span className="you-tag">You</span>}
                </div>
                <h2 id="member-detail-title">{member.email}</h2>
                <p>Membership details from the organization directory.</p>
              </div>
            </div>
            <div className="meeting-detail-actions">
              <Link className="secondary-button link-button" href="/team/members">
                Back to members
              </Link>
              {canManage && (
                <button
                  className={`primary-button${nextRole === "MEMBER" ? " danger-button" : ""}`}
                  type="button"
                  disabled={pendingId !== null}
                  aria-busy={pending}
                  onClick={() => {
                    setActionError("");
                    setSuccess("");
                    setConfirmRole({ member, nextRole });
                  }}
                >
                  {pending
                    ? "Updating…"
                    : nextRole === "MEMBER"
                      ? "Make member"
                      : "Make super admin"}
                </button>
              )}
            </div>
          </div>

          {!canManage && (
            <p className="panel-note" role="note">
              Only active super admins can change roles or invite members.
            </p>
          )}
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          {success && (
            <p className="form-success" role="status">
              {success}
            </p>
          )}
        </section>

        <section className="panel" aria-labelledby="member-fields-title">
          <h2 id="member-fields-title" className="panel-title">
            Member details
          </h2>
          <dl className="status-list">
            <div>
              <dt>Email</dt>
              <dd>{member.email}</dd>
            </div>
            <div>
              <dt>Organization</dt>
              <dd>{organizationName}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{formatRole(member.role)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{member.status === "ACTIVE" ? "Active" : "Suspended"}</dd>
            </div>
            <div>
              <dt>Joined</dt>
              <dd>{formatDate(member.createdAt)}</dd>
            </div>
            <div>
              <dt>Membership ID</dt>
              <dd>
                <code>{member.id}</code>
              </dd>
            </div>
          </dl>
        </section>

        <section className="panel" aria-labelledby="member-groups-title">
          <div className="section-heading">
            <div>
              <h2 id="member-groups-title">Group assignments</h2>
              <p>Groups currently assigned to this membership in {organizationName}.</p>
            </div>
            <span className="count-badge">{member.groupIds.length} total</span>
          </div>
          {member.groupIds.length === 0 ? (
            <div className="empty-inline">
              <Icon name="groups" size={20} />
              <div>
                <strong>No groups assigned</strong>
                <p>The backend does not currently expose group member assignment controls.</p>
              </div>
            </div>
          ) : (
            <ul className="participant-list">
              {member.groupIds.map((groupId) => {
                const groupName = groupNameById.get(groupId) ?? "Assigned group";
                return (
                  <li key={groupId}>
                    <span className="mini-avatar" aria-hidden="true">
                      {groupName.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <strong>
                        <Link className="meeting-link" href={`/team/groups/${groupId}`}>
                          {groupName}
                        </Link>
                      </strong>
                      <span>Group assignment</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="panel-note">
            The current backend membership list exposes email, role, status, group IDs, and
            creation time. Profile name/avatar and membership suspension or removal are not
            available through existing endpoints.
          </p>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirmRole)}
        title={
          confirmRole
            ? `Change role for ${confirmRole.member.email}?`
            : "Change member role?"
        }
        description={
          confirmRole
            ? confirmRole.nextRole === "MEMBER"
              ? "This member will lose super-admin management access. The backend will reject the change if they are the last active super admin."
              : "This member will gain super-admin access to invite people, manage groups, and change roles."
            : ""
        }
        confirmLabel={
          confirmRole
            ? confirmRole.nextRole === "MEMBER"
              ? "Make member"
              : "Make super admin"
            : "Confirm"
        }
        destructive={confirmRole?.nextRole === "MEMBER"}
        onConfirm={applyRoleChange}
        onCancel={() => setConfirmRole(null)}
      />
    </>
  );
}
