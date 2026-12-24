import { isUpcoming } from "@/lib/meetings/format";
import type { MeetingRecord } from "@/lib/meetings/types";

export function summarizeMeetings(meetings: MeetingRecord[], now = Date.now()) {
  const upcoming = meetings
    .filter((meeting) => isUpcoming(meeting, now))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const recent = meetings
    .filter((meeting) => !isUpcoming(meeting, now))
    .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime());
  return {
    upcoming,
    recent,
    activeCount: meetings.filter((meeting) =>
      ["PROVISIONING", "READY", "ACTIVE"].includes(meeting.status),
    ).length,
    completedCount: meetings.filter((meeting) => meeting.status === "ENDED").length,
    canceledCount: meetings.filter((meeting) => meeting.status === "CANCELED").length,
  };
}
