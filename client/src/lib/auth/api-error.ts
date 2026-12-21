export type ApiErrorBody = {
  detail?: unknown;
  [field: string]: unknown;
};

export function authErrorMessage(body: ApiErrorBody, fallback: string): string {
  if (typeof body.detail === "string") return body.detail;

  for (const [field, value] of Object.entries(body)) {
    if (field === "detail") continue;
    const message = Array.isArray(value) ? value.find((item) => typeof item === "string") : value;
    if (typeof message === "string") return message;
  }

  return fallback;
}
