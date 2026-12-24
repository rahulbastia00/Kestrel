import { meetingStatusMeta } from "@/lib/meetings/format";
import type { MeetingStatus } from "@/lib/meetings/types";

export function MeetingStatusBadge({ status }: { status: MeetingStatus }) {
  const meta = meetingStatusMeta(status);
  return (
    <span className={`status-pill meeting-status tone-${meta.tone}`} title={meta.description}>
      <span aria-hidden="true" className="meeting-status-symbol">
        {meta.symbol}
      </span>
      {meta.label}
    </span>
  );
}
