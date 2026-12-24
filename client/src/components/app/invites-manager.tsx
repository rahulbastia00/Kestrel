"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

import {
  ManagementEmpty,
  ManagementError,
  ManagementLoading,
  Pagination,
} from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage, fieldErrors } from "@/lib/api/types";
import {
  loadAllGroups,
  loadInvitationsPage,
  sendInvitations,
} from "@/lib/organization/api";
import {
  formatDate,
  formatDeliveryStatus,
  formatInvitationStatus,
} from "@/lib/organization/format";
import type {
  GroupRecord,
  InvitationRecord,
  InviteBatchResult,
} from "@/lib/organization/types";
import { usePagedResource } from "@/lib/organization/use-paged-resource";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

function parseEmails(raw: string): { emails: string[]; error: string } {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const emails = Array.from(new Set(tokens));
  if (emails.length === 0) return { emails, error: "Enter at least one email address." };
  if (emails.length > 100) {
    return { emails, error: "Enter 100 or fewer email addresses at a time." };
  }
  const invalid = emails.find(
    (email) => email.length > 254 || !EMAIL_PATTERN.test(email),
  );
  if (invalid) return { emails, error: `“${invalid}” isn’t a valid email address.` };
  return { emails, error: "" };
}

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

function inviteResultLabel(status: string): string {
  if (status === "QUEUED") return "Invite queued";
  if (status === "ALREADY_INVITED") return "Already invited";
  return formatDeliveryStatus(status);
}

function inviteResultTone(status: string): string {
  if (status === "QUEUED") return " is-positive";
  if (status === "ALREADY_INVITED") return " is-info";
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
  const [emailsText, setEmailsText] = useState("");
  const [groupId, setGroupId] = useState("");
  const [emailsError, setEmailsError] = useState("");
  const [groupError, setGroupError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [pending, setPending] = useState(false);
  const [inviteResults, setInviteResults] = useState<InviteBatchResult[] | null>(null);

  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsError, setGroupsError] = useState("");

  useEffect(() => {
    let active = true;
    void loadAllGroups().then((result) => {
      if (!active) return;
      setGroupsLoading(false);
      if (!result.ok) {
        setGroupsError(
          apiErrorMessage(
            result.body,
            "Group options couldn't be loaded. You can still send invitations without a group.",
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const parsed = parseEmails(emailsText);
    if (parsed.error) {
      setEmailsError(parsed.error);
      setGroupError("");
      setGeneralError("");
      setInviteResults(null);
      return;
    }
    setPending(true);
    setEmailsError("");
    setGroupError("");
    setGeneralError("");
    setInviteResults(null);
    const result = await sendInvitations(parsed.emails, groupId || null);
    setPending(false);
    if (!result.ok) {
      const errors = fieldErrors(result.body);
      setEmailsError(errors.emails ?? "");
      setGroupError(errors.group_id ?? "");
      setGeneralError(
        errors.emails || errors.group_id
          ? ""
          : apiErrorMessage(
              result.body,
              "We couldn't send those invitations. Only active super admins can invite people.",
            ),
      );
      return;
    }
    setEmailsText("");
    setInviteResults(result.data);
    invitations.reload(true);
  }

  const data = invitations.data;
  const queuedCount = inviteResults?.filter((item) => item.status === "QUEUED").length ?? 0;
  const alreadyCount =
    inviteResults?.filter((item) => item.status === "ALREADY_INVITED").length ?? 0;
  const resultSummaryParts: string[] = [];
  if (queuedCount > 0) {
    resultSummaryParts.push(
      `${queuedCount} invitation${queuedCount === 1 ? "" : "s"} queued`,
    );
  }
  if (alreadyCount > 0) {
    resultSummaryParts.push(
      `${alreadyCount} ${alreadyCount === 1 ? "address was" : "addresses were"} already invited`,
    );
  }

  return (
    <div className="management-stack">
      {canManage ? (
        <form className="panel create-panel invite-form" onSubmit={handleSubmit} noValidate>
          <div className="section-heading">
            <div>
              <h2>Invite people to {organizationName}</h2>
              <p>
                Each address receives its own invitation. People who already have an account can
                accept from the invitation link.
              </p>
            </div>
          </div>

          <div className="invite-form-grid">
            <div className="field">
              <label htmlFor="invite-emails">Email addresses</label>
              <textarea
                id="invite-emails"
                name="emails"
                placeholder="teammate@example.com, another@example.com"
                rows={4}
                value={emailsText}
                onChange={(event) => {
                  setEmailsText(event.target.value);
                  if (emailsError) setEmailsError("");
                }}
                aria-invalid={Boolean(emailsError)}
                aria-describedby={emailsError ? "invite-emails-error" : "invite-emails-hint"}
                required
              />
              {emailsError ? (
                <span className="field-error" id="invite-emails-error">
                  {emailsError}
                </span>
              ) : (
                <span className="field-hint" id="invite-emails-hint">
                  Separate addresses with commas or new lines. Up to 100 at a time.
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="invite-group">
                Assign to group <span className="optional-label">Optional</span>
              </label>
              <select
                id="invite-group"
                name="group_id"
                value={groupId}
                onChange={(event) => {
                  setGroupId(event.target.value);
                  if (groupError) setGroupError("");
                }}
                disabled={pending || groupsLoading || Boolean(groupsError)}
                aria-invalid={Boolean(groupError)}
                aria-describedby={
                  groupError || groupsError ? "invite-group-error" : "invite-group-hint"
                }
              >
                <option value="">
                  {groupsLoading ? "Loading groups…" : "No group"}
                </option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
              {groupError || groupsError ? (
                <span className="field-error" id="invite-group-error">
                  {groupError || groupsError}
                </span>
              ) : (
                <span className="field-hint" id="invite-group-hint">
                  New members are added to this group when they accept.
                </span>
              )}
            </div>
          </div>

          {generalError && (
            <p className="form-error" role="alert">
              {generalError}
            </p>
          )}

          <div className="form-actions">
            <button
              className="primary-button"
              type="submit"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? "Sending invitations…" : "Send invitations"}
            </button>
            <span className="form-context-note">
              Invitations expire after seven days.
            </span>
          </div>

          {inviteResults && (
            <div className="invite-results" role="status" aria-live="polite">
              <div className="invite-results-heading">
                <h3>Invitation results</h3>
                {resultSummaryParts.length > 0 && (
                  <p>{resultSummaryParts.join(" · ")}</p>
                )}
              </div>
              <ul className="result-list">
                {inviteResults.map((item, index) => (
                  <li className="result-row" key={`${item.email}-${index}`}>
                    <span className="row-email">{item.email}</span>
                    <span className={`status-pill${inviteResultTone(item.status)}`}>
                      {inviteResultLabel(item.status)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      ) : (
        <section className="panel notice-panel management-notice" aria-label="Invitation permissions">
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
            <p>Track invitation status and email delivery for {organizationName}.</p>
          </div>
          {data && <span className="count-badge">{data.count} total</span>}
        </div>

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
              ? "Invite teammates above and their status will appear here."
              : "Invitations sent by an active super admin will appear here."}
          </ManagementEmpty>
        )}
        {data && data.results.length > 0 && (
          <>
            <div className="management-list">
              <div className="management-list-head invite-grid" aria-hidden="true">
                <span>Email</span>
                <span>Status</span>
                <span>Delivery</span>
                <span>Group</span>
                <span>Expires</span>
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
                      <span className="cell-label">Status</span>
                      <span
                        className={`status-pill${invitationStatusTone(invitation.status)}`}
                      >
                        {formatInvitationStatus(invitation.status)}
                      </span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Delivery</span>
                      <span
                        className={`status-pill${deliveryTone(invitation.deliveryStatus)}`}
                      >
                        {formatDeliveryStatus(invitation.deliveryStatus)}
                      </span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Group</span>
                      <span className="row-value">
                        {invitation.groupId
                          ? (groupNames.get(invitation.groupId) ?? "Assigned group")
                          : "No group"}
                      </span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Expires</span>
                      <span className="row-value">{formatDate(invitation.expiresAt)}</span>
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
              disabled={pending}
            />
          </>
        )}
      </section>
    </div>
  );
}
