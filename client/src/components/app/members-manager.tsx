"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  ManagementEmpty,
  ManagementError,
  ManagementLoading,
  Pagination,
} from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import { changeMembershipRole, loadMembershipsPage } from "@/lib/organization/api";
import {
  formatGroupCount,
  formatMembershipStatus,
  formatRole,
} from "@/lib/organization/format";
import type { MembershipRecord, OrganizationRole } from "@/lib/organization/types";
import { usePagedResource } from "@/lib/organization/use-paged-resource";

export function MembersManager({
  currentMembershipId,
  canManage,
}: {
  currentMembershipId: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const members = usePagedResource(loadMembershipsPage, "We couldn't load the member list.");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");

  async function updateRole(member: MembershipRecord) {
    if (pendingId) return;
    const nextRole: OrganizationRole =
      member.role === "SUPER_ADMIN" ? "MEMBER" : "SUPER_ADMIN";
    setPendingId(member.id);
    setActionError("");
    setSuccess("");
    const result = await changeMembershipRole(member.id, nextRole);
    setPendingId(null);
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
    members.reload();
    if (member.id === currentMembershipId) router.refresh();
  }

  function changePage(nextPage: number) {
    setActionError("");
    setSuccess("");
    members.setPage(nextPage);
  }

  const data = members.data;

  return (
    <section className="panel management-panel" aria-labelledby="members-list-title">
      <div className="section-heading">
        <div>
          <h2 id="members-list-title">Organization members</h2>
          <p>
            Role changes apply immediately. Every organization must keep at least one active
            super admin.
          </p>
        </div>
        {data && <span className="count-badge">{data.count} total</span>}
      </div>

      {!canManage && (
        <p className="panel-note" role="note">
          You can review members and roles. Only active super admins can change roles.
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

      {members.loading && <ManagementLoading label="Loading members…" />}
      {members.error && (
        <ManagementError
          status={members.error.status}
          message={members.error.message}
          onRetry={() => members.reload()}
        />
      )}
      {data && data.results.length === 0 && (
        <ManagementEmpty icon="users" title="No members yet">
          Members appear here after they join this organization.
        </ManagementEmpty>
      )}
      {data && data.results.length > 0 && (
        <>
          <div className="management-list">
            <div className="management-list-head member-grid" aria-hidden="true">
              <span>Member</span>
              <span>Role</span>
              <span>Status</span>
              <span>Groups</span>
              <span>Action</span>
            </div>
            <ul className="management-rows">
              {data.results.map((member) => {
                const pending = pendingId === member.id;
                const isSelf = member.id === currentMembershipId;
                const nextRole =
                  member.role === "SUPER_ADMIN" ? "Make member" : "Make super admin";
                return (
                  <li className="management-row member-grid" key={member.id}>
                    <div className="row-primary">
                      <span className="mini-avatar" aria-hidden="true">
                        {member.email.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="row-title">
                        <strong className="row-email">{member.email}</strong>
                        {isSelf && <span className="you-tag">You</span>}
                      </div>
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
                        {formatMembershipStatus(member.status)}
                      </span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Groups</span>
                      <span className="row-value">
                        {formatGroupCount(member.groupIds.length)}
                      </span>
                    </div>
                    <div className="row-action">
                      {canManage ? (
                        <button
                          className="secondary-button row-button"
                          type="button"
                          onClick={() => updateRole(member)}
                          disabled={pendingId !== null}
                          aria-busy={pending}
                          aria-label={`${nextRole} for ${member.email}`}
                        >
                          {pending ? "Updating…" : nextRole}
                        </button>
                      ) : (
                        <span className="row-readonly">
                          <Icon name="check" size={14} />
                          Read only
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <Pagination
            page={members.page}
            count={data.count}
            noun="members"
            hasNext={data.hasNext}
            hasPrevious={data.hasPrevious}
            onPageChange={changePage}
            disabled={pendingId !== null}
          />
        </>
      )}
    </section>
  );
}
