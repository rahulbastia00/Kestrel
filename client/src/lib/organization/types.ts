export type OrganizationRole = "SUPER_ADMIN" | "MEMBER";
export type MembershipStatus = "ACTIVE" | "SUSPENDED";
export type GroupStatus = "ACTIVE" | "ARCHIVED";
export type InvitationStatus = "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";

export type Paginated<T> = {
  count: number;
  hasNext: boolean;
  hasPrevious: boolean;
  results: T[];
};

export type GroupRecord = {
  id: string;
  name: string;
  status: GroupStatus;
  createdAt: string;
};

export type MembershipRecord = {
  id: string;
  email: string;
  role: OrganizationRole;
  status: MembershipStatus;
  groupIds: string[];
  createdAt: string;
};

export type InvitationRecord = {
  id: string;
  email: string;
  status: InvitationStatus;
  groupIds: string[];
  expiresAt: string;
  createdAt: string;
  deliveryStatus: string;
  deliveryErrorCode: string;
};

export type InviteBatchResult = {
  email: string;
  status: string;
  invitationId: string | null;
  deliveryStatus: string | null;
};

export type AcceptedInvitation = {
  organizationId: string;
  membershipId: string;
};

export type InviteAcceptanceInput = {
  invitationId: string;
  organizationId: string;
  inviteToken: string;
};
