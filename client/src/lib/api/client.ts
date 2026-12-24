import { apiErrorMessage, type ApiErrorBody, type ApiResult } from "@/lib/api/types";

export async function apiRequest<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  try {
    const response = await fetch(`/api/kestrel/${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
    });
    if (response.status === 204) {
      return { ok: true, status: 204, data: undefined as T };
    }
    const parsed: unknown = await response.json().catch(() => null);
    if (response.ok) {
      return { ok: true, status: response.status, data: parsed as T };
    }
    const body: ApiErrorBody =
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as ApiErrorBody)
        : { detail: apiErrorMessage(parsed, "The request could not be completed.") };
    return { ok: false, status: response.status, body };
  } catch {
    return {
      ok: false,
      status: 502,
      body: { detail: "We couldn't reach Kestrel. Check your connection and try again." },
    };
  }
}

export async function switchOrganization(
  organizationId: string,
): Promise<ApiResult<{ organization_id: string }>> {
  try {
    const response = await fetch("/api/session/organization", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ organization_id: organizationId }),
      cache: "no-store",
    });
    const parsed: unknown = await response.json().catch(() => null);
    if (response.ok) {
      return { ok: true, status: response.status, data: parsed as { organization_id: string } };
    }
    return {
      ok: false,
      status: response.status,
      body: typeof parsed === "object" && parsed !== null ? (parsed as ApiErrorBody) : {},
    };
  } catch {
    return {
      ok: false,
      status: 502,
      body: { detail: "We couldn't reach Kestrel. Check your connection and try again." },
    };
  }
}
