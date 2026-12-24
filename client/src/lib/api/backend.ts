import { isRecord, type ApiErrorBody, type ApiResult } from "@/lib/api/types";

export type BackendRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  token?: string | null;
  organizationId?: string | null;
  body?: unknown;
  timeoutMs?: number;
};

export async function callBackend<T = unknown>(
  path: string,
  options: BackendRequestOptions = {},
): Promise<ApiResult<T>> {
  const baseUrl = process.env.KESTREL_API_URL?.replace(/\/+$/, "");
  if (!baseUrl) {
    return {
      ok: false,
      status: 503,
      body: { detail: "The Kestrel service is not configured." },
    };
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.organizationId) headers["X-Organization-ID"] = options.organizationId;

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
    if (response.status === 204) {
      return response.ok
        ? ({ ok: true, status: 204, data: undefined as T } as ApiResult<T>)
        : ({ ok: false, status: 204, body: { detail: "The request could not be completed." } } as ApiResult<T>);
    }
    const parsed: unknown = await response.json().catch(() => null);
    if (response.ok) {
      if (!isRecord(parsed) && !Array.isArray(parsed)) {
        return {
          ok: false,
          status: 502,
          body: { detail: "The Kestrel service returned an unreadable response." },
        };
      }
      return { ok: true, status: response.status, data: parsed as T };
    }
    const body: ApiErrorBody = isRecord(parsed)
      ? parsed
      : { detail: "The Kestrel service returned an unreadable response." };
    return { ok: false, status: response.status, body };
  } catch {
    return {
      ok: false,
      status: 502,
      body: { detail: "The Kestrel service could not be reached." },
    };
  }
}
