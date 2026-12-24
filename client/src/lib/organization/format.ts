import type {
  GroupStatus,
  InvitationStatus,
  MembershipStatus,
  OrganizationRole,
} from "@/lib/organization/types";

export function formatRole(role: OrganizationRole): string {
  return role === "SUPER_ADMIN" ? "Super admin" : "Member";
}

export function formatMembershipStatus(status: MembershipStatus): string {
  return status === "ACTIVE" ? "Active" : "Suspended";
}

export function formatGroupStatus(status: GroupStatus): string {
  return status === "ACTIVE" ? "Active" : "Archived";
}

export function formatInvitationStatus(status: InvitationStatus): string {
  switch (status) {
    case "PENDING":
      return "Pending";
    case "ACCEPTED":
      return "Accepted";
    case "REVOKED":
      return "Revoked";
    case "EXPIRED":
      return "Expired";
  }
}

export function formatDeliveryStatus(status: string): string {
  switch (status) {
    case "PENDING":
      return "Queued";
    case "PROCESSING":
      return "Sending";
    case "SENT":
      return "Sent";
    case "FAILED":
      return "Delivery failed";
    case "NOT_QUEUED":
      return "Not queued";
    default:
      return status
        .toLowerCase()
        .split("_")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
  }
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

export function formatGroupCount(count: number): string {
  if (count === 0) return "No groups";
  return `${count} ${count === 1 ? "group" : "groups"}`;
}
