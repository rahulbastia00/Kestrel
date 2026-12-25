export type BackendResult = {
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
};

export async function requestBackend(
  path: string,
  payload: Record<string, unknown>,
  options: { token?: string | null } = {},
): Promise<BackendResult> {
  const baseUrl = process.env.KESTREL_API_URL?.replace(/\/+$/, "");
  if (!baseUrl) {
    return { ok: false, status: 503, body: { detail: "The Kestrel service is not configured." } };
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const body: unknown = await response.json().catch(() => null);
    const safeBody = isRecord(body)
      ? body
      : { detail: "The Kestrel service returned an unreadable response." };
    return { ok: response.ok, status: response.status, body: safeBody };
  } catch {
    return { ok: false, status: 502, body: { detail: "The Kestrel service could not be reached." } };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
