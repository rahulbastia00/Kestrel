import { NextResponse } from "next/server";
import { requestBackend } from "@/lib/auth/backend";

const endpoints = {
  login: "/api/auth/login",
  signup: "/api/auth/signup",
  "verify-email": "/api/auth/verify-email",
} as const;

type AuthAction = keyof typeof endpoints;

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  if (action === "logout") {
    const response = NextResponse.json({ authenticated: false });
    response.cookies.delete("kestrel_access");
    response.cookies.delete("kestrel_organization");
    return response;
  }
  if (!isAuthAction(action)) return NextResponse.json({ detail: "Not found." }, { status: 404 });

  const parsedBody: unknown = await request.json().catch(() => null);
  if (!isRecord(parsedBody)) return NextResponse.json({ detail: "Enter the required account details." }, { status: 400 });

  const validationError = validatePayload(action, parsedBody);
  if (validationError) return NextResponse.json(validationError, { status: 400 });

  const payload = toPayload(action, parsedBody);
  const backend = await requestBackend(endpoints[action], payload);
  if (!backend.ok) return NextResponse.json(backend.body, { status: backend.status });

  if (action === "signup") {
    const response = NextResponse.json({ detail: backend.body.detail }, { status: backend.status });
    response.cookies.set("kestrel_pending_email", payload.email, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    return response;
  }

  const token = backend.body.access_token;
  const expiresIn = backend.body.expires_in;
  if (typeof token !== "string" || typeof expiresIn !== "number") {
    return NextResponse.json({ detail: "The authentication service returned an incomplete session." }, { status: 502 });
  }

  const response = NextResponse.json({ authenticated: true, expires_in: expiresIn });
  response.cookies.set("kestrel_access", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.min(expiresIn, 1800),
  });
  response.cookies.delete("kestrel_organization");
  if (typeof backend.body.organization_id === "string") {
    response.cookies.set("kestrel_organization", backend.body.organization_id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: Math.min(expiresIn, 1800),
    });
  }
  response.cookies.delete("kestrel_pending_email");
  return response;
}

function isAuthAction(action: string): action is AuthAction {
  return Object.hasOwn(endpoints, action);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validatePayload(action: AuthAction, body: Record<string, unknown>): Record<string, string> | null {
  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 254) return { email: "Enter a valid email address." };

  if (action === "login" || action === "signup") {
    const password = typeof body.password === "string" ? body.password : "";
    if (!password || password.length > 128) return { password: "Enter a valid password." };
    if (action === "signup" && password.length < 12) return { password: "Use at least 12 characters." };
    return null;
  }

  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!/^\d{6}$/.test(code)) return { code: "Enter the six-digit verification code." };
  return null;
}

function toPayload(action: AuthAction, body: Record<string, unknown>): Record<string, string> {
  const email = String(body.email).trim().toLowerCase();
  if (action === "verify-email") return { email, code: String(body.code).trim() };
  return { email, password: String(body.password) };
}
