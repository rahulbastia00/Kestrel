import { MEETING_STATUS_META, type MeetingRecord, type MeetingStatus } from "@/lib/meetings/types";

export function meetingStatusMeta(status: MeetingStatus) {
  return MEETING_STATUS_META[status];
}

export function meetingTitle(meeting: Pick<MeetingRecord, "agenda" | "meetingType">): string {
  const agenda = meeting.agenda.trim();
  if (agenda) return agenda.split("\n")[0] ?? agenda;
  return meeting.meetingType === "INSTANT" ? "Instant meeting" : "Scheduled meeting";
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    timeStyle: "short",
  }).format(date);
}

export function formatDateOnly(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
  }).format(date);
}

export function formatDuration(startsAt: string, endsAt: string): string {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return "—";
  const minutes = Math.round((end - start) / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return remaining === 0 ? `${hours} hr` : `${hours} hr ${remaining} min`;
}

export function localDateKey(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isUpcoming(meeting: MeetingRecord, now = Date.now()): boolean {
  if (["CANCELED", "ENDED", "FAILED"].includes(meeting.status)) return false;
  const end = new Date(meeting.endsAt).getTime();
  return Number.isFinite(end) && end >= now;
}

export function isActiveMeeting(meeting: MeetingRecord, now = Date.now()): boolean {
  if (!["PROVISIONING", "READY", "ACTIVE"].includes(meeting.status)) return false;
  const start = new Date(meeting.startsAt).getTime();
  const end = new Date(meeting.endsAt).getTime();
  return Number.isFinite(start) && Number.isFinite(end) && start <= now && now <= end;
}

export function toDateTimeLocalValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function defaultScheduleInputs(): { startsAt: string; endsAt: string } {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(10, 0, 0, 0);
  const end = new Date(start);
  end.setHours(11, 0, 0, 0);
  return {
    startsAt: toDateTimeLocalValue(start),
    endsAt: toDateTimeLocalValue(end),
  };
}
