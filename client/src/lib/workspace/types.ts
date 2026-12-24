export type OrganizationStatus = "PENDING" | "ACTIVE";
export type MembershipRole = "SUPER_ADMIN" | "MEMBER";

export type OrganizationSummary = {
  id: string;
  name: string;
  status: OrganizationStatus;
};

export type OnboardingProfile = {
  organization_id: string;
  name: string;
  company_name: string;
  avatar_url: string;
  status: "INCOMPLETE" | "COMPLETE";
  organization_email: string;
  organization_email_verified: boolean;
  terms_accepted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Membership = {
  id: string;
  organization: OrganizationSummary;
  role: MembershipRole;
  status: "ACTIVE";
  group_ids: string[];
  profile: OnboardingProfile | null;
  created_at: string;
};

export type SessionUser = {
  id: number;
  email: string;
  email_verified_at: string | null;
};

export type AuthMePayload = {
  user: SessionUser;
  memberships: Membership[];
};

export type WorkspaceSession = AuthMePayload & {
  selectedMembership: Membership | null;
  hasSelectedOrganizationCookie: boolean;
};

export function isMembershipComplete(membership: Membership): boolean {
  return membership.profile?.status === "COMPLETE";
}

export function membershipRoleLabel(role: MembershipRole): string {
  return role === "SUPER_ADMIN" ? "Super admin" : "Member";
}
