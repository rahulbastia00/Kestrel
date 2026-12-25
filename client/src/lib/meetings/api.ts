import { apiRequest } from "@/lib/api/client";
import { isRecord, type ApiResult } from "@/lib/api/types";
import type {
  CreateMeetingInput,
  CreatedMeeting,
  InviteMeetingInput,
  MeetingParticipant,
  MeetingRecord,
  MeetingStatus,
  MeetingType,
  PaginatedMeetings,
  RoomToken,
} from "@/lib/meetings/types";

const MEETING_TYPES: MeetingType[] = ["INSTANT", "SCHEDULED"];
const MEETING_STATUSES: MeetingStatus[] = [
  "PROVISIONING",
  "SCHEDULED",
  "READY",
  "ACTIVE",
  "ENDED",
  "CANCELED",
  "FAILED",
];
const MAX_MEETING_PAGES = 200;

function unreadable<T>(): ApiResult<T> {
  return {
    ok: false,
    status: 502,
    body: { detail: "The meetings service returned unreadable data." },
  };
}

function parseParticipant(value: unknown): MeetingParticipant | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.email !== "string" ||
    typeof value.created_at !== "string"
  ) {
    return null;
  }
  if (value.user_id !== null && typeof value.user_id !== "number") return null;
  return {
    id: value.id,
    name: value.name,
    email: value.email,
    userId: value.user_id,
    createdAt: value.created_at,
  };
}

export function parseMeeting(value: unknown): MeetingRecord | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.organization_id !== "string" ||
    !MEETING_TYPES.includes(value.meeting_type as MeetingType) ||
    !MEETING_STATUSES.includes(value.status as MeetingStatus) ||
    typeof value.allow_guests !== "boolean" ||
    typeof value.starts_at !== "string" ||
    typeof value.ends_at !== "string" ||
    typeof value.agenda !== "string" ||
    typeof value.room_name !== "string" ||
    typeof value.created_at !== "string" ||
    typeof value.updated_at !== "string" ||
    !Array.isArray(value.participants)
  ) {
    return null;
  }
  if (value.created_by_id !== null && typeof value.created_by_id !== "number") return null;
  const participants: MeetingParticipant[] = [];
  for (const item of value.participants) {
    const parsed = parseParticipant(item);
    if (!parsed) return null;
    participants.push(parsed);
  }
  return {
    id: value.id,
    organizationId: value.organization_id,
    createdById: value.created_by_id,
    meetingType: value.meeting_type as MeetingType,
    status: value.status as MeetingStatus,
    allowGuests: value.allow_guests,
    startsAt: value.starts_at,
    endsAt: value.ends_at,
    agenda: value.agenda,
    roomName: value.room_name,
    participants,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  };
}

function parseCreatedMeeting(value: unknown): CreatedMeeting | null {
  const meeting = parseMeeting(value);
  if (!meeting || !isRecord(value) || !Array.isArray(value.guest_capabilities)) return null;
  const guestCapabilities = [];
  for (const item of value.guest_capabilities) {
    if (
      !isRecord(item) ||
      typeof item.capability_id !== "string" ||
      typeof item.email !== "string" ||
      typeof item.guest_url !== "string"
    ) {
      return null;
    }
    guestCapabilities.push({
      capabilityId: item.capability_id,
      email: item.email,
      guestUrl: item.guest_url,
    });
  }
  return { ...meeting, guestCapabilities };
}

export function parseMeetingPage(value: unknown): PaginatedMeetings | null {
  if (
    !isRecord(value) ||
    typeof value.count !== "number" ||
    !Number.isInteger(value.count) ||
    value.count < 0 ||
    !Array.isArray(value.results)
  ) {
    return null;
  }
  if (value.next !== null && typeof value.next !== "string") return null;
  if (value.previous !== null && typeof value.previous !== "string") return null;
  const results: MeetingRecord[] = [];
  for (const item of value.results) {
    const parsed = parseMeeting(item);
    if (!parsed) return null;
    results.push(parsed);
  }
  return {
    count: value.count,
    hasNext: typeof value.next === "string",
    hasPrevious: typeof value.previous === "string",
    results,
  };
}

function pageQuery(page: number): string {
  return page > 1 ? `?page=${page}` : "";
}

export async function loadMeetingsPage(page = 1): Promise<ApiResult<PaginatedMeetings>> {
  const result = await apiRequest<unknown>(`organizations/meetings${pageQuery(page)}`);
  if (!result.ok) return result;
  const parsed = parseMeetingPage(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function loadAllMeetings(): Promise<ApiResult<MeetingRecord[]>> {
  const first = await loadMeetingsPage(1);
  if (!first.ok) return first;
  const meetings = [...first.data.results];
  let page = 1;
  let hasNext = first.data.hasNext;
  while (hasNext) {
    page += 1;
    if (page > MAX_MEETING_PAGES) return unreadable();
    const next = await loadMeetingsPage(page);
    if (!next.ok) return next;
    meetings.push(...next.data.results);
    hasNext = next.data.hasNext;
  }
  return { ok: true, status: first.status, data: meetings };
}

export async function loadMeeting(meetingId: string): Promise<ApiResult<MeetingRecord>> {
  const result = await apiRequest<unknown>(
    `organizations/meetings/${encodeURIComponent(meetingId)}`,
  );
  if (!result.ok) return result;
  const parsed = parseMeeting(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function createMeeting(
  input: CreateMeetingInput,
): Promise<ApiResult<CreatedMeeting>> {
  const body: Record<string, unknown> = {
    meeting_type: input.meetingType,
    allow_guests: input.allowGuests ?? false,
    agenda: input.agenda ?? "",
  };
  if (input.startsAt) body.starts_at = input.startsAt;
  if (input.endsAt) body.ends_at = input.endsAt;
  if (input.participantMembershipIds && input.participantMembershipIds.length > 0) {
    body.participant_membership_ids = input.participantMembershipIds;
  }
  if (input.guests && input.guests.length > 0) body.guests = input.guests;
  const result = await apiRequest<unknown>("organizations/meetings", {
    method: "POST",
    body,
  });
  if (!result.ok) return result;
  const parsed = parseCreatedMeeting(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function cancelMeeting(meetingId: string): Promise<ApiResult<MeetingRecord>> {
  const result = await apiRequest<unknown>(
    `organizations/meetings/${encodeURIComponent(meetingId)}/cancel`,
    { method: "POST", body: {} },
  );
  if (!result.ok) return result;
  const parsed = parseMeeting(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function rescheduleMeeting(
  meetingId: string,
  startsAt: string,
  endsAt: string,
): Promise<ApiResult<MeetingRecord>> {
  const result = await apiRequest<unknown>(
    `organizations/meetings/${encodeURIComponent(meetingId)}`,
    { method: "PATCH", body: { starts_at: startsAt, ends_at: endsAt } },
  );
  if (!result.ok) return result;
  const parsed = parseMeeting(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function inviteMeetingParticipants(
  meetingId: string,
  input: InviteMeetingInput,
): Promise<ApiResult<CreatedMeeting>> {
  const result = await apiRequest<unknown>(
    `organizations/meetings/${encodeURIComponent(meetingId)}`,
    {
      method: "POST",
      body: {
        participant_membership_ids: input.participantMembershipIds,
        guests: input.guests,
      },
    },
  );
  if (!result.ok) return result;
  const parsed = parseCreatedMeeting(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function mintMemberRoomToken(
  meetingId: string,
): Promise<ApiResult<RoomToken>> {
  const result = await apiRequest<unknown>(
    `organizations/meetings/${encodeURIComponent(meetingId)}/room-token`,
    { method: "POST", body: {} },
  );
  if (!result.ok) return result;
  if (
    !isRecord(result.data) ||
    typeof result.data.token !== "string" ||
    typeof result.data.url !== "string" ||
    typeof result.data.expires_in !== "number"
  ) {
    return unreadable();
  }
  return {
    ok: true,
    status: result.status,
    data: {
      token: result.data.token,
      url: result.data.url,
      expiresIn: result.data.expires_in,
    },
  };
}
