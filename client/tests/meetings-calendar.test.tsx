import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MeetingDetail } from "@/components/meetings/meeting-detail";
import { buildCalendarEvents, filterCalendarMeetings } from "@/components/meetings/meeting-calendar";
import { GuestJoinForm } from "@/components/meetings/guest-join-form";
import { ScheduleMeetingForm } from "@/components/meetings/schedule-meeting-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { parseMeeting, parseMeetingPage } from "@/lib/meetings/api";
import {
  formatDuration,
  meetingTitle,
  toDateTimeLocalValue,
} from "@/lib/meetings/format";
import type { MeetingRecord } from "@/lib/meetings/types";

const MEETING_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORG_ID = "11111111-1111-4111-8111-111111111111";
const MEMBERSHIP_A = "22222222-2222-4222-8222-222222222222";
const MEMBERSHIP_B = "33333333-3333-4333-8333-333333333333";

function jsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  };
}

function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results };
}

function apiMeeting(overrides: Record<string, unknown> = {}) {
  return {
    id: MEETING_ID,
    organization_id: ORG_ID,
    created_by_id: 7,
    meeting_type: "SCHEDULED",
    status: "SCHEDULED",
    allow_guests: false,
    starts_at: "2099-12-24T15:00:00.000Z",
    ends_at: "2099-12-24T16:00:00.000Z",
    agenda: "Quarterly planning\nSecond line",
    room_name: "kstl-aaaaaaaa",
    participants: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        name: "Alex Founder",
        email: "alex@example.com",
        user_id: 7,
        created_at: "2026-12-24T10:00:00Z",
      },
    ],
    created_at: "2026-12-24T10:00:00Z",
    updated_at: "2026-12-24T10:00:00Z",
    ...overrides,
  };
}

function meetingRecord(overrides: Partial<MeetingRecord> = {}): MeetingRecord {
  const parsed = parseMeeting(apiMeeting());
  if (!parsed) throw new Error("fixture invalid");
  return { ...parsed, ...overrides };
}

describe("Meetings contracts and calendar helpers", () => {
  it("validates meeting payloads and page metadata from the backend contract", () => {
    const parsed = parseMeeting(apiMeeting());
    expect(parsed).toMatchObject({
      id: MEETING_ID,
      meetingType: "SCHEDULED",
      status: "SCHEDULED",
      agenda: "Quarterly planning\nSecond line",
    });
    expect(parsed?.participants[0]?.email).toBe("alex@example.com");
    expect(parseMeeting(apiMeeting({ status: "BROKEN" }))).toBeNull();
    expect(parseMeeting(apiMeeting({ starts_at: null }))).toBeNull();
    expect(parseMeeting({ ...apiMeeting(), participants: [{ id: "bad" }] })).toBeNull();
    expect(parseMeetingPage({ count: 1, next: null, previous: null, results: [apiMeeting()] })).toEqual({
      count: 1,
      hasNext: false,
      hasPrevious: false,
      results: [parsed],
    });
    expect(parseMeetingPage({ count: "1", next: null, previous: null, results: [] })).toBeNull();
  });

  it("formats meeting titles, durations, and local datetime inputs from real fields", () => {
    const meeting = meetingRecord();
    expect(meetingTitle(meeting)).toBe("Quarterly planning");
    expect(meetingTitle(meetingRecord({ agenda: "  " }))).toBe("Scheduled meeting");
    expect(meetingTitle(meetingRecord({ meetingType: "INSTANT", agenda: "" }))).toBe("Instant meeting");
    expect(formatDuration("2026-12-24T10:00:00Z", "2026-12-24T11:30:00Z")).toBe("1 hr 30 min");
    expect(formatDuration("2026-12-24T10:00:00Z", "2026-12-24T10:00:00Z")).toBe("—");
    expect(toDateTimeLocalValue(new Date(2026, 11, 24, 9, 5))).toBe("2026-12-24T09:05");
  });

  it("filters calendar meetings and builds non-color-only event labels", () => {
    const now = new Date("2026-12-24T12:00:00Z").getTime();
    const upcoming = meetingRecord({
      id: MEETING_ID,
      startsAt: "2026-12-25T10:00:00Z",
      endsAt: "2026-12-25T11:00:00Z",
    });
    const canceled = meetingRecord({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      status: "CANCELED",
      meetingType: "INSTANT",
      agenda: "Cancelled sync",
    });
    expect(filterCalendarMeetings([upcoming, canceled], { now, status: "upcoming" })).toEqual([upcoming]);
    expect(filterCalendarMeetings([upcoming, canceled], { now, query: "cancelled" })).toEqual([canceled]);
    expect(filterCalendarMeetings([upcoming, canceled], { now, type: "INSTANT" })).toEqual([canceled]);
    const events = buildCalendarEvents([upcoming, canceled]);
    expect(events[0]?.title).toBe("○ Quarterly planning");
    expect(events[1]?.title).toBe("× Cancelled sync");
    expect(events[1]?.extendedProps).toEqual({ status: "CANCELED" });
  });
});

describe("Meetings UI flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, "", "/");
  });

  it("shows a meeting detail, cancels it after confirmation, and does not claim room access early", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        expect(url).toBe(`/api/kestrel/organizations/meetings/${MEETING_ID}/cancel`);
        return jsonResponse(apiMeeting({ status: "CANCELED" }));
      }
      expect(url).toBe(`/api/kestrel/organizations/meetings/${MEETING_ID}`);
      return jsonResponse(apiMeeting());
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<MeetingDetail meetingId={MEETING_ID} currentUserId={7} canManageAny={false} />);

    expect(await screen.findByText("Quarterly planning")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join meeting/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel meeting" }));
    expect(screen.getByRole("dialog", { name: "Cancel this meeting?" })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Cancel meeting" })[1]);
    expect(await screen.findByText(/Meeting canceled/)).toBeInTheDocument();
    expect(screen.getByText("Canceled")).toBeInTheDocument();
  });

  it("disables cancellation for members who are not the creator or a super admin", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(apiMeeting())));
    render(<MeetingDetail meetingId={MEETING_ID} currentUserId={99} canManageAny={false} />);
    expect(await screen.findByText("Quarterly planning")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel meeting" })).not.toBeInTheDocument();
  });

  it("schedules a meeting with validated guest details and displays one-time guest links", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        expect(url).toBe("/api/kestrel/organizations/meetings");
        return jsonResponse(
          {
            ...apiMeeting({
              allow_guests: true,
              agenda: "Client review",
            }),
            guest_capabilities: [
              {
                capability_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                email: "guest@example.com",
                guest_url:
                  "https://kestrel.test/meeting/guest?organization_id=11111111-1111-4111-8111-111111111111&capability_id=cccccccc-cccc-4ccc-8ccc-cccccccccccc#token=secret",
              },
            ],
          },
          201,
        );
      }
      if (url.includes("/organizations/memberships")) {
        return jsonResponse(
          page([
            {
              id: MEMBERSHIP_A,
              email: "admin@example.com",
              role: "SUPER_ADMIN",
              status: "ACTIVE",
              group_ids: [],
              created_at: "2026-12-24T00:00:00Z",
            },
            {
              id: MEMBERSHIP_B,
              email: "member@example.com",
              role: "MEMBER",
              status: "ACTIVE",
              group_ids: [],
              created_at: "2026-12-24T00:00:00Z",
            },
          ]),
        );
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ScheduleMeetingForm currentMembershipId={MEMBERSHIP_A} />);
    expect(await screen.findByText("member@example.com")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Agenda/), { target: { value: "Client review" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /member@example\.com/ }));
    fireEvent.click(screen.getByLabelText("Allow guests to join with one-time guest links"));
    fireEvent.click(screen.getByRole("button", { name: "Add guest" }));
    fireEvent.change(screen.getByLabelText("Guest name"), { target: { value: "Pat Guest" } });
    fireEvent.change(screen.getByLabelText("Guest email"), { target: { value: "Guest@Example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Schedule meeting" }));

    expect(await screen.findByRole("heading", { name: "Meeting scheduled" })).toBeInTheDocument();
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    const body = JSON.parse(String(postCall?.[1]?.body));
    expect(body).toMatchObject({
      meeting_type: "SCHEDULED",
      allow_guests: true,
      agenda: "Client review",
      participant_membership_ids: [MEMBERSHIP_B],
      guests: [{ name: "Pat Guest", email: "guest@example.com" }],
    });
    expect(screen.getByRole("link", { name: /Open guest link/ })).toHaveAttribute(
      "href",
      expect.stringContaining("#token=secret"),
    );
  });

  it("requests guest room access from the public backend route using the URL fragment token", async () => {
    window.history.replaceState(
      null,
      "",
      "/meeting/guest?organization_id=11111111-1111-4111-8111-111111111111&capability_id=cccccccc-cccc-4ccc-8ccc-cccccccccccc#token=guest-secret",
    );
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("/api/kestrel/meetings/guest-room-token");
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({
        organization_id: ORG_ID,
        capability_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        token: "guest-secret",
      });
      return jsonResponse({ token: "livekit-token", url: "wss://livekit.example", expires_in: 300 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <GuestJoinForm
        organizationId={ORG_ID}
        capabilityId="cccccccc-cccc-4ccc-8ccc-cccccccccccc"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Continue to meeting" }));
    expect(await screen.findByText("Guest room access issued")).toBeInTheDocument();
    expect(screen.getByText("livekit-token")).toBeInTheDocument();
    expect(screen.getByText("wss://livekit.example")).toBeInTheDocument();
  });

  it("requires confirmation before invoking a destructive dialog action and supports Escape", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog
        open
        title="Remove member?"
        description="This cannot be undone."
        confirmLabel="Remove"
        destructive
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    rerender(
      <ConfirmDialog
        open={false}
        title="Remove member?"
        description="This cannot be undone."
        confirmLabel="Remove"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
