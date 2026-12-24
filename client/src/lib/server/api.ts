import { cookies } from "next/headers";

import { callBackend, type BackendRequestOptions } from "@/lib/api/backend";
import type { ApiResult } from "@/lib/api/types";
import { ORGANIZATION_COOKIE, SESSION_COOKIE } from "@/lib/auth/cookies";

export async function serverApiRequest<T>(
  path: string,
  options: Omit<BackendRequestOptions, "token" | "organizationId"> = {},
): Promise<ApiResult<T>> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return { ok: false, status: 401, body: { detail: "Sign in to continue." } };
  }
  const organizationId = cookieStore.get(ORGANIZATION_COOKIE)?.value ?? null;
  return callBackend<T>(`/api/${path.replace(/^\/+/, "")}`, {
    ...options,
    token,
    organizationId,
  });
}

export async function serverLoadAllMeetings() {
  const { parseMeetingPage } = await import("@/lib/meetings/api");
  const meetings: import("@/lib/meetings/types").MeetingRecord[] = [];
  let page = 1;
  let total = 0;
  while (page <= 200) {
    const result = await serverApiRequest<unknown>(
      `organizations/meetings${page > 1 ? `?page=${page}` : ""}`,
    );
    if (!result.ok) return result;
    const parsed = parseMeetingPage(result.data);
    if (!parsed) {
      return {
        ok: false as const,
        status: 502,
        body: { detail: "The meetings service returned unreadable data." },
      };
    }
    if (page === 1) total = parsed.count;
    meetings.push(...parsed.results);
    if (!parsed.hasNext) return { ok: true as const, status: 200, data: meetings, count: total };
    page += 1;
  }
  return {
    ok: false as const,
    status: 502,
    body: { detail: "Too many meeting pages were returned." },
  };
}
