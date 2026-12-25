"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { ActionMenu } from "@/components/app/action-menu";
import {
  ManagementEmpty,
  ManagementError,
  ManagementLoading,
  Pagination,
} from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import {
  loadAllGroups,
  loadInvitationsPage,
  resendInvitation,
  revokeInvitation,
} from "@/lib/organization/api";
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
  const [overrides, setOverrides] = useState<Record<string, InvitationRecord>>({});
  const [busyKey, setBusyKey] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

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

  async function handleResend(invitation: InvitationRecord) {
    if (busyKey) return;
    setBusyKey(`${invitation.id}:resend`);
    setActionError("");
    setActionNotice("");
    const result = await resendInvitation(invitation.id);
    setBusyKey("");
    if (!result.ok) {
      setActionError(
        apiErrorMessage(
          result.body,
          `We couldn't resend the invitation to ${invitation.email}. Try again.`,
        ),
      );
      return;
    }
    setOverrides((current) => ({ ...current, [invitation.id]: result.data }));
    setActionNotice(`Invitation resent to ${invitation.email}.`);
  }

  async function handleRevoke(invitation: InvitationRecord) {
    if (busyKey) return;
    const confirmed = window.confirm(
      `Revoke the invitation for ${invitation.email}? The invitation link will stop working.`,
    );
    if (!confirmed) return;
    setBusyKey(`${invitation.id}:revoke`);
    setActionError("");
    setActionNotice("");
    const result = await revokeInvitation(invitation.id);
    setBusyKey("");
    if (!result.ok) {
      setActionError(
        apiErrorMessage(
          result.body,
          `We couldn't revoke the invitation for ${invitation.email}. Try again.`,
        ),
      );
      return;
    }
    setOverrides((current) => ({ ...current, [invitation.id]: result.data }));
    setActionNotice(`Invitation for ${invitation.email} revoked.`);
  }

  const data = invitations.data;
  const rows = data
    ? data.results.map((invitation) => overrides[invitation.id] ?? invitation)
    : [];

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
              Track recipient, assigned groups, status, and expiry for {organizationName}.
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
          Every invitation requires at least one group. Use the row menu to resend a fresh
          link or revoke a pending invitation. Invitation links are sent by email and never
          shown here.
        </p>
        {groupError && (
          <p className="form-error" role="alert">
            {groupError}
          </p>
        )}
        {actionError && (
          <p className="form-error" role="alert">
            {actionError}
          </p>
        )}
        {actionNotice && (
          <p className="panel-note action-notice" role="status">
            {actionNotice}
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
                <span>Assigned groups</span>
                <span>Status</span>
                <span>Created</span>
                <span>Expires</span>
                <span>Actions</span>
              </div>
              <ul className="management-rows">
                {rows.map((invitation) => {
                  const assignedGroupNames = invitation.groupIds.map(
                    (groupId) => groupNames.get(groupId) ?? "Assigned group",
                  );
                  const canResend =
                    invitation.status === "PENDING" || invitation.status === "EXPIRED";
                  const canRevoke = invitation.status === "PENDING";
                  const resending = busyKey === `${invitation.id}:resend`;
                  const revoking = busyKey === `${invitation.id}:revoke`;
                  return (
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
                        <span className="cell-label">Assigned groups</span>
                        <span className="row-value">
                          {assignedGroupNames.length > 0
                            ? assignedGroupNames.join(", ")
                            : "No groups"}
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
                          {invitation.deliveryStatus === "FAILED" &&
                            invitation.deliveryErrorCode && (
                              <small className="delivery-error-code">
                                Failure code: {invitation.deliveryErrorCode}
                              </small>
                            )}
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
                        {canManage ? (
                          <ActionMenu
                            label={`Actions for ${invitation.email}`}
                            items={[
                              {
                                key: "resend",
                                label: "Resend invitation",
                                disabled: Boolean(busyKey) || !canResend,
                                hint: canResend
                                  ? undefined
                                  : "Only pending or expired invitations can be resent.",
                                onSelect: () => void handleResend(invitation),
                              },
                              {
                                key: "revoke",
                                label: "Revoke invitation",
                                disabled: Boolean(busyKey) || !canRevoke,
                                hint: canRevoke
                                  ? undefined
                                  : "Only pending invitations can be revoked.",
                                onSelect: () => void handleRevoke(invitation),
                              },
                            ]}
                          />
                        ) : (
                          <span className="row-readonly">Read only</span>
                        )}
                        {resending && (
                          <span className="row-action-status" role="status">
                            Resending…
                          </span>
                        )}
                        {revoking && (
                          <span className="row-action-status" role="status">
                            Revoking…
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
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
