"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { Icon } from "@/components/ui/icon";
import { apiErrorMessage, fieldErrors } from "@/lib/api/types";
import { createMeeting } from "@/lib/meetings/api";
import { closeMeetingTab, openMeetingTab, reserveMeetingTab } from "@/lib/meetings/launch";
import { defaultScheduleInputs, formatDateTime } from "@/lib/meetings/format";
import type { CreatedMeeting } from "@/lib/meetings/types";
import { loadAllMemberships } from "@/lib/organization/api";
import type { MembershipRecord } from "@/lib/organization/types";

type GuestRow = { name: string; email: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

export function ScheduleMeetingForm({ currentMembershipId }: { currentMembershipId: string }) {
  const initial = defaultScheduleInputs();
  const [agenda, setAgenda] = useState("");
  const [startsAt, setStartsAt] = useState(initial.startsAt);
  const [endsAt, setEndsAt] = useState(initial.endsAt);
  const [allowGuests, setAllowGuests] = useState(false);
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [guests, setGuests] = useState<GuestRow[]>([]);
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [membershipsError, setMembershipsError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState("");
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<CreatedMeeting | null>(null);

  useEffect(() => {
    let active = true;
    void loadAllMemberships().then((result) => {
      if (!active) return;
      if (!result.ok) {
        setMembershipsError(
          apiErrorMessage(result.body, "Participant options couldn't be loaded."),
        );
        return;
      }
      setMemberships(result.data);
    });
    return () => {
      active = false;
    };
  }, []);

  function toggleParticipant(id: string) {
    setParticipantIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const nextErrors: Record<string, string> = {};
    if (!startsAt) nextErrors.starts_at = "Choose a start time.";
    if (!endsAt) nextErrors.ends_at = "Choose an end time.";
    if (startsAt && endsAt) {
      const start = new Date(startsAt);
      const end = new Date(endsAt);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        nextErrors.starts_at = "Enter valid start and end times.";
      } else if (end <= start) {
        nextErrors.ends_at = "The end time must be after the start time.";
      }
    }
    const guestPayload: GuestRow[] = [];
    if (allowGuests && guests.length > 0) {
      const seen = new Set<string>();
      guests.forEach((guest, index) => {
        const name = guest.name.trim();
        const email = guest.email.trim().toLowerCase();
        if (!name) nextErrors[`guest_name_${index}`] = "Enter the guest's name.";
        if (!email || !EMAIL_PATTERN.test(email)) {
          nextErrors[`guest_email_${index}`] = "Enter a valid guest email address.";
        } else if (seen.has(email)) {
          nextErrors[`guest_email_${index}`] = "Guest email addresses must be unique.";
        }
        seen.add(email);
        guestPayload.push({ name, email });
      });
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setGeneralError("");
      return;
    }

    const meetingTab = reserveMeetingTab();
    setPending(true);
    setErrors({});
    setGeneralError("");
    const result = await createMeeting({
      meetingType: "SCHEDULED",
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      agenda: agenda.trim(),
      allowGuests,
      participantMembershipIds: participantIds,
      guests: guestPayload,
    });
    setPending(false);
    if (!result.ok) {
      closeMeetingTab(meetingTab);
      const backendErrors = fieldErrors(result.body);
      const mapped: Record<string, string> = {};
      if (backendErrors.starts_at) mapped.starts_at = backendErrors.starts_at;
      if (backendErrors.ends_at) mapped.ends_at = backendErrors.ends_at;
      if (backendErrors.agenda) mapped.agenda = backendErrors.agenda;
      if (backendErrors.allow_guests) mapped.allow_guests = backendErrors.allow_guests;
      if (backendErrors.guests) mapped.guests = backendErrors.guests;
      if (backendErrors.participant_membership_ids) {
        mapped.participants = backendErrors.participant_membership_ids;
      }
      setErrors(mapped);
      setGeneralError(
        Object.keys(mapped).length > 0
          ? ""
          : apiErrorMessage(
              result.body,
              "We couldn't schedule that meeting. Check the details and try again.",
            ),
      );
      return;
    }
    if (!openMeetingTab(meetingTab, result.data.id)) {
      setGeneralError("Your browser blocked the meeting tab. Allow pop-ups for Kestrel to join it.");
    }
    setCreated(result.data);
    setAgenda("");
    setGuests([]);
    setParticipantIds([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (created) {
    return <MeetingCreatedPanel created={created} onCreateAnother={() => setCreated(null)} />;
  }

  return (
    <form className="panel schedule-form" onSubmit={handleSubmit} noValidate>
      <div className="form-section-heading">
        <h2>Meeting details</h2>
        <p>
          Meetings are scoped to this organization. Room provisioning starts near the scheduled
          time and is handled by the backend worker.
        </p>
      </div>

      <div className="field">
        <label htmlFor="meeting-agenda">Agenda <span className="optional-label">Optional</span></label>
        <textarea
          id="meeting-agenda"
          name="agenda"
          maxLength={10000}
          rows={4}
          value={agenda}
          onChange={(event) => setAgenda(event.target.value)}
          aria-invalid={Boolean(errors.agenda)}
          aria-describedby={errors.agenda ? "meeting-agenda-error" : "meeting-agenda-hint"}
          placeholder="What will you cover?"
        />
        {errors.agenda ? (
          <span className="field-error" id="meeting-agenda-error">{errors.agenda}</span>
        ) : (
          <span className="field-hint" id="meeting-agenda-hint">
            The first line is used as the meeting title in lists and the calendar.
          </span>
        )}
      </div>

      <div className="form-grid">
        <div className="field">
          <label htmlFor="meeting-starts">Starts</label>
          <input
            id="meeting-starts"
            name="starts_at"
            type="datetime-local"
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
            aria-invalid={Boolean(errors.starts_at)}
            aria-describedby={errors.starts_at ? "meeting-starts-error" : undefined}
            required
          />
          {errors.starts_at && (
            <span className="field-error" id="meeting-starts-error">{errors.starts_at}</span>
          )}
        </div>
        <div className="field">
          <label htmlFor="meeting-ends">Ends</label>
          <input
            id="meeting-ends"
            name="ends_at"
            type="datetime-local"
            value={endsAt}
            onChange={(event) => setEndsAt(event.target.value)}
            aria-invalid={Boolean(errors.ends_at)}
            aria-describedby={errors.ends_at ? "meeting-ends-error" : "meeting-ends-hint"}
            required
          />
          {errors.ends_at ? (
            <span className="field-error" id="meeting-ends-error">{errors.ends_at}</span>
          ) : (
            <span className="field-hint" id="meeting-ends-hint">
              Meetings can last up to 12 hours.
            </span>
          )}
        </div>
      </div>

      <fieldset className="form-fieldset">
        <legend>Participants</legend>
        <p className="form-context-note">
          You are included automatically. Select other active organization members to snapshot
          for this meeting.
        </p>
        {membershipsError && (
          <p className="inline-error" role="alert">{membershipsError}</p>
        )}
        <div className="participant-grid">
          {memberships.length === 0 && !membershipsError && (
            <span className="form-context-note">Loading members…</span>
          )}
          {memberships.map((member) => (
            <label className="checkbox-card" key={member.id}>
              <input
                type="checkbox"
                checked={participantIds.includes(member.id)}
                onChange={() => toggleParticipant(member.id)}
                disabled={member.status !== "ACTIVE" || member.id === currentMembershipId}
              />
              <span>
                <strong>{member.email}</strong>
                <small>
                  {member.id === currentMembershipId
                    ? "You · included automatically"
                    : member.status === "ACTIVE"
                      ? member.role === "SUPER_ADMIN"
                        ? "Super admin"
                        : "Member"
                      : "Suspended"}
                </small>
              </span>
            </label>
          ))}
        </div>
        {errors.participants && (
          <span className="field-error">{errors.participants}</span>
        )}
      </fieldset>

      <fieldset className="form-fieldset">
        <legend>Guest access</legend>
        <label className="checkbox-row" htmlFor="meeting-allow-guests">
          <input
            id="meeting-allow-guests"
            type="checkbox"
            checked={allowGuests}
            onChange={(event) => {
              const checked = event.target.checked;
              setAllowGuests(checked);
              if (!checked) setGuests([]);
            }}
            aria-invalid={Boolean(errors.allow_guests)}
          />
          <span>Allow guests to join with one-time guest links</span>
        </label>
        {errors.allow_guests && (
          <span className="field-error">{errors.allow_guests}</span>
        )}
        {allowGuests && (
          <div className="guest-list">
            {guests.map((guest, index) => (
              <div className="guest-row" key={index}>
                <div className="field">
                  <label htmlFor={`guest-name-${index}`}>Guest name</label>
                  <input
                    id={`guest-name-${index}`}
                    value={guest.name}
                    maxLength={160}
                    onChange={(event) =>
                      setGuests((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, name: event.target.value } : item,
                        ),
                      )
                    }
                    aria-invalid={Boolean(errors[`guest_name_${index}`])}
                  />
                  {errors[`guest_name_${index}`] && (
                    <span className="field-error">{errors[`guest_name_${index}`]}</span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor={`guest-email-${index}`}>Guest email</label>
                  <input
                    id={`guest-email-${index}`}
                    type="email"
                    value={guest.email}
                    maxLength={254}
                    onChange={(event) =>
                      setGuests((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, email: event.target.value } : item,
                        ),
                      )
                    }
                    aria-invalid={Boolean(errors[`guest_email_${index}`])}
                  />
                  {errors[`guest_email_${index}`] && (
                    <span className="field-error">{errors[`guest_email_${index}`]}</span>
                  )}
                </div>
                <button
                  className="secondary-button guest-remove"
                  type="button"
                  onClick={() => setGuests((current) => current.filter((_, i) => i !== index))}
                  aria-label={`Remove guest ${index + 1}`}
                >
                  Remove
                </button>
              </div>
            ))}
            {guests.length < 50 && (
              <button
                className="secondary-button"
                type="button"
                onClick={() => setGuests((current) => [...current, { name: "", email: "" }])}
              >
                <Icon name="plus" size={16} />
                Add guest
              </button>
            )}
            {errors.guests && <span className="field-error">{errors.guests}</span>}
          </div>
        )}
      </fieldset>

      {generalError && (
        <p className="form-error" role="alert">{generalError}</p>
      )}

      <div className="form-actions">
        <button className="primary-button" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Scheduling…" : "Schedule meeting"}
        </button>
        <Link className="secondary-button link-button" href="/meetings">
          Cancel
        </Link>
      </div>
    </form>
  );
}

function MeetingCreatedPanel({
  created,
  onCreateAnother,
}: {
  created: CreatedMeeting;
  onCreateAnother: () => void;
}) {
  return (
    <section className="panel meeting-created-panel" aria-labelledby="meeting-created-title">
      <span className="success-mark" aria-hidden="true" />
      <div>
        <h2 id="meeting-created-title">Meeting scheduled</h2>
        <p>
          {formatDateTime(created.startsAt)} · Status: {created.status}. Room provisioning is
          queued and will be handled by the backend worker.
        </p>
      </div>
      {created.guestCapabilities.length > 0 && (
        <div className="guest-link-panel">
          <h3>One-time guest links</h3>
          <p>
            These links contain guest access tokens and are shown only once. Share each link
            only with its intended guest.
          </p>
          <ul>
            {created.guestCapabilities.map((item) => (
              <li key={item.capabilityId}>
                <span>{item.email}</span>
                <Link className="text-link-arrow" href={item.guestUrl} target="_blank" rel="noreferrer">
                  Open guest link
                  <Icon name="external" size={15} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="form-actions">
        <Link className="primary-button link-button" href={`/meetings/${created.id}`}>
          View meeting
          <Icon name="arrow-right" size={17} />
        </Link>
        <button className="secondary-button" type="button" onClick={onCreateAnother}>
          Schedule another
        </button>
      </div>
    </section>
  );
}
