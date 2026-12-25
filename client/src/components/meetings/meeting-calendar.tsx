"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";

import type {
  EventClickArg,
  EventDropArg,
  EventInput,
} from "@fullcalendar/core";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin, { type EventResizeDoneArg } from "@fullcalendar/interaction";
import multiMonthPlugin from "@fullcalendar/multimonth";
import timeGridPlugin from "@fullcalendar/timegrid";

import { ManagementEmpty, ManagementError, ManagementLoading } from "@/components/app/management-ui";
import { MeetingStatusBadge } from "@/components/meetings/meeting-status";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import {
  formatDateTime,
  formatDuration,
  meetingStatusMeta,
  meetingTitle,
} from "@/lib/meetings/format";
import { rescheduleMeeting } from "@/lib/meetings/api";
import {
  MEETING_STATUS_META,
  type MeetingRecord,
  type MeetingStatus,
  type MeetingType,
} from "@/lib/meetings/types";
import { useAllMeetings } from "@/lib/meetings/use-all-meetings";

const FullCalendar = dynamic(() => import("@fullcalendar/react"), {
  ssr: false,
  loading: () => <ManagementLoading label="Loading calendar…" />,
});

type CalendarStatusFilter = "all" | "upcoming" | "active" | "ended" | "canceled";
type CalendarTypeFilter = "all" | MeetingType;

const TONE_COLORS: Record<string, { background: string; border: string; text: string }> = {
  info: { background: "#e9f2fe", border: "#1868db", text: "#164f9f" },
  positive: { background: "#e8f5ee", border: "#1c6b46", text: "#1c6b46" },
  warning: { background: "#fff4df", border: "#8a5200", text: "#704300" },
  danger: { background: "#fff1f0", border: "#a62424", text: "#a62424" },
  neutral: { background: "#f0f1f2", border: "#666a72", text: "#4d5058" },
};

export function filterCalendarMeetings(
  meetings: MeetingRecord[],
  options: {
    query?: string;
    status?: CalendarStatusFilter;
    type?: CalendarTypeFilter;
    now?: number;
  },
): MeetingRecord[] {
  const needle = (options.query ?? "").trim().toLowerCase();
  const now = options.now ?? Date.now();
  return meetings.filter((meeting) => {
    if (
      needle &&
      !`${meeting.agenda} ${meetingTitle(meeting)} ${meeting.status}`.toLowerCase().includes(needle)
    ) {
      return false;
    }
    if (options.type && options.type !== "all" && meeting.meetingType !== options.type) {
      return false;
    }
    const status = options.status ?? "all";
    if (status === "all") return true;
    if (status === "upcoming") {
      return (
        !["CANCELED", "ENDED", "FAILED"].includes(meeting.status) &&
        new Date(meeting.endsAt).getTime() >= now
      );
    }
    if (status === "active") {
      return ["PROVISIONING", "READY", "ACTIVE"].includes(meeting.status);
    }
    if (status === "ended") return meeting.status === "ENDED";
    return meeting.status === "CANCELED";
  });
}

export function buildCalendarEvents(
  meetings: MeetingRecord[],
  currentUserId: number,
  canManageAny: boolean,
): EventInput[] {
  return meetings.map((meeting) => {
    const meta = meetingStatusMeta(meeting.status);
    const colors = TONE_COLORS[meta.tone] ?? TONE_COLORS.neutral;
    return {
      id: meeting.id,
      title: `${meta.symbol} ${meetingTitle(meeting)}`,
      start: meeting.startsAt,
      end: meeting.endsAt,
      backgroundColor: colors.background,
      borderColor: colors.border,
      textColor: colors.text,
      classNames: [`meeting-event`, `meeting-event--${meeting.status.toLowerCase()}`],
      extendedProps: {
        status: meeting.status,
        canReschedule: meeting.status === "SCHEDULED" &&
          (meeting.createdById === currentUserId || canManageAny),
      },
    };
  });
}

export function MeetingCalendar({
  currentUserId,
  canManageAny,
}: {
  currentUserId: number;
  canManageAny: boolean;
}) {
  const meetingsState = useAllMeetings("We couldn't load the meeting calendar.");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<CalendarStatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<CalendarTypeFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rangeLabel, setRangeLabel] = useState("");
  const [rescheduleError, setRescheduleError] = useState("");
  const [rescheduling, setRescheduling] = useState(false);

  const filtered = useMemo(
    () =>
      filterCalendarMeetings(meetingsState.data ?? [], {
        query,
        status: statusFilter,
        type: typeFilter,
      }),
    [meetingsState.data, query, statusFilter, typeFilter],
  );

  const selected = useMemo(
    () => (meetingsState.data ?? []).find((meeting) => meeting.id === selectedId) ?? null,
    [meetingsState.data, selectedId],
  );

  const events = useMemo<EventInput[]>(
    () => buildCalendarEvents(filtered, currentUserId, canManageAny),
    [filtered, currentUserId, canManageAny],
  );

  function handleEventClick(arg: EventClickArg) {
    setSelectedId(arg.event.id);
  }

  async function handleReschedule(arg: EventDropArg | EventResizeDoneArg) {
    if (!arg.event.start || !arg.event.end) {
      arg.revert();
      return;
    }
    setRescheduling(true);
    setRescheduleError("");
    const result = await rescheduleMeeting(
      arg.event.id,
      arg.event.start.toISOString(),
      arg.event.end.toISOString(),
    );
    setRescheduling(false);
    if (!result.ok) {
      arg.revert();
      setRescheduleError(apiErrorMessage(result.body, "We couldn't reschedule this meeting."));
      return;
    }
    meetingsState.reload();
  }

  return (
    <div className="management-stack">
      <section className="panel meeting-toolbar" aria-label="Calendar filters">
        <div className="meeting-search-row">
          <div className="search-input-wrap">
            <Icon name="search" size={18} />
            <label className="sr-only" htmlFor="calendar-search">Search calendar meetings</label>
            <input
              id="calendar-search"
              type="search"
              placeholder="Search meeting agenda or status"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="filter-select">
            <label htmlFor="calendar-status-filter">Status</label>
            <select
              id="calendar-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as CalendarStatusFilter)}
            >
              <option value="all">All statuses</option>
              <option value="upcoming">Upcoming</option>
              <option value="active">Active / provisioning</option>
              <option value="ended">Ended</option>
              <option value="canceled">Canceled</option>
            </select>
          </div>
          <div className="filter-select">
            <label htmlFor="calendar-type-filter">Type</label>
            <select
              id="calendar-type-filter"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as CalendarTypeFilter)}
            >
              <option value="all">All types</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="INSTANT">Instant</option>
            </select>
          </div>
        </div>
        <div className="meeting-toolbar-foot">
          <div className="meeting-toolbar-meta">
            <div className="calendar-legend" aria-label="Meeting status legend">
              {(Object.keys(MEETING_STATUS_META) as MeetingStatus[]).map((status) => (
                <span className="calendar-legend-item" key={status}>
                  <span aria-hidden="true">{MEETING_STATUS_META[status].symbol}</span>
                  {MEETING_STATUS_META[status].label}
                </span>
              ))}
            </div>
            <span className="form-context-note">
              {meetingsState.data
                ? `${filtered.length} of ${meetingsState.data.length} meetings visible.`
                : "Loading meeting records."}
              {rangeLabel ? ` ${rangeLabel}` : ""}
            </span>
          </div>
          <div className="meeting-toolbar-actions">
            <Link className="primary-button link-button" href="/meetings/new">
              <Icon name="schedule" size={17} />
              Schedule meeting
            </Link>
          </div>
        </div>
        <p className="form-context-note">
          Drag scheduled meetings to change their time. Only the creator or a workspace admin can
          reschedule them.
        </p>
        {rescheduleError && <p className="form-error" role="alert">{rescheduleError}</p>}
      </section>

      {meetingsState.loading && (
        <section className="panel">
          <ManagementLoading label="Loading calendar meetings…" />
        </section>
      )}
      {meetingsState.error && (
        <section className="panel">
          <ManagementError
            status={meetingsState.error.status}
            message={meetingsState.error.message}
            onRetry={meetingsState.reload}
          />
        </section>
      )}
      {meetingsState.data && meetingsState.data.length === 0 && (
        <section className="panel">
          <ManagementEmpty icon="calendar" title="No meetings on the calendar yet">
            Schedule a meeting and it will appear on your month, week, day, and year views.
          </ManagementEmpty>
        </section>
      )}

      {meetingsState.data && meetingsState.data.length > 0 && (
        <div className={`calendar-layout${selected ? " has-details" : ""}`}>
          <section className="panel fullcalendar-panel" aria-label="Meetings calendar">
            {filtered.length === 0 && (
              <p className="panel-note" role="status">
                No meetings match the current filters. Adjust the filters to see events.
              </p>
            )}
            <FullCalendar
              aspectRatio={1.55}
              buttonText={{
                today: "Today",
                month: "Month",
                week: "Week",
                day: "Day",
                multiMonthYear: "Year",
              }}
              datesSet={(arg) => setRangeLabel(arg.view.title)}
              dayMaxEvents={3}
              editable
              eventAllow={(_, event) =>
                !rescheduling && event?.extendedProps.canReschedule === true
              }
              eventClick={handleEventClick}
              eventDrop={(arg) => void handleReschedule(arg)}
              eventResize={(arg) => void handleReschedule(arg)}
              eventDisplay="block"
              events={events}
              headerToolbar={{
                left: "prev,next today",
                center: "title",
                right: "dayGridMonth,timeGridWeek,timeGridDay,multiMonthYear",
              }}
              height="auto"
              initialView="dayGridMonth"
              nowIndicator
              plugins={[dayGridPlugin, interactionPlugin, timeGridPlugin, multiMonthPlugin]}
              selectable={false}
            />
          </section>

          {selected && (
            <aside className="panel calendar-detail-panel" aria-labelledby="calendar-detail-title">
              <div className="section-heading">
                <div>
                  <h2 id="calendar-detail-title">Event details</h2>
                  <p>From the organization meeting record.</p>
                </div>
                <button
                  className="icon-button compact-icon-button"
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Close event details"
                >
                  <Icon name="close" size={17} />
                </button>
              </div>
              <MeetingStatusBadge status={selected.status} />
              <h3>{meetingTitle(selected)}</h3>
              <dl className="status-list">
                <div>
                  <dt>Starts</dt>
                  <dd>{formatDateTime(selected.startsAt)}</dd>
                </div>
                <div>
                  <dt>Ends</dt>
                  <dd>{formatDateTime(selected.endsAt)}</dd>
                </div>
                <div>
                  <dt>Duration</dt>
                  <dd>{formatDuration(selected.startsAt, selected.endsAt)}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>{selected.meetingType === "INSTANT" ? "Instant" : "Scheduled"}</dd>
                </div>
                <div>
                  <dt>Participants</dt>
                  <dd>{selected.participants.length}</dd>
                </div>
                <div>
                  <dt>Guests allowed</dt>
                  <dd>{selected.allowGuests ? "Yes" : "No"}</dd>
                </div>
              </dl>
              {selected.agenda && <p className="calendar-detail-agenda">{selected.agenda}</p>}
              <Link className="primary-button link-button" href={`/meetings/${selected.id}`}>
                View meeting details
                <Icon name="arrow-right" size={16} />
              </Link>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
