export type ApiErrorBody = {
  detail?: unknown;
  [field: string]: unknown;
  code?: unknown;
  retry_after_seconds?: unknown;
  resends_remaining?: unknown;
  cooldown_seconds?: unknown;
};

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; body: ApiErrorBody };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function firstMessage(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const message = firstMessage(item);
      if (message) return message;
    }
  }
  return null;
}

export function apiErrorMessage(body: unknown, fallback: string): string {
  if (!isRecord(body)) return fallback;
  const detail = firstMessage(body.detail);
  if (detail) return detail;
  for (const [field, value] of Object.entries(body)) {
    if (field === "detail") continue;
    const message = firstMessage(value);
    if (message) return message;
  }
  return fallback;
}

export function fieldErrors(body: unknown): Record<string, string> {
  if (!isRecord(body)) return {};
  const errors: Record<string, string> = {};
  for (const [field, value] of Object.entries(body)) {
    if (field === "detail") continue;
    const message = firstMessage(value);
    if (message) errors[field] = message;
  }
  return errors;
}
