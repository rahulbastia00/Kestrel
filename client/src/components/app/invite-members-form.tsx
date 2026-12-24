"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { Icon } from "@/components/ui/icon";
import { apiErrorMessage, fieldErrors } from "@/lib/api/types";
import { loadAllGroups, sendInvitations } from "@/lib/organization/api";
import { formatDeliveryStatus } from "@/lib/organization/format";
import { parseInviteEmails } from "@/lib/organization/invite-emails";
import type { GroupRecord, InviteBatchResult } from "@/lib/organization/types";

function resultLabel(status: string): string {
  if (status === "QUEUED") return "Invite queued";
  if (status === "ALREADY_INVITED") return "Already invited";
  return formatDeliveryStatus(status);
}

function resultTone(status: string): string {
  if (status === "QUEUED") return " is-positive";
  if (status === "ALREADY_INVITED") return " is-info";
  return "";
}

export function InviteMembersForm({
  canManage,
  organizationName,
}: {
  canManage: boolean;
  organizationName: string;
}) {
  const [emailsText, setEmailsText] = useState("");
  const [groupId, setGroupId] = useState("");
  const [emailsError, setEmailsError] = useState("");
  const [groupError, setGroupError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<InviteBatchResult[] | null>(null);

  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(canManage);
  const [groupsError, setGroupsError] = useState("");

  useEffect(() => {
    if (!canManage) return;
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
  }, [canManage]);

  const summaryParts = useMemo(() => {
    if (!results) return [];
    const queued = results.filter((item) => item.status === "QUEUED").length;
    const already = results.filter((item) => item.status === "ALREADY_INVITED").length;
    const parts: string[] = [];
    if (queued > 0) parts.push(`${queued} invitation${queued === 1 ? "" : "s"} queued`);
    if (already > 0) {
      parts.push(`${already} ${already === 1 ? "address was" : "addresses were"} already invited`);
    }
    return parts;
  }, [results]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canManage) return;
    const parsed = parseInviteEmails(emailsText);
    if (parsed.error) {
      setEmailsError(parsed.error);
      setGroupError("");
      setGeneralError("");
      setResults(null);
      return;
    }
    setPending(true);
    setEmailsError("");
    setGroupError("");
    setGeneralError("");
    setResults(null);
    const response = await sendInvitations(parsed.emails, groupId || null);
    setPending(false);
    if (!response.ok) {
      const errors = fieldErrors(response.body);
      setEmailsError(errors.emails ?? "");
      setGroupError(errors.group_id ?? "");
      setGeneralError(
        errors.emails || errors.group_id
          ? ""
          : apiErrorMessage(
              response.body,
              "We couldn't send those invitations. Only active super admins can invite people.",
            ),
      );
      return;
    }
    setEmailsText("");
    setResults(response.data);
  }

  if (!canManage) {
    return (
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
    );
  }

  return (
    <form className="panel create-panel invite-form" onSubmit={handleSubmit} noValidate>
      <div className="section-heading">
        <div>
          <h2>Invite people to {organizationName}</h2>
          <p>
            Each address receives its own invitation. Separate addresses with commas or new
            lines; duplicates are removed before sending.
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
            <option value="">{groupsLoading ? "Loading groups…" : "No group"}</option>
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
              Each invitation can be assigned to one group when the member accepts.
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
        <span className="form-context-note">Invitations expire after seven days.</span>
      </div>

      {results && (
        <div className="invite-results" role="status" aria-live="polite">
          <div className="invite-results-heading">
            <h3>Invitation results</h3>
            {summaryParts.length > 0 && <p>{summaryParts.join(" · ")}</p>}
          </div>
          <ul className="result-list">
            {results.map((item, index) => (
              <li className="result-row" key={`${item.email}-${index}`}>
                <span className="row-email">{item.email}</span>
                <span className={`status-pill${resultTone(item.status)}`}>
                  {resultLabel(item.status)}
                </span>
              </li>
            ))}
          </ul>
          <Link className="text-link-arrow" href="/team/invitations">
            View invitations
            <Icon name="arrow-right" size={16} />
          </Link>
        </div>
      )}
    </form>
  );
}
