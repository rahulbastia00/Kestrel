"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { ActionMenu } from "@/components/app/action-menu";
import {
  ManagementEmpty,
  ManagementError,
  ManagementLoading,
  Pagination,
} from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { apiErrorMessage } from "@/lib/api/types";
import { changeMembershipRole } from "@/lib/organization/api";
import { formatDate, formatRole } from "@/lib/organization/format";
import type {
  GroupRecord,
  MembershipRecord,
  OrganizationRole,
} from "@/lib/organization/types";
import { useTeamDirectory } from "@/lib/organization/use-team-directory";

const PAGE_SIZE = 10;

type RoleFilter = "all" | OrganizationRole;
type StatusFilter = "all" | MembershipRecord["status"];

type PendingRoleChange = {
  member: MembershipRecord;
  nextRole: OrganizationRole;
};

export function MembersManager({
  currentMembershipId,
  canManage,
}: {
  currentMembershipId: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const directory = useTeamDirectory();
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmRole, setConfirmRole] = useState<PendingRoleChange | null>(null);

  const groupNameById = useMemo(
    () => new Map((directory.groups ?? []).map((group) => [group.id, group.name])),
    [directory.groups],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (directory.memberships ?? []).filter((member) => {
      const groups = member.groupIds
        .map((id) => groupNameById.get(id) ?? "")
        .join(" ");
      if (needle) {
        const haystack = `${member.email} ${member.role} ${member.status} ${groups}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (roleFilter !== "all" && member.role !== roleFilter) return false;
      if (statusFilter !== "all" && member.status !== statusFilter) return false;
      if (groupFilter === "none" && member.groupIds.length > 0) return false;
      if (
        groupFilter !== "all" &&
        groupFilter !== "none" &&
        !member.groupIds.includes(groupFilter)
      ) {
        return false;
      }
      return true;
    });
  }, [directory.memberships, groupFilter, groupNameById, query, roleFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const data = directory.memberships;

  function resetPage() {
    setPage(1);
  }

  function requestRoleChange(member: MembershipRecord) {
    const nextRole: OrganizationRole =
      member.role === "SUPER_ADMIN" ? "MEMBER" : "SUPER_ADMIN";
    setActionError("");
    setSuccess("");
    setConfirmRole({ member, nextRole });
  }

  async function applyRoleChange() {
    if (!confirmRole) return;
    const { member, nextRole } = confirmRole;
    setPendingId(member.id);
    setActionError("");
    setSuccess("");
    const result = await changeMembershipRole(member.id, nextRole);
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
    setSuccess(`${member.email} is now ${formatRole(result.data.role).toLowerCase()}.`);
    directory.reload();
    if (member.id === currentMembershipId) router.refresh();
  }

  function groupSummary(member: MembershipRecord) {
    const names = member.groupIds
      .map((id) => groupNameById.get(id))
      .filter((name): name is string => Boolean(name));
    if (names.length === 0) {
      return <span className="row-value">No groups</span>;
    }
    return (
      <span className="group-chip-row">
        {names.slice(0, 2).map((name, index) => (
          <span className="group-chip" key={`${name}-${index}`}>
            {name}
          </span>
        ))}
        {names.length > 2 && <span className="group-chip">+{names.length - 2}</span>}
      </span>
    );
  }

  const groupOptions: GroupRecord[] = directory.groups ?? [];

  return (
    <>
      <section className="panel management-panel" aria-labelledby="members-list-title">
        <div className="section-heading">
          <div>
            <h2 id="members-list-title">Organization members</h2>
            <p>
              Review member access, roles, and group assignments. Role changes apply
              immediately and every organization must keep an active super admin.
            </p>
          </div>
          <div className="section-actions">
            {canManage && (
              <Link className="primary-button link-button" href="/team/invite">
                <Icon name="mail" size={16} />
                Invite Members
              </Link>
            )}
            {data && <span className="count-badge">{data.length} total</span>}
          </div>
        </div>

        {!canManage && (
          <p className="panel-note" role="note">
            You can review members, groups, and roles. Only active super admins can invite
            people or change roles.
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

        <div className="team-toolbar-row">
          <div className="search-input-wrap">
            <Icon name="search" size={18} />
            <label className="sr-only" htmlFor="member-search">
              Search members
            </label>
            <input
              id="member-search"
              type="search"
              placeholder="Search email or group"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                resetPage();
              }}
            />
          </div>
          <div className="filter-select">
            <label htmlFor="member-role-filter">Role</label>
            <select
              id="member-role-filter"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value as RoleFilter);
                resetPage();
              }}
            >
              <option value="all">All roles</option>
              <option value="SUPER_ADMIN">Super admin</option>
              <option value="MEMBER">Member</option>
            </select>
          </div>
          <div className="filter-select">
            <label htmlFor="member-status-filter">Status</label>
            <select
              id="member-status-filter"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as StatusFilter);
                resetPage();
              }}
            >
              <option value="all">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </div>
          <div className="filter-select">
            <label htmlFor="member-group-filter">Group</label>
            <select
              id="member-group-filter"
              value={groupFilter}
              onChange={(event) => {
                setGroupFilter(event.target.value);
                resetPage();
              }}
            >
              <option value="all">All groups</option>
              <option value="none">No groups</option>
              {groupOptions.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {directory.loading && !data && <ManagementLoading label="Loading members…" />}
        {directory.error && (
          <ManagementError
            status={directory.error.status}
            message={directory.error.message}
            onRetry={directory.reload}
          />
        )}
        {data && data.length === 0 && (
          <ManagementEmpty icon="users" title="No members yet">
            Members appear here after they join this organization.
          </ManagementEmpty>
        )}
        {data && data.length > 0 && filtered.length === 0 && (
          <ManagementEmpty icon="search" title="No members match these filters">
            Try clearing the search or changing the role, status, or group filter.
          </ManagementEmpty>
        )}
        {data && filtered.length > 0 && (
          <>
            <div className="management-list">
              <div className="management-list-head member-grid" aria-hidden="true">
                <span>Member</span>
                <span>Email</span>
                <span>Role</span>
                <span>Status</span>
                <span>Groups</span>
                <span>Actions</span>
              </div>
              <ul className="management-rows">
                {visible.map((member) => {
                  const pending = pendingId === member.id;
                  const isSelf = member.id === currentMembershipId;
                  const nextRoleLabel =
                    member.role === "SUPER_ADMIN" ? "Make member" : "Make super admin";
                  return (
                    <li className="management-row member-grid" key={member.id}>
                      <div className="row-primary">
                        <span className="mini-avatar" aria-hidden="true">
                          {member.email.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="row-stack">
                          <strong className="row-email">{isSelf ? "You" : "Member"}</strong>
                          <small className="row-subtext">
                            Joined {formatDate(member.createdAt)}
                          </small>
                        </span>
                      </div>
                      <div className="row-cell">
                        <span className="cell-label">Email</span>
                        <span className="row-value member-email-flex">
                          <span>{member.email}</span>
                          {isSelf && <span className="you-tag">You</span>}
                        </span>
                      </div>
                      <div className="row-cell">
                        <span className="cell-label">Role</span>
                        <span
                          className={`status-pill${
                            member.role === "SUPER_ADMIN" ? " is-info" : ""
                          }`}
                        >
                          {formatRole(member.role)}
                        </span>
                      </div>
                      <div className="row-cell">
                        <span className="cell-label">Status</span>
                        <span
                          className={`status-pill${
                            member.status === "ACTIVE" ? " is-positive" : " is-danger"
                          }`}
                        >
                          {member.status === "ACTIVE" ? "Active" : "Suspended"}
                        </span>
                      </div>
                      <div className="row-cell">
                        <span className="cell-label">Groups</span>
                        {groupSummary(member)}
                      </div>
                      <div className="row-action">
                        <ActionMenu
                          label={`Actions for ${member.email}`}
                          items={[
                            {
                              key: "view",
                              label: "View details",
                              href: `/team/members/${member.id}`,
                            },
                            ...(canManage
                              ? [
                                  {
                                    key: "role",
                                    label: pending ? "Updating…" : nextRoleLabel,
                                    onSelect: () => requestRoleChange(member),
                                    disabled: pendingId !== null,
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
            <Pagination
              page={safePage}
              count={filtered.length}
              noun="members"
              hasNext={safePage < totalPages}
              hasPrevious={safePage > 1}
              onPageChange={(nextPage) => setPage(nextPage)}
              disabled={pendingId !== null}
            />
          </>
        )}
      </section>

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
