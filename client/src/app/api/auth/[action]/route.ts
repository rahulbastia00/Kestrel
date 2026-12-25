import { NextResponse, type NextRequest } from "next/server";

import {
  ORGANIZATION_COOKIE,
  PENDING_EMAIL_COOKIE,
  PENDING_INVITATION_COOKIE,
  PENDING_MAX_AGE_SECONDS,
  PENDING_SENT_AT_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth/cookies";
import { requestBackend } from "@/lib/auth/backend";

const endpoints = {
  login: "/api/auth/login",
  signup: "/api/auth/signup",
  "verify-email": "/api/auth/verify-email",
  "resend-otp": "/api/auth/resend-otp",
  "change-email-request": "/api/auth/change-email/request",
  "change-email-verify": "/api/auth/change-email/verify",
} as const;

type AuthAction = keyof typeof endpoints;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  if (action === "logout") return logout();

  if (!isAuthAction(action)) {
    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  }

  const parsedBody: unknown = await request.json().catch(() => null);
  if (!isRecord(parsedBody)) {
    return NextResponse.json({ detail: "Enter the required account details." }, { status: 400 });
  }

  const validationError = validatePayload(action, parsedBody);
  if (validationError) return NextResponse.json(validationError, { status: 400 });

  const changeEmailAction =
    action === "change-email-request" || action === "change-email-verify";
  const sessionToken = changeEmailAction ? request.cookies.get(SESSION_COOKIE)?.value : null;
  if (changeEmailAction && !sessionToken) {
    return NextResponse.json({ detail: "Sign in to continue." }, { status: 401 });
  }

  const payload = toPayload(action, parsedBody);
  const backend = await requestBackend(endpoints[action], payload, { token: sessionToken });
  if (!backend.ok) {
    return NextResponse.json(backend.body, { status: backend.status });
  }

  if (action === "signup") return signupAccepted(payload, backend.body);
  if (action === "resend-otp" || action === "change-email-request") {
    return NextResponse.json(backend.body, { status: backend.status });
  }
  if (action === "change-email-verify") {
    const response = NextResponse.json(backend.body, { status: backend.status });
    clearSessionCookies(response);
    return response;
  }

  const token = backend.body.access_token;
  const expiresIn = backend.body.expires_in;
  if (typeof token !== "string" || typeof expiresIn !== "number") {
    return NextResponse.json(
      { detail: "The authentication service returned an incomplete session." },
      { status: 502 },
    );
  }

  const maxAge = Math.min(expiresIn, SESSION_MAX_AGE_SECONDS);
  const response = NextResponse.json({
    authenticated: true,
    expires_in: expiresIn,
    organization_id:
      typeof backend.body.organization_id === "string" ? backend.body.organization_id : undefined,
  });
  response.cookies.set(SESSION_COOKIE, token, cookieOptions(maxAge));
  response.cookies.delete(ORGANIZATION_COOKIE);
  if (typeof backend.body.organization_id === "string") {
    response.cookies.set(ORGANIZATION_COOKIE, backend.body.organization_id, cookieOptions(maxAge));
  }
  clearPendingCookies(response);
  return response;
}

function logout() {
  const response = NextResponse.json({ authenticated: false });
  clearSessionCookies(response);
  return response;
}

function clearSessionCookies(response: NextResponse) {
  response.cookies.delete(SESSION_COOKIE);
  response.cookies.delete(ORGANIZATION_COOKIE);
  clearPendingCookies(response);
}

function signupAccepted(payload: Record<string, unknown>, body: Record<string, unknown>) {
  const response = NextResponse.json(
    { detail: body.detail, cooldown_seconds: 30, resends_remaining: 3 },
    { status: 202 },
  );
  response.cookies.set(PENDING_EMAIL_COOKIE, String(payload.email), cookieOptions(PENDING_MAX_AGE_SECONDS));
  response.cookies.set(PENDING_SENT_AT_COOKIE, String(Date.now()), cookieOptions(PENDING_MAX_AGE_SECONDS));
  if (typeof payload.invitation_id === "string") {
    response.cookies.set(
      PENDING_INVITATION_COOKIE,
      payload.invitation_id,
      cookieOptions(PENDING_MAX_AGE_SECONDS),
    );
  }
  return response;
}

function clearPendingCookies(response: NextResponse) {
  for (const name of [
    PENDING_EMAIL_COOKIE,
    PENDING_INVITATION_COOKIE,
    PENDING_SENT_AT_COOKIE,
  ]) {
    response.cookies.delete(name);
  }
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

function isAuthAction(action: string): action is AuthAction {
  return Object.hasOwn(endpoints, action);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validatePayload(
  action: AuthAction,
  body: Record<string, unknown>,
): Record<string, string> | null {
  if (action === "change-email-request") {
    const newEmail = typeof body.new_email === "string" ? body.new_email.trim() : "";
    if (!/^[^\s@]+@[^\s@]+$/.test(newEmail) || newEmail.length > 254) {
      return { new_email: "Enter a valid email address." };
    }
    return null;
  }

  if (action === "change-email-verify") {
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^\d{6}$/.test(code)) return { code: "Enter the six-digit verification code." };
    return null;
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 254) {
    return { email: "Enter a valid email address." };
  }

  const inviteError = validateInvitationFields(action, body);
  if (inviteError) return inviteError;

  if (action === "resend-otp") return null;

  if (action === "verify-email") {
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^\d{6}$/.test(code)) return { code: "Enter the six-digit verification code." };
    return null;
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (!password || password.length > 128) return { password: "Enter a valid password." };
  if (action === "signup" && password.length < 12) {
    return { password: "Use at least 12 characters." };
  }
  return null;
}

function validateInvitationFields(
  action: AuthAction,
  body: Record<string, unknown>,
): Record<string, string> | null {
  const invitationId = typeof body.invitation_id === "string" ? body.invitation_id.trim() : "";
  const organizationId = typeof body.organization_id === "string" ? body.organization_id.trim() : "";
  const inviteToken = typeof body.invite_token === "string" ? body.invite_token : "";

  if (action === "verify-email" || action === "resend-otp") {
    if (invitationId && !UUID_PATTERN.test(invitationId)) {
      return { invitation_id: "The invitation reference is invalid." };
    }
    return null;
  }

  if (action !== "signup") return null;
  const hasAny = Boolean(invitationId || organizationId || inviteToken);
  if (!hasAny) return null;
  if (!invitationId || !organizationId || !inviteToken) {
    return { invitation: "The invitation link is incomplete." };
  }
  if (!UUID_PATTERN.test(invitationId) || !UUID_PATTERN.test(organizationId)) {
    return { invitation: "The invitation link is invalid." };
  }
  if (inviteToken.length > 256) {
    return { invite_token: "The invitation token is invalid." };
  }
  return null;
}

function toPayload(action: AuthAction, body: Record<string, unknown>): Record<string, unknown> {
  if (action === "change-email-request") {
    return { new_email: String(body.new_email).trim().toLowerCase() };
  }
  if (action === "change-email-verify") {
    return { code: String(body.code).trim() };
  }
  const email = String(body.email).trim().toLowerCase();
  if (action === "verify-email") {
    return {
      email,
      code: String(body.code).trim(),
      ...invitationField(body.invitation_id),
    };
  }
  if (action === "resend-otp") {
    return { email, ...invitationField(body.invitation_id) };
  }
  if (action === "signup") {
    return {
      email,
      password: String(body.password),
      ...invitationFields(body),
    };
  }
  return { email, password: String(body.password) };
}

function invitationField(value: unknown): Record<string, string> {
  const invitationId = typeof value === "string" ? value.trim() : "";
  return invitationId ? { invitation_id: invitationId } : {};
}

function invitationFields(body: Record<string, unknown>): Record<string, string> {
  const invitationId = typeof body.invitation_id === "string" ? body.invitation_id.trim() : "";
  if (!invitationId) return {};
  return {
    invitation_id: invitationId,
    organization_id: String(body.organization_id).trim(),
    invite_token: String(body.invite_token),
  };
}
