import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { callBackend } from "@/lib/api/backend";
import { ORGANIZATION_COOKIE, SESSION_COOKIE } from "@/lib/auth/cookies";

type Method = "GET" | "POST" | "PATCH" | "DELETE";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

const allowedRoutes: Array<{ pattern: RegExp; methods: Method[] }> = [
  { pattern: /^onboarding\/profile$/, methods: ["GET", "PATCH"] },
  { pattern: /^organizations\/groups$/, methods: ["GET", "POST"] },
  { pattern: /^organizations\/invites$/, methods: ["GET", "POST"] },
  { pattern: new RegExp(`^organizations\\/invites\\/${UUID}\\/(resend|revoke)$`, "i"), methods: ["POST"] },
  { pattern: /^organizations\/memberships$/, methods: ["GET"] },
  { pattern: new RegExp(`^organizations\\/memberships\\/${UUID}\\/role$`, "i"), methods: ["PATCH"] },
  { pattern: /^invites\/accept$/, methods: ["POST"] },
  { pattern: /^organizations\/meetings$/, methods: ["GET", "POST"] },
  { pattern: new RegExp(`^organizations\\/meetings\\/${UUID}$`, "i"), methods: ["GET"] },
  { pattern: new RegExp(`^organizations\\/meetings\\/${UUID}\\/cancel$`, "i"), methods: ["POST"] },
  { pattern: new RegExp(`^organizations\\/meetings\\/${UUID}\\/room-token$`, "i"), methods: ["POST"] },
  { pattern: /^meetings\/guest-room-token$/, methods: ["POST"] },
  { pattern: /^organizations\/integrations$/, methods: ["GET"] },
  { pattern: /^organizations\/integrations\/connect$/, methods: ["POST"] },
  { pattern: new RegExp(`^organizations\\/integrations\\/${UUID}$`, "i"), methods: ["DELETE"] },
];

function isAllowed(path: string, method: string): method is Method {
  return allowedRoutes.some(
    (route) => route.pattern.test(path) && route.methods.includes(method as Method),
  );
}

async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await context.params;
  const path = segments.join("/");
  const method = request.method.toUpperCase();
  if (!isAllowed(path, method)) {
    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const publicGuestTokenRoute = path === "meetings/guest-room-token" && method === "POST";
  if (!token && !publicGuestTokenRoute) {
    return NextResponse.json({ detail: "Sign in to continue." }, { status: 401 });
  }
  const organizationId = publicGuestTokenRoute
    ? null
    : (cookieStore.get(ORGANIZATION_COOKIE)?.value ?? null);

  const requestUrl = new URL(request.url);
  const page = requestUrl.searchParams.get("page");
  let query = "";
  if (page !== null) {
    if (!/^[1-9]\d*$/.test(page) || page.length > 6) {
      return NextResponse.json({ detail: "The requested page is invalid." }, { status: 400 });
    }
    query = `?page=${page}`;
  }

  let body: unknown;
  if (method !== "GET" && method !== "DELETE") {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const parsed: unknown = await request.json().catch(() => undefined);
      if (parsed === undefined) {
        return NextResponse.json({ detail: "The request body is invalid." }, { status: 400 });
      }
      body = parsed;
    }
  }

  const result = await callBackend<unknown>(`/api/${path}${query}`, {
    method,
    token: publicGuestTokenRoute ? null : token,
    organizationId,
    body,
  });
  if (!result.ok) {
    return NextResponse.json(result.body, { status: result.status });
  }
  if (result.status === 204) {
    return new NextResponse(null, { status: 204 });
  }
  return NextResponse.json(result.data, { status: result.status });
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
