"use client";

import { useMemo, useState } from "react";

import { localDateKey } from "@/lib/meetings/format";
import type { MeetingRecord } from "@/lib/meetings/types";

type RangeMode = "7" | "30" | "custom";

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseDateInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function dateInputValue(date: Date): string {
  return localDateKey(date);
}

function enumerateDays(from: Date, to: Date): Date[] {
  const days: Date[] = [];
  const cursor = new Date(from);
  while (cursor <= to && days.length <= 366) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

export function MeetingActivityChart({ meetings }: { meetings: MeetingRecord[] }) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [mode, setMode] = useState<RangeMode>("7");
  const [customFrom, setCustomFrom] = useState(() => {
    const date = startOfDay(new Date());
    date.setDate(date.getDate() - 6);
    return dateInputValue(date);
  });
  const [customTo, setCustomTo] = useState(() => dateInputValue(today));

  const range = useMemo(() => {
    if (mode === "custom") {
      const from = parseDateInput(customFrom);
      const to = parseDateInput(customTo);
      if (!from || !to) return { error: "Choose both a start and end date.", from: null, to: null };
      if (from > to) return { error: "The start date must be on or before the end date.", from: null, to: null };
      if (enumerateDays(from, to).length > 366) {
        return { error: "Choose a range of 366 days or fewer.", from: null, to: null };
      }
      return { error: "", from, to };
    }
    const days = mode === "7" ? 7 : 30;
    const from = startOfDay(today);
    from.setDate(from.getDate() - (days - 1));
    return { error: "", from, to: today };
  }, [customFrom, customTo, mode, today]);

  const chart = useMemo(() => {
    if (!range.from || !range.to) return { days: [], counts: new Map<string, number>(), total: 0 };
    const days = enumerateDays(range.from, range.to);
    const counts = new Map<string, number>();
    for (const day of days) counts.set(localDateKey(day), 0);
    let total = 0;
    for (const meeting of meetings) {
      const created = new Date(meeting.createdAt);
      if (Number.isNaN(created.getTime())) continue;
      const key = localDateKey(created);
      if (counts.has(key)) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        total += 1;
      }
    }
    return { days, counts, total };
  }, [meetings, range.from, range.to]);

  const maxCount = Math.max(1, ...chart.counts.values());
  const rangeLabel = range.from && range.to
    ? `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`
    : "Select a valid range";

  return (
    <section className="panel activity-panel" aria-labelledby="activity-title">
      <div className="activity-head">
        <div>
          <h2 id="activity-title">Meeting activity</h2>
          <p>Meetings created per day from your organization&apos;s real meeting records.</p>
        </div>
        <div className="segmented-control" role="group" aria-label="Meeting activity range">
          {(["7", "30", "custom"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={mode === value ? "is-active" : undefined}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              {value === "7" ? "7 days" : value === "30" ? "30 days" : "Custom"}
            </button>
          ))}
        </div>
      </div>

      {mode === "custom" && (
        <div className="activity-custom-range">
          <div className="field">
            <label htmlFor="activity-from">From</label>
            <input
              id="activity-from"
              type="date"
              value={customFrom}
              max={customTo || undefined}
              onChange={(event) => setCustomFrom(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="activity-to">To</label>
            <input
              id="activity-to"
              type="date"
              value={customTo}
              min={customFrom || undefined}
              onChange={(event) => setCustomTo(event.target.value)}
            />
          </div>
        </div>
      )}

      {range.error ? (
        <p className="form-error" role="alert">{range.error}</p>
      ) : (
        <>
          <div className="activity-summary">
            <strong>{chart.total}</strong>
            <span>
              {chart.total === 1 ? "meeting created" : "meetings created"} · {rangeLabel}
            </span>
          </div>
          <ol className="activity-chart" aria-label={`Meetings created per day, ${rangeLabel}`}>
            {chart.days.map((day) => {
              const key = localDateKey(day);
              const count = chart.counts.get(key) ?? 0;
              const height = count === 0 ? 0 : Math.max(8, Math.round((count / maxCount) * 100));
              const label = `${new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(day)}: ${count} ${count === 1 ? "meeting" : "meetings"}`;
              return (
                <li key={key} className="activity-day" title={label}>
                  <span className="sr-only">{label}</span>
                  <span className="activity-bar-track" aria-hidden="true">
                    <span
                      className={`activity-bar${count === 0 ? " is-empty" : ""}`}
                      style={{ height: count === 0 ? "0%" : `${height}%` }}
                    />
                  </span>
                  <span className="activity-tick" aria-hidden="true">
                    {chart.days.length <= 7 || day.getDate() === 1 || day.getDate() % 7 === 0
                      ? day.getDate()
                      : ""}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="activity-axis" aria-hidden="true">
            <span>{range.from ? formatShortDate(range.from) : ""}</span>
            <span>{range.to ? formatShortDate(range.to) : ""}</span>
          </div>
        </>
      )}
    </section>
  );
}

function formatShortDate(date: Date): string {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}
