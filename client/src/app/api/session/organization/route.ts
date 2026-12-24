import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { callBackend } from "@/lib/api/backend";
import { isRecord } from "@/lib/api/types";
import { ORGANIZATION_COOKIE, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth/cookies";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return NextResponse.json({ detail: "Sign in to continue." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const organizationId =
    isRecord(body) && typeof body.organization_id === "string" ? body.organization_id.trim() : "";
  if (!UUID_PATTERN.test(organizationId)) {
    return NextResponse.json({ detail: "Select a valid organization." }, { status: 400 });
  }

  const result = await callBackend<unknown>("/api/auth/me", { token });
  if (!result.ok) {
    return NextResponse.json(result.body, { status: result.status });
  }
  if (!isRecord(result.data) || !Array.isArray(result.data.memberships)) {
    return NextResponse.json({ detail: "Your session could not be read." }, { status: 502 });
  }
  const allowed = result.data.memberships.some((membership) => {
    if (!isRecord(membership) || !isRecord(membership.organization)) return false;
    return membership.organization.id === organizationId && membership.status === "ACTIVE";
  });
  if (!allowed) {
    return NextResponse.json(
      { detail: "You do not have access to that organization." },
      { status: 403 },
    );
  }

  const response = NextResponse.json({ organization_id: organizationId });
  response.cookies.set(ORGANIZATION_COOKIE, organizationId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
