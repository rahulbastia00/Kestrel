import { apiRequest } from "@/lib/api/client";
import { isRecord, type ApiResult } from "@/lib/api/types";
import type {
  AcceptedInvitation,
  GroupRecord,
  GroupStatus,
  InvitationRecord,
  InvitationStatus,
  InviteAcceptanceInput,
  InviteBatchResult,
  MembershipRecord,
  MembershipStatus,
  OrganizationRole,
  Paginated,
} from "@/lib/organization/types";

const GROUP_STATUSES: GroupStatus[] = ["ACTIVE", "ARCHIVED"];
const INVITATION_STATUSES: InvitationStatus[] = ["PENDING", "ACCEPTED", "REVOKED", "EXPIRED"];
const MEMBERSHIP_STATUSES: MembershipStatus[] = ["ACTIVE", "SUSPENDED"];
const ORGANIZATION_ROLES: OrganizationRole[] = ["SUPER_ADMIN", "MEMBER"];
const MAX_GROUP_PAGES = 200;

function unreadable<T>(): ApiResult<T> {
  return {
    ok: false,
    status: 502,
    body: { detail: "The organization service returned unreadable data." },
  };
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function parseGroup(value: unknown): GroupRecord | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.created_at !== "string" ||
    !GROUP_STATUSES.includes(value.status as GroupStatus)
  ) {
    return null;
  }
  return {
    id: value.id,
    name: value.name,
    status: value.status as GroupStatus,
    createdAt: value.created_at,
  };
}

function parseMembership(value: unknown): MembershipRecord | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.email !== "string" ||
    typeof value.created_at !== "string" ||
    !ORGANIZATION_ROLES.includes(value.role as OrganizationRole) ||
    !MEMBERSHIP_STATUSES.includes(value.status as MembershipStatus) ||
    !Array.isArray(value.group_ids)
  ) {
    return null;
  }
  const groupIds = value.group_ids.filter((item): item is string => typeof item === "string");
  if (groupIds.length !== value.group_ids.length) return null;
  return {
    id: value.id,
    email: value.email,
    role: value.role as OrganizationRole,
    status: value.status as MembershipStatus,
    groupIds,
    createdAt: value.created_at,
  };
}

export function parseInvitation(value: unknown): InvitationRecord | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.email !== "string" ||
    typeof value.created_at !== "string" ||
    typeof value.expires_at !== "string" ||
    !INVITATION_STATUSES.includes(value.status as InvitationStatus)
  ) {
    return null;
  }
  let groupIds: string[];
  if (Array.isArray(value.group_ids)) {
    groupIds = value.group_ids.filter((item): item is string => typeof item === "string");
    if (groupIds.length !== value.group_ids.length) return null;
  } else if (value.group_id === null || value.group_id === undefined) {
    groupIds = [];
  } else if (typeof value.group_id === "string") {
    groupIds = [value.group_id];
  } else {
    return null;
  }
  return {
    id: value.id,
    email: value.email,
    status: value.status as InvitationStatus,
    groupIds,
    expiresAt: value.expires_at,
    createdAt: value.created_at,
    deliveryStatus: stringValue(value.delivery_status) ?? "NOT_QUEUED",
    deliveryErrorCode: stringValue(value.delivery_error_code) ?? "",
  };
}

function parsePage<T>(
  value: unknown,
  parseItem: (item: unknown) => T | null,
): Paginated<T> | null {
  if (
    !isRecord(value) ||
    typeof value.count !== "number" ||
    !Number.isInteger(value.count) ||
    value.count < 0 ||
    !Array.isArray(value.results)
  ) {
    return null;
  }
  const nextIsValid = value.next === null || typeof value.next === "string";
  const previousIsValid = value.previous === null || typeof value.previous === "string";
  if (!nextIsValid || !previousIsValid) return null;
  const results: T[] = [];
  for (const item of value.results) {
    const parsed = parseItem(item);
    if (parsed === null) return null;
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

export async function loadGroupsPage(page = 1): Promise<ApiResult<Paginated<GroupRecord>>> {
  const result = await apiRequest<unknown>(`organizations/groups${pageQuery(page)}`);
  if (!result.ok) return result;
  const parsed = parsePage(result.data, parseGroup);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function loadAllGroups(): Promise<ApiResult<GroupRecord[]>> {
  const first = await loadGroupsPage(1);
  if (!first.ok) return first;
  const groups = [...first.data.results];
  let page = 1;
  let hasNext = first.data.hasNext;
  while (hasNext) {
    page += 1;
    if (page > MAX_GROUP_PAGES) return unreadable();
    const next = await loadGroupsPage(page);
    if (!next.ok) return next;
    groups.push(...next.data.results);
    hasNext = next.data.hasNext;
  }
  return { ok: true, status: first.status, data: groups };
}

export async function loadMembershipsPage(
  page = 1,
): Promise<ApiResult<Paginated<MembershipRecord>>> {
  const result = await apiRequest<unknown>(`organizations/memberships${pageQuery(page)}`);
  if (!result.ok) return result;
  const parsed = parsePage(result.data, parseMembership);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function loadAllMemberships(): Promise<ApiResult<MembershipRecord[]>> {
  const first = await loadMembershipsPage(1);
  if (!first.ok) return first;
  const memberships = [...first.data.results];
  let page = 1;
  let hasNext = first.data.hasNext;
  while (hasNext) {
    page += 1;
    if (page > MAX_GROUP_PAGES) return unreadable();
    const next = await loadMembershipsPage(page);
    if (!next.ok) return next;
    memberships.push(...next.data.results);
    hasNext = next.data.hasNext;
  }
  return { ok: true, status: first.status, data: memberships };
}

export async function loadInvitationsPage(
  page = 1,
): Promise<ApiResult<Paginated<InvitationRecord>>> {
  const result = await apiRequest<unknown>(`organizations/invites${pageQuery(page)}`);
  if (!result.ok) return result;
  const parsed = parsePage(result.data, parseInvitation);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function createGroup(name: string): Promise<ApiResult<GroupRecord>> {
  const result = await apiRequest<unknown>("organizations/groups", {
    method: "POST",
    body: { name },
  });
  if (!result.ok) return result;
  const parsed = parseGroup(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function changeMembershipRole(
  membershipId: string,
  role: OrganizationRole,
): Promise<ApiResult<{ id: string; role: OrganizationRole }>> {
  const result = await apiRequest<unknown>(
    `organizations/memberships/${encodeURIComponent(membershipId)}/role`,
    { method: "PATCH", body: { role } },
  );
  if (!result.ok) return result;
  if (
    !isRecord(result.data) ||
    result.data.id !== membershipId ||
    !ORGANIZATION_ROLES.includes(result.data.role as OrganizationRole)
  ) {
    return unreadable();
  }
  return {
    ok: true,
    status: result.status,
    data: { id: membershipId, role: result.data.role as OrganizationRole },
  };
}

export async function sendInvitations(
  emails: string[],
  groupIds: string[],
): Promise<ApiResult<InviteBatchResult[]>> {
  const result = await apiRequest<unknown>("organizations/invites", {
    method: "POST",
    body: { emails, group_ids: groupIds },
  });
  if (!result.ok) return result;
  if (!isRecord(result.data) || !Array.isArray(result.data.results)) return unreadable();
  const results: InviteBatchResult[] = [];
  for (const item of result.data.results) {
    if (!isRecord(item) || typeof item.email !== "string" || typeof item.status !== "string") {
      return unreadable();
    }
    if (item.invitation_id !== null && typeof item.invitation_id !== "string") return unreadable();
    results.push({
      email: item.email,
      status: item.status,
      invitationId: item.invitation_id,
      deliveryStatus: stringValue(item.delivery_status),
    });
  }
  return { ok: true, status: result.status, data: results };
}

export async function resendInvitation(
  invitationId: string,
): Promise<ApiResult<InvitationRecord>> {
  const result = await apiRequest<unknown>(
    `organizations/invites/${encodeURIComponent(invitationId)}/resend`,
    { method: "POST" },
  );
  if (!result.ok) return result;
  const parsed = parseInvitation(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function revokeInvitation(
  invitationId: string,
): Promise<ApiResult<InvitationRecord>> {
  const result = await apiRequest<unknown>(
    `organizations/invites/${encodeURIComponent(invitationId)}/revoke`,
    { method: "POST" },
  );
  if (!result.ok) return result;
  const parsed = parseInvitation(result.data);
  return parsed ? { ok: true, status: result.status, data: parsed } : unreadable();
}

export async function acceptInvitation(
  input: InviteAcceptanceInput,
): Promise<ApiResult<AcceptedInvitation>> {
  const result = await apiRequest<unknown>("invites/accept", {
    method: "POST",
    body: {
      invitation_id: input.invitationId,
      organization_id: input.organizationId,
      invite_token: input.inviteToken,
    },
  });
  if (!result.ok) return result;
  if (
    !isRecord(result.data) ||
    typeof result.data.organization_id !== "string" ||
    typeof result.data.membership_id !== "string"
  ) {
    return unreadable();
  }
  return {
    ok: true,
    status: result.status,
    data: {
      organizationId: result.data.organization_id,
      membershipId: result.data.membership_id,
    },
  };
}
