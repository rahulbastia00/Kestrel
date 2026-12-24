"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  ManagementEmpty,
  ManagementError,
  ManagementLoading,
  Pagination,
} from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import { loadAllGroups, loadInvitationsPage } from "@/lib/organization/api";
import {
  formatDate,
  formatDeliveryStatus,
  formatInvitationStatus,
} from "@/lib/organization/format";
import type { GroupRecord, InvitationRecord } from "@/lib/organization/types";
import { usePagedResource } from "@/lib/organization/use-paged-resource";

function invitationStatusTone(status: InvitationRecord["status"]): string {
  if (status === "ACCEPTED") return " is-positive";
  if (status === "PENDING") return " is-info";
  if (status === "REVOKED") return " is-danger";
  return "";
}

function deliveryTone(status: string): string {
  if (status === "SENT") return " is-positive";
  if (status === "FAILED") return " is-danger";
  if (status === "PROCESSING") return " is-info";
  return "";
}

export function InvitesManager({
  canManage,
  organizationName,
}: {
  canManage: boolean;
  organizationName: string;
}) {
  const invitations = usePagedResource(
    loadInvitationsPage,
    "We couldn't load the invitations.",
  );
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [groupError, setGroupError] = useState("");

  useEffect(() => {
    let active = true;
    void loadAllGroups().then((result) => {
      if (!active) return;
      if (!result.ok) {
        setGroupError(
          apiErrorMessage(
            result.body,
            "Assigned group names couldn't be loaded. Group IDs are shown instead.",
          ),
        );
        return;
      }
      setGroups(result.data);
    });
    return () => {
      active = false;
    };
  }, []);

  const groupNames = useMemo(
    () => new Map(groups.map((group) => [group.id, group.name])),
    [groups],
  );

  const data = invitations.data;

  return (
    <div className="management-stack">
      {!canManage && (
        <section
          className="panel notice-panel management-notice"
          aria-label="Invitation permissions"
        >
          <span className="notice-icon" aria-hidden="true">
            <Icon name="mail" size={20} />
          </span>
          <div>
            <h2>Invitations are read only for your role</h2>
            <p>Only active super admins can invite people to {organizationName}.</p>
          </div>
        </section>
      )}

      <section className="panel management-panel" aria-labelledby="invites-list-title">
        <div className="section-heading">
          <div>
            <h2 id="invites-list-title">Invitations</h2>
            <p>
              Track recipient, assigned group, status, and expiry for {organizationName}.
            </p>
          </div>
          <div className="section-actions">
            {canManage && (
              <Link className="primary-button link-button" href="/team/invite">
                <Icon name="mail" size={16} />
                Invite Members
              </Link>
            )}
            {data && <span className="count-badge">{data.count} total</span>}
          </div>
        </div>

        <p className="panel-note" role="note">
          Invitations are created with one optional group. The backend has no resend or revoke
          endpoint, so those actions are not shown. Invitation tokens are never exposed here.
        </p>
        {groupError && (
          <p className="form-error" role="alert">
            {groupError}
          </p>
        )}

        {invitations.loading && <ManagementLoading label="Loading invitations…" />}
        {invitations.error && (
          <ManagementError
            status={invitations.error.status}
            message={invitations.error.message}
            onRetry={() => invitations.reload()}
          />
        )}
        {data && data.results.length === 0 && (
          <ManagementEmpty icon="mail" title="No invitations yet">
            {canManage
              ? "Use Invite Members to send invitations and their results will appear here."
              : "Invitations sent by an active super admin will appear here."}
          </ManagementEmpty>
        )}
        {data && data.results.length > 0 && (
          <>
            <div className="management-list">
              <div className="management-list-head invite-grid" aria-hidden="true">
                <span>Recipient</span>
                <span>Organization</span>
                <span>Assigned group</span>
                <span>Status</span>
                <span>Created</span>
                <span>Expires</span>
                <span>Actions</span>
              </div>
              <ul className="management-rows">
                {data.results.map((invitation) => (
                  <li className="management-row invite-grid" key={invitation.id}>
                    <div className="row-primary">
                      <span className="mini-avatar" aria-hidden="true">
                        {invitation.email.slice(0, 1).toUpperCase()}
                      </span>
                      <strong className="row-email">{invitation.email}</strong>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Organization</span>
                      <span className="row-value">{organizationName}</span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Assigned group</span>
                      <span className="row-value">
                        {invitation.groupId
                          ? (groupNames.get(invitation.groupId) ?? "Assigned group")
                          : "No group"}
                      </span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Status</span>
                      <span className="row-stack">
                        <span
                          className={`status-pill${invitationStatusTone(invitation.status)}`}
                        >
                          {formatInvitationStatus(invitation.status)}
                        </span>
                        <small
                          className={`status-pill${deliveryTone(invitation.deliveryStatus)}`}
                        >
                          Delivery: {formatDeliveryStatus(invitation.deliveryStatus)}
                        </small>
                      </span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Created</span>
                      <span className="row-value">{formatDate(invitation.createdAt)}</span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Expires</span>
                      <span className="row-value">{formatDate(invitation.expiresAt)}</span>
                    </div>
                    <div className="row-action">
                      <span
                        className="row-readonly"
                        title="Resend and revoke require backend endpoints that are not available."
                      >
                        None available
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <Pagination
              page={invitations.page}
              count={data.count}
              noun="invitations"
              hasNext={data.hasNext}
              hasPrevious={data.hasPrevious}
              onPageChange={invitations.setPage}
            />
          </>
        )}
      </section>
    </div>
  );
}
