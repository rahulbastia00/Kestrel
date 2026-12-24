"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { InstantMeetingButton } from "@/components/meetings/instant-meeting-button";
import { MeetingStatusBadge } from "@/components/meetings/meeting-status";
import { ManagementEmpty, ManagementError, ManagementLoading } from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import {
  formatDateTime,
  formatDuration,
  meetingTitle,
} from "@/lib/meetings/format";
import type { MeetingRecord, MeetingStatus, MeetingType } from "@/lib/meetings/types";
import { useAllMeetings } from "@/lib/meetings/use-all-meetings";

const PAGE_SIZE = 10;

type TimeFilter = "upcoming" | "past" | "all";
type TypeFilter = "all" | MeetingType;
type StatusFilter = "all" | MeetingStatus;

export function MeetingsManager() {
  const state = useAllMeetings();
  const [query, setQuery] = useState("");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);

  const filtered = useMemo(
    () =>
      filterMeetings(state.data ?? [], {
        query,
        time: timeFilter,
        type: typeFilter,
        status: statusFilter,
      }),
    [query, state.data, statusFilter, timeFilter, typeFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function updateFilter<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setPage(1);
  }

  return (
    <div className="management-stack">
      <section className="panel meeting-toolbar" aria-label="Meeting filters">
        <div className="meeting-search-row">
          <div className="search-input-wrap">
            <Icon name="search" size={18} />
            <label className="sr-only" htmlFor="meeting-search">Search meetings</label>
            <input
              id="meeting-search"
              type="search"
              placeholder="Search agenda, type, or status"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="filter-select">
            <label htmlFor="meeting-time-filter">Time</label>
            <select
              id="meeting-time-filter"
              value={timeFilter}
              onChange={(event) => updateFilter<TimeFilter>(setTimeFilter, event.target.value as TimeFilter)}
            >
              <option value="all">All times</option>
              <option value="upcoming">Upcoming</option>
              <option value="past">Past</option>
            </select>
          </div>
          <div className="filter-select">
            <label htmlFor="meeting-type-filter">Type</label>
            <select
              id="meeting-type-filter"
              value={typeFilter}
              onChange={(event) => updateFilter<TypeFilter>(setTypeFilter, event.target.value as TypeFilter)}
            >
              <option value="all">All types</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="INSTANT">Instant</option>
            </select>
          </div>
          <div className="filter-select">
            <label htmlFor="meeting-status-filter">Status</label>
            <select
              id="meeting-status-filter"
              value={statusFilter}
              onChange={(event) => updateFilter<StatusFilter>(setStatusFilter, event.target.value as StatusFilter)}
            >
              <option value="all">All statuses</option>
              <option value="PROVISIONING">Provisioning</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="READY">Ready</option>
              <option value="ACTIVE">Active</option>
              <option value="ENDED">Ended</option>
              <option value="CANCELED">Canceled</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>
        </div>
        <div className="meeting-toolbar-foot">
          <span className="form-context-note">
            {(state.data?.length ?? 0) === 0
              ? "No meeting records yet."
              : `${filtered.length} of ${state.data?.length ?? 0} meetings shown.`}
          </span>
          <div className="meeting-toolbar-actions">
            <InstantMeetingButton className="secondary-button" label="Instant meeting" />
            <Link className="primary-button link-button" href="/meetings/new">
              <Icon name="schedule" size={17} />
              Schedule meeting
            </Link>
          </div>
        </div>
      </section>

      <section className="panel management-panel" aria-labelledby="meetings-list-title">
        <div className="section-heading">
          <div>
            <h2 id="meetings-list-title">Meetings</h2>
            <p>All meeting records in the selected organization, newest start time first.</p>
          </div>
          {state.data && <span className="count-badge">{state.data.length} total</span>}
        </div>

        {state.loading && <ManagementLoading label="Loading meetings…" />}
        {state.error && (
          <ManagementError
            status={state.error.status}
            message={state.error.message}
            onRetry={state.reload}
          />
        )}
        {state.data && state.data.length === 0 && (
          <ManagementEmpty icon="video" title="No meetings yet">
            Schedule a meeting or start an instant meeting to see it listed here.
          </ManagementEmpty>
        )}
        {state.data && state.data.length > 0 && filtered.length === 0 && (
          <ManagementEmpty icon="search" title="No meetings match these filters">
            Try clearing the search or changing the time, type, or status filters.
          </ManagementEmpty>
        )}
        {state.data && filtered.length > 0 && (
          <>
            <div className="management-list">
              <div className="management-list-head meeting-list-grid" aria-hidden="true">
                <span>Meeting</span>
                <span>Type</span>
                <span>Status</span>
                <span>Starts</span>
                <span>Duration</span>
              </div>
              <ul className="management-rows">
                {visible.map((meeting) => (
                  <li className="management-row meeting-list-grid" key={meeting.id}>
                    <div className="row-primary">
                      <span className="mini-avatar" aria-hidden="true">
                        <Icon name="video" size={15} />
                      </span>
                      <div className="row-title">
                        <Link className="row-email meeting-link" href={`/meetings/${meeting.id}`}>
                          {meetingTitle(meeting)}
                        </Link>
                      </div>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Type</span>
                      <span className="row-value">
                        {meeting.meetingType === "INSTANT" ? "Instant" : "Scheduled"}
                      </span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Status</span>
                      <MeetingStatusBadge status={meeting.status} />
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Starts</span>
                      <span className="row-value">{formatDateTime(meeting.startsAt)}</span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Duration</span>
                      <span className="row-value">
                        {formatDuration(meeting.startsAt, meeting.endsAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <nav className="pagination" aria-label="Meetings pagination">
              <p className="pagination-summary">
                Page {safePage} of {totalPages} · {filtered.length} meetings
              </p>
              {totalPages > 1 && (
                <div className="pagination-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </button>
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  >
                    Next
                  </button>
                </div>
              )}
            </nav>
          </>
        )}
      </section>
    </div>
  );
}

export function filterMeetings(
  meetings: MeetingRecord[],
  options: { query?: string; type?: TypeFilter; status?: StatusFilter; time?: TimeFilter; now?: number },
): MeetingRecord[] {
  const needle = (options.query ?? "").trim().toLowerCase();
  const now = options.now ?? Date.now();
  return meetings.filter((meeting) => {
    if (needle && !`${meeting.agenda} ${meeting.meetingType} ${meeting.status}`.toLowerCase().includes(needle)) {
      return false;
    }
    if (options.type && options.type !== "all" && meeting.meetingType !== options.type) return false;
    if (options.status && options.status !== "all" && meeting.status !== options.status) return false;
    const end = new Date(meeting.endsAt).getTime();
    if (options.time === "upcoming") {
      return !["CANCELED", "ENDED", "FAILED"].includes(meeting.status) && end >= now;
    }
    if (options.time === "past") {
      return ["CANCELED", "ENDED", "FAILED"].includes(meeting.status) || end < now;
    }
    return true;
  });
}
