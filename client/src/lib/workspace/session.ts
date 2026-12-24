import { cookies } from "next/headers";

import { callBackend } from "@/lib/api/backend";
import { isRecord } from "@/lib/api/types";
import { ORGANIZATION_COOKIE, SESSION_COOKIE } from "@/lib/auth/cookies";
import type { AuthMePayload, Membership, WorkspaceSession } from "@/lib/workspace/types";

function parseMembership(value: unknown): Membership | null {
  if (!isRecord(value) || !isRecord(value.organization)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.role !== "string" ||
    typeof value.organization.id !== "string" ||
    typeof value.organization.name !== "string" ||
    typeof value.organization.status !== "string"
  ) {
    return null;
  }
  const profile = isRecord(value.profile)
    ? (value.profile as Membership["profile"])
    : null;
  return {
    id: value.id,
    organization: {
      id: value.organization.id,
      name: value.organization.name,
      status: value.organization.status === "ACTIVE" ? "ACTIVE" : "PENDING",
    },
    role: value.role === "SUPER_ADMIN" ? "SUPER_ADMIN" : "MEMBER",
    status: "ACTIVE",
    group_ids: Array.isArray(value.group_ids)
      ? value.group_ids.filter((item): item is string => typeof item === "string")
      : [],
    profile,
    created_at: typeof value.created_at === "string" ? value.created_at : "",
  };
}

function parseAuthMe(value: unknown): AuthMePayload | null {
  if (!isRecord(value) || !isRecord(value.user) || !Array.isArray(value.memberships)) return null;
  if (typeof value.user.email !== "string" || typeof value.user.id !== "number") return null;
  const memberships = value.memberships
    .map(parseMembership)
    .filter((item): item is Membership => item !== null);
  return {
    user: {
      id: value.user.id,
      email: value.user.email,
      email_verified_at:
        typeof value.user.email_verified_at === "string" ? value.user.email_verified_at : null,
    },
    memberships,
  };
}

export async function loadWorkspaceSession(): Promise<WorkspaceSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const result = await callBackend<unknown>("/api/auth/me", { token });
  if (!result.ok) return null;
  const payload = parseAuthMe(result.data);
  if (!payload) return null;

  const cookieOrganizationId = cookieStore.get(ORGANIZATION_COOKIE)?.value ?? null;
  const cookieMembership = cookieOrganizationId
    ? payload.memberships.find((item) => item.organization.id === cookieOrganizationId) ?? null
    : null;
  const selectedMembership =
    cookieMembership ??
    (payload.memberships.length === 1 ? payload.memberships[0] : null);

  return {
    ...payload,
    selectedMembership,
    hasSelectedOrganizationCookie: cookieMembership !== null,
  };
}

export async function loadOnboardingProfile(): Promise<
  { ok: true; profile: Membership["profile"] } | { ok: false; status: number; message: string }
> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const organizationId = cookieStore.get(ORGANIZATION_COOKIE)?.value ?? null;
  if (!token) return { ok: false, status: 401, message: "Sign in to continue." };
  const result = await callBackend<unknown>("/api/onboarding/profile", {
    token,
    organizationId,
  });
  if (!result.ok) {
    return {
      ok: false,
      status: result.status,
      message:
        typeof result.body.detail === "string"
          ? result.body.detail
          : "We couldn't load your workspace profile.",
    };
  }
  return { ok: true, profile: result.data as Membership["profile"] };
}
