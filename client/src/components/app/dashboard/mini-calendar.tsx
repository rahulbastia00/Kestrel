"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { MeetingStatusBadge } from "@/components/meetings/meeting-status";
import { Icon } from "@/components/ui/icon";
import { localDateKey, meetingStatusMeta, meetingTitle } from "@/lib/meetings/format";
import {
  MEETING_STATUS_META,
  type MeetingRecord,
  type MeetingStatus,
} from "@/lib/meetings/types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function monthStart(year: number, month: number): Date {
  return new Date(year, month, 1);
}

function buildMonthDays(month: Date): Array<Date | null> {
  const first = monthStart(month.getFullYear(), month.getMonth());
  const mondayOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: Array<Date | null> = [];
  for (let i = 0; i < mondayOffset; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(month.getFullYear(), month.getMonth(), day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function MiniCalendar({ meetings }: { meetings: MeetingRecord[] }) {
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date();
    return monthStart(now.getFullYear(), now.getMonth());
  });

  const byDay = useMemo(() => {
    const map = new Map<string, MeetingRecord[]>();
    for (const meeting of meetings) {
      const start = new Date(meeting.startsAt);
      if (Number.isNaN(start.getTime())) continue;
      const key = localDateKey(start);
      const list = map.get(key) ?? [];
      list.push(meeting);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    }
    return map;
  }, [meetings]);

  const statusesPresent = useMemo(() => {
    const set = new Set<MeetingStatus>();
    for (const meeting of meetings) set.add(meeting.status);
    return Array.from(set);
  }, [meetings]);

  const days = buildMonthDays(visibleMonth);
  const todayKey = localDateKey(new Date());
  const monthLabel = new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
  }).format(visibleMonth);

  function moveMonth(delta: number) {
    setVisibleMonth((current) => monthStart(current.getFullYear(), current.getMonth() + delta));
  }

  return (
    <section className="panel mini-calendar-panel" aria-labelledby="mini-calendar-title">
      <div className="mini-calendar-head">
        <div>
          <h2 id="mini-calendar-title">Calendar</h2>
          <p>Real scheduled and instant meetings.</p>
        </div>
        <div className="calendar-month-nav">
          <button
            className="icon-button compact-icon-button"
            type="button"
            onClick={() => moveMonth(-1)}
            aria-label="Previous month"
          >
            <Icon name="chevron-left" size={17} />
          </button>
          <strong aria-live="polite">{monthLabel}</strong>
          <button
            className="icon-button compact-icon-button"
            type="button"
            onClick={() => moveMonth(1)}
            aria-label="Next month"
          >
            <Icon name="chevron-right" size={17} />
          </button>
        </div>
      </div>

      <div className="mini-calendar-grid" role="grid" aria-label={`${monthLabel} meeting calendar`}>
        {WEEKDAYS.map((day) => (
          <div className="mini-calendar-weekday" role="columnheader" key={day}>
            {day.slice(0, 1)}
            <span className="sr-only">{day}</span>
          </div>
        ))}
        {days.map((day, index) => {
          if (!day) return <div className="mini-calendar-day is-empty" key={`empty-${index}`} />;
          const key = localDateKey(day);
          const dayMeetings = byDay.get(key) ?? [];
          const isToday = key === todayKey;
          return (
            <div
              className={`mini-calendar-day${isToday ? " is-today" : ""}`}
              role="gridcell"
              key={key}
              aria-label={`${new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(day)}${dayMeetings.length ? `, ${dayMeetings.length} ${dayMeetings.length === 1 ? "meeting" : "meetings"}` : ", no meetings"}`}
            >
              <span className="mini-calendar-date" aria-hidden="true">{day.getDate()}</span>
              <div className="mini-calendar-events" aria-hidden="true">
                {dayMeetings.slice(0, 2).map((meeting) => {
                  const meta = meetingStatusMeta(meeting.status);
                  return (
                    <span
                      className={`mini-event tone-${meta.tone}`}
                      key={meeting.id}
                      title={`${meta.label}: ${meetingTitle(meeting)}`}
                    >
                      <span className="mini-event-symbol">{meta.symbol}</span>
                      <span className="mini-event-title">{meetingTitle(meeting)}</span>
                    </span>
                  );
                })}
                {dayMeetings.length > 2 && (
                  <span className="mini-event-more">+{dayMeetings.length - 2} more</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {statusesPresent.length > 0 && (
        <div className="calendar-legend" aria-label="Meeting status legend">
          {statusesPresent.map((status) => (
            <span className="calendar-legend-item" key={status}>
              <span aria-hidden="true">{MEETING_STATUS_META[status].symbol}</span>
              {MEETING_STATUS_META[status].label}
            </span>
          ))}
        </div>
      )}

      <Link className="text-link-arrow mini-calendar-link" href="/calendar">
        View Full Calendar
        <Icon name="arrow-right" size={17} />
      </Link>
    </section>
  );
}

export function MeetingStatusLegend() {
  return (
    <div className="calendar-legend" aria-label="Meeting status legend">
      {(Object.keys(MEETING_STATUS_META) as MeetingStatus[]).map((status) => (
        <span className="calendar-legend-item" key={status}>
          <span aria-hidden="true">{MEETING_STATUS_META[status].symbol}</span>
          {MEETING_STATUS_META[status].label}
        </span>
      ))}
    </div>
  );
}

export { MeetingStatusBadge };
