"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import { loadAllMemberships } from "@/lib/organization/api";
import type { MembershipRecord } from "@/lib/organization/types";
import { inviteMeetingParticipants } from "@/lib/meetings/api";
import type { MeetingParticipant } from "@/lib/meetings/types";

export function MeetingInviteDialog({
  meetingId,
  allowGuests,
  participants,
  onClose,
  onInvited,
}: {
  meetingId: string;
  allowGuests: boolean;
  participants: MeetingParticipant[];
  onClose: () => void;
  onInvited: (participants: MeetingParticipant[]) => void;
}) {
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [links, setLinks] = useState<Array<{ email: string; guestUrl: string }>>([]);
  const [copiedEmail, setCopiedEmail] = useState("");
  const [success, setSuccess] = useState("");
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    void loadAllMemberships().then((result) => {
      if (!active) return;
      setLoading(false);
      if (!result.ok) {
        setError(apiErrorMessage(result.body, "We couldn't load organization members."));
        return;
      }
      const existingEmails = new Set(participants.map((participant) => participant.email.toLowerCase()));
      setMemberships(
        result.data.filter(
          (membership) =>
            membership.status === "ACTIVE" && !existingEmails.has(membership.email.toLowerCase()),
        ),
      );
    });
    return () => {
      active = false;
    };
  }, [participants]);

  useEffect(() => {
    closeButtonRef.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [busy, onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedIds.length === 0 && !guestEmail.trim()) {
      setError("Choose a member or enter a guest email.");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    setLinks([]);
    const result = await inviteMeetingParticipants(meetingId, {
      participantMembershipIds: selectedIds,
      guests: guestEmail.trim()
        ? [{ name: guestName.trim(), email: guestEmail.trim() }]
        : [],
    });
    setBusy(false);
    if (!result.ok) {
      setError(apiErrorMessage(result.body, "We couldn't invite those participants."));
      return;
    }
    setLinks(result.data.guestCapabilities.map(({ email, guestUrl }) => ({ email, guestUrl })));
    setSuccess("Invitation emails are queued. Guest links are shown below once for copying.");
    onInvited(result.data.participants);
    setSelectedIds([]);
    setGuestName("");
    setGuestEmail("");
  }

  async function copyLink(email: string, guestUrl: string) {
    try {
      await navigator.clipboard.writeText(guestUrl);
      setCopiedEmail(email);
    } catch {
      setError("Clipboard access failed. Select and copy the guest link.");
    }
  }

  return (
    <div className="dialog-layer">
      <div className="dialog-backdrop" onClick={onClose} aria-hidden="true" />
      <section
        className="panel confirm-dialog meeting-invite-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="meeting-invite-title"
      >
        <div className="section-heading">
          <div>
            <h2 id="meeting-invite-title">Invite participants</h2>
            <p>Choose organization members or create a guest link.</p>
          </div>
          <button ref={closeButtonRef} className="icon-button compact-icon-button" type="button" onClick={onClose} aria-label="Close invite dialog">
            <Icon name="close" size={17} />
          </button>
        </div>
        <form className="management-stack" onSubmit={(event) => void submit(event)}>
          <fieldset className="meeting-invite-members">
            <legend>Organization members</legend>
            {loading ? (
              <p className="form-context-note">Loading members…</p>
            ) : memberships.length === 0 ? (
              <p className="form-context-note">All active members are already invited.</p>
            ) : (
              memberships.map((membership) => (
                <label className="checkbox-row" key={membership.id}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(membership.id)}
                    onChange={(event) => setSelectedIds((ids) =>
                      event.target.checked
                        ? [...ids, membership.id]
                        : ids.filter((id) => id !== membership.id),
                    )}
                  />
                  <span>{membership.email}</span>
                </label>
              ))
            )}
          </fieldset>
          <fieldset className="meeting-invite-guest">
            <legend>Guest</legend>
            {!allowGuests ? (
              <p className="form-context-note">Guest access was not enabled for this meeting.</p>
            ) : (
              <>
                <label>
                  Name
                  <input value={guestName} onChange={(event) => setGuestName(event.target.value)} maxLength={160} required={Boolean(guestEmail)} />
                </label>
                <label>
                  Email
                  <input
                    type="email"
                    value={guestEmail}
                    onChange={(event) => setGuestEmail(event.target.value)}
                    maxLength={254}
                    required={Boolean(guestName)}
                  />
                </label>
                <p className="form-context-note">Guest links are emailed and shown once here as a copy fallback.</p>
              </>
            )}
          </fieldset>
          {error && <p className="form-error" role="alert">{error}</p>}
          {success && <p className="form-success" role="status">{success}</p>}
          {links.map((link) => (
            <div className="guest-link-result" key={link.email}>
              <label htmlFor={`guest-link-${link.email}`}>One-time link for {link.email}</label>
              <input id={`guest-link-${link.email}`} readOnly value={link.guestUrl} onFocus={(event) => event.currentTarget.select()} />
              <button className="secondary-button" type="button" onClick={() => void copyLink(link.email, link.guestUrl)}>
                {copiedEmail === link.email ? "Copied" : "Copy guest link"}
              </button>
            </div>
          ))}
          <div className="confirm-dialog-actions">
            <button className="secondary-button" type="button" onClick={onClose}>Done</button>
            <button className="primary-button" type="submit" disabled={busy || loading}>
              {busy ? "Inviting…" : "Invite"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
