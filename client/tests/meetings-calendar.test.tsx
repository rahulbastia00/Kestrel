import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LiveKitRoom } from "@/components/meetings/livekit-room";
import { MeetingDetail } from "@/components/meetings/meeting-detail";
import { buildCalendarEvents, filterCalendarMeetings } from "@/components/meetings/meeting-calendar";
import { GuestJoinForm } from "@/components/meetings/guest-join-form";
import { ScheduleMeetingForm } from "@/components/meetings/schedule-meeting-form";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  inviteMeetingParticipants,
  parseMeeting,
  parseMeetingPage,
  rescheduleMeeting,
} from "@/lib/meetings/api";
import { externalRoomUrl } from "@/lib/meetings/livekit";
import {
  formatDuration,
  meetingTitle,
  toDateTimeLocalValue,
} from "@/lib/meetings/format";
import type { MeetingRecord } from "@/lib/meetings/types";


const livekitMock = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;

  class MockLocalParticipant {
    identity = "participant-local";
    name = "Local participant";
    isLocal = true;
    isSpeaking = false;
    isMicrophoneEnabled = false;
    isCameraEnabled = false;
    isScreenShareEnabled = false;
    trackPublications = new Map();
    getTrackPublication = vi.fn(() => undefined);
    setMicrophoneEnabled = vi.fn(async (enabled: boolean) => {
      this.isMicrophoneEnabled = enabled;
      return undefined;
    });
    setCameraEnabled = vi.fn(async (enabled: boolean) => {
      this.isCameraEnabled = enabled;
      return undefined;
    });
    setScreenShareEnabled = vi.fn(async (enabled: boolean) => {
      this.isScreenShareEnabled = enabled;
      return undefined;
    });
  }

  class MockRoom {
    static instances: MockRoom[] = [];
    listeners = new Map<string, Set<Handler>>();
    remoteParticipants = new Map();
    localParticipant = new MockLocalParticipant();
    options: unknown;
    connect = vi.fn(async () => undefined);
    disconnect = vi.fn(async () => {
      this.emit("disconnected");
    });
    on = vi.fn((event: string, handler: Handler) => {
      const handlers = this.listeners.get(event) ?? new Set<Handler>();
      handlers.add(handler);
      this.listeners.set(event, handlers);
      return this;
    });
    removeAllListeners = vi.fn(() => {
      this.listeners.clear();
    });
    emit(event: string, ...args: unknown[]) {
      for (const handler of this.listeners.get(event) ?? []) handler(...args);
    }
    constructor(options?: unknown) {
      this.options = options;
      MockRoom.instances.push(this);
    }
  }

  const RoomEvent = {
    ConnectionStateChanged: "connectionStateChanged",
    Connected: "connected",
    Reconnecting: "reconnecting",
    Reconnected: "reconnected",
    Disconnected: "disconnected",
    MediaDevicesError: "mediaDevicesError",
    ParticipantConnected: "participantConnected",
    ParticipantDisconnected: "participantDisconnected",
    ParticipantNameChanged: "participantNameChanged",
    ActiveSpeakersChanged: "activeSpeakersChanged",
    TrackPublished: "trackPublished",
    TrackUnpublished: "trackUnpublished",
    TrackSubscribed: "trackSubscribed",
    TrackUnsubscribed: "trackUnsubscribed",
    TrackMuted: "trackMuted",
    TrackUnmuted: "trackUnmuted",
    LocalTrackPublished: "localTrackPublished",
    LocalTrackUnpublished: "localTrackUnpublished",
  };
  const ConnectionState = {
    Disconnected: "disconnected",
    Connecting: "connecting",
    Connected: "connected",
    Reconnecting: "reconnecting",
    SignalReconnecting: "signalReconnecting",
  };
  const Track = {
    Source: {
      Camera: "camera",
      Microphone: "microphone",
      ScreenShare: "screen_share",
      ScreenShareAudio: "screen_share_audio",
    },
  };
  return { MockRoom, RoomEvent, ConnectionState, Track };
});

vi.mock("livekit-client", () => ({
  Room: livekitMock.MockRoom,
  RoomEvent: livekitMock.RoomEvent,
  ConnectionState: livekitMock.ConnectionState,
  Track: livekitMock.Track,
}));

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
  it("builds the LiveKit Meet custom URL with its documented parameter names", () => {
    const url = new URL(externalRoomUrl("wss://livekit.example", "livekit-token"));

    expect(url.origin + url.pathname).toBe("https://meet.livekit.io/custom");
    expect(url.searchParams.get("liveKitUrl")).toBe("wss://livekit.example");
    expect(url.searchParams.get("token")).toBe("livekit-token");
    expect(url.searchParams.has("url")).toBe(false);
  });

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
    const events = buildCalendarEvents([upcoming, canceled], 7, false);
    expect(events[0]?.title).toBe("○ Quarterly planning");
    expect(events[1]?.title).toBe("× Cancelled sync");
    expect(events[0]?.extendedProps).toEqual({ status: "SCHEDULED", canReschedule: true });
    expect(events[1]?.extendedProps).toEqual({ status: "CANCELED", canReschedule: false });
  });

  it("PATCHes a scheduled meeting and parses the updated backend record", async () => {
    const updatedStart = "2099-12-25T15:00:00.000Z";
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(`/api/kestrel/organizations/meetings/${MEETING_ID}`);
      expect(init?.method).toBe("PATCH");
      expect(JSON.parse(String(init?.body))).toEqual({
        starts_at: updatedStart,
        ends_at: "2099-12-25T16:00:00.000Z",
      });
      return jsonResponse(apiMeeting({ starts_at: updatedStart, ends_at: "2099-12-25T16:00:00.000Z" }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await rescheduleMeeting(
      MEETING_ID,
      updatedStart,
      "2099-12-25T16:00:00.000Z",
    );

    expect(result.ok && result.data.startsAt).toBe(updatedStart);
  });

  it("POSTs participant additions and reads only newly returned guest links", async () => {
    const guestUrl = "http://localhost:3000/meeting/guest?capability_id=cap#token=once";
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({
        participant_membership_ids: ["membership-id"],
        guests: [{ name: "Guest One", email: "guest@example.com" }],
      });
      return jsonResponse(apiMeeting({
        allow_guests: true,
        guest_capabilities: [{
          capability_id: "capability-id",
          email: "guest@example.com",
          guest_url: guestUrl,
        }],
      }), 201);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await inviteMeetingParticipants(MEETING_ID, {
      participantMembershipIds: ["membership-id"],
      guests: [{ name: "Guest One", email: "guest@example.com" }],
    });

    expect(result.ok && result.data.guestCapabilities[0]?.guestUrl).toBe(guestUrl);
  });
});

describe("Meetings UI flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    livekitMock.MockRoom.instances.splice(0);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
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

  it("requests guest room access from the public backend route and embeds the LiveKit client", async () => {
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
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Meeting room" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open in new tab/ })).toHaveAttribute(
      "href",
      "https://meet.livekit.io/custom?liveKitUrl=wss%3A%2F%2Flivekit.example&token=livekit-token",
    );
    const room = livekitMock.MockRoom.instances[0];
    expect(room.connect).toHaveBeenCalledWith("wss://livekit.example", "livekit-token");
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);
    expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(true);
  });

  it("polls a provisioning meeting until ready and enables join without reloading", async () => {
    vi.useFakeTimers();
    let detailCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe(`/api/kestrel/organizations/meetings/${MEETING_ID}`);
      detailCalls += 1;
      return jsonResponse(
        apiMeeting({
          meeting_type: "INSTANT",
          status: detailCalls < 2 ? "PROVISIONING" : "READY",
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<MeetingDetail meetingId={MEETING_ID} currentUserId={7} canManageAny={false} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText(/Provisioning room/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join meeting/ })).toBeDisabled();
    expect(detailCalls).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(detailCalls).toBe(2);
    expect(screen.getByRole("button", { name: /Join meeting/ })).toBeEnabled();
    expect(screen.getByText("Ready")).toBeInTheDocument();
  });

  it("mints a member room token, embeds LiveKit, and returns to join after leaving", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/room-token")) {
        expect(init?.method).toBe("POST");
        return jsonResponse({ token: "member-token", url: "wss://livekit.example", expires_in: 300 });
      }
      return jsonResponse(apiMeeting({ status: "READY", meeting_type: "INSTANT" }));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<MeetingDetail meetingId={MEETING_ID} currentUserId={7} canManageAny={false} />);
    expect(await screen.findByText("Quarterly planning")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Join meeting/ }));
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Join meeting/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Back to meetings" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open in new tab/ })).toHaveAttribute(
      "href",
      "https://meet.livekit.io/custom?liveKitUrl=wss%3A%2F%2Flivekit.example&token=member-token",
    );
    fireEvent.click(screen.getByRole("button", { name: /Leave room/ }));
    expect(await screen.findByRole("button", { name: /Join meeting/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to meetings" })).toBeInTheDocument();
  });

  it("toggles media, reports device errors, and reconnects with fresh room access", async () => {
    const onRefreshAccess = vi.fn(async () => ({
      token: "fresh-token",
      url: "wss://livekit.example",
      expiresIn: 300,
    }));
    const onLeave = vi.fn();
    render(
      <LiveKitRoom
        serverUrl="wss://livekit.example"
        token="first-token"
        expiresIn={300}
        onRefreshAccess={onRefreshAccess}
        onLeave={onLeave}
        hostIdentity="participant-host"
      />,
    );
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("The meeting host is not currently in the room.")).toBeInTheDocument();
    const firstRoom = livekitMock.MockRoom.instances[0];
    expect(firstRoom.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);
    expect(firstRoom.localParticipant.setCameraEnabled).toHaveBeenCalledWith(true);
    expect(screen.getByText(/1 participant/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mute mic" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Unmute mic" })).toBeInTheDocument(),
    );
    expect(firstRoom.localParticipant.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
    firstRoom.localParticipant.setCameraEnabled.mockRejectedValueOnce(new Error("denied"));
    fireEvent.click(screen.getByRole("button", { name: "Stop camera" }));
    expect(
      await screen.findByText("We couldn't change the camera state."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Share screen" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Stop sharing" })).toBeInTheDocument(),
    );
    expect(firstRoom.localParticipant.setScreenShareEnabled).toHaveBeenLastCalledWith(true);
    act(() => {
      firstRoom.emit("disconnected");
    });
    expect(await screen.findByText("Disconnected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    await waitFor(() => expect(onRefreshAccess).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(livekitMock.MockRoom.instances.length).toBe(2));
    await waitFor(() =>
      expect(livekitMock.MockRoom.instances[1].connect).toHaveBeenCalledWith(
        "wss://livekit.example",
        "fresh-token",
      ),
    );
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Leave room/ }));
    await waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1));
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
