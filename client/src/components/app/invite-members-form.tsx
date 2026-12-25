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
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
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
            "Group options couldn't be loaded. Refresh to try again.",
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

  function toggleGroup(groupId: string, checked: boolean) {
    setSelectedGroupIds((current) =>
      checked ? [...new Set([...current, groupId])] : current.filter((id) => id !== groupId),
    );
    if (groupError) setGroupError("");
  }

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
    if (selectedGroupIds.length === 0) {
      setEmailsError("");
      setGroupError("Select at least one group for these invitations.");
      setGeneralError("");
      setResults(null);
      return;
    }
    setPending(true);
    setEmailsError("");
    setGroupError("");
    setGeneralError("");
    setResults(null);
    const response = await sendInvitations(parsed.emails, selectedGroupIds);
    setPending(false);
    if (!response.ok) {
      const errors = fieldErrors(response.body);
      const groupFieldError = errors.group_ids || errors.group_id || "";
      setEmailsError(errors.emails ?? "");
      setGroupError(groupFieldError);
      setGeneralError(
        errors.emails || groupFieldError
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

        <fieldset
          className="field group-fieldset"
          aria-invalid={Boolean(groupError)}
          aria-describedby={
            groupError || groupsError ? "invite-groups-error" : "invite-groups-hint"
          }
        >
          <legend>
            Assign to groups <span className="required-label">Required</span>
          </legend>
          <div
            className="group-fieldset-body"
            id={groupError || groupsError ? undefined : "invite-groups-hint"}
          >
            {groupsLoading ? (
              <p className="field-hint">Loading groups…</p>
            ) : groups.length > 0 ? (
              <div className="group-checklist">
                {groups.map((group) => {
                  const archived = group.status !== "ACTIVE";
                  return (
                    <label
                      key={group.id}
                      className={`group-check${archived ? " is-disabled" : ""}`}
                    >
                      <input
                        type="checkbox"
                        name="group_ids"
                        value={group.id}
                        checked={selectedGroupIds.includes(group.id)}
                        onChange={(event) => toggleGroup(group.id, event.target.checked)}
                        disabled={pending || archived}
                      />
                      <span>{group.name}</span>
                      {archived && <small>Archived</small>}
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="field-hint">
                No groups are available yet. Create a group before sending invitations.
              </p>
            )}
            {!groupError && !groupsError && (
              <span className="field-hint">
                Select one or more groups. Accepted members join every selected group.
              </span>
            )}
          </div>
          {(groupError || groupsError) && (
            <span className="field-error" id="invite-groups-error">
              {groupError || groupsError}
            </span>
          )}
        </fieldset>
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
