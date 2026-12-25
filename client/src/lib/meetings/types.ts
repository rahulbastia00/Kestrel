export type MeetingType = "INSTANT" | "SCHEDULED";
export type MeetingStatus =
  | "PROVISIONING"
  | "SCHEDULED"
  | "READY"
  | "ACTIVE"
  | "ENDED"
  | "CANCELED"
  | "FAILED";

export type MeetingParticipant = {
  id: string;
  name: string;
  email: string;
  userId: number | null;
  createdAt: string;
};

export type MeetingRecord = {
  id: string;
  organizationId: string;
  createdById: number | null;
  meetingType: MeetingType;
  status: MeetingStatus;
  allowGuests: boolean;
  startsAt: string;
  endsAt: string;
  agenda: string;
  roomName: string;
  participants: MeetingParticipant[];
  createdAt: string;
  updatedAt: string;
};

export type GuestCapability = {
  capabilityId: string;
  email: string;
  guestUrl: string;
};

export type CreatedMeeting = MeetingRecord & {
  guestCapabilities: GuestCapability[];
};

export type CreateMeetingInput = {
  meetingType: MeetingType;
  allowGuests?: boolean;
  startsAt?: string;
  endsAt?: string;
  agenda?: string;
  participantMembershipIds?: string[];
  guests?: Array<{ name: string; email: string }>;
};

export type InviteMeetingInput = {
  participantMembershipIds: string[];
  guests: Array<{ name: string; email: string }>;
};

export type RoomToken = {
  token: string;
  url: string;
  expiresIn: number;
};

export type MeetingStatusMeta = {
  label: string;
  symbol: string;
  tone: "neutral" | "info" | "positive" | "warning" | "danger";
  description: string;
};

export const MEETING_STATUS_META: Record<MeetingStatus, MeetingStatusMeta> = {
  PROVISIONING: {
    label: "Provisioning",
    symbol: "…",
    tone: "warning",
    description: "Room setup is still in progress",
  },
  SCHEDULED: {
    label: "Scheduled",
    symbol: "○",
    tone: "info",
    description: "Scheduled for a future time",
  },
  READY: {
    label: "Ready",
    symbol: "◇",
    tone: "positive",
    description: "Room is provisioned and ready",
  },
  ACTIVE: {
    label: "Active",
    symbol: "●",
    tone: "positive",
    description: "Meeting is active",
  },
  ENDED: {
    label: "Ended",
    symbol: "■",
    tone: "neutral",
    description: "Meeting has ended",
  },
  CANCELED: {
    label: "Canceled",
    symbol: "×",
    tone: "danger",
    description: "Meeting was canceled",
  },
  FAILED: {
    label: "Failed",
    symbol: "!",
    tone: "danger",
    description: "Room provisioning failed",
  },
};

export type PaginatedMeetings = {
  count: number;
  hasNext: boolean;
  hasPrevious: boolean;
  results: MeetingRecord[];
};
