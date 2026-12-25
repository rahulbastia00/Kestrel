export type MeetingLaunchWindow = Pick<Window, "close" | "location">;

export function reserveMeetingTab(): MeetingLaunchWindow | null {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  return tab;
}

export function openMeetingTab(tab: MeetingLaunchWindow | null, meetingId: string): boolean {
  if (!tab) return false;
  tab.location.replace(`/meetings/${encodeURIComponent(meetingId)}?join=1`);
  return true;
}

export function closeMeetingTab(tab: MeetingLaunchWindow | null): void {
  tab?.close();
}
