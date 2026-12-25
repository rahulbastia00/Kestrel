import { apiErrorMessage, isRecord, type ApiErrorBody } from "@/lib/api/types";

export type AuthAction =
  | "login"
  | "signup"
  | "verify-email"
  | "resend-otp"
  | "change-email-request"
  | "change-email-verify";

export type AuthSubmitResult =
  | { ok: true; status: number; data: Record<string, unknown> }
  | { ok: false; status: number; message: string; body: ApiErrorBody };

export async function submitAuth(
  action: AuthAction,
  body: Record<string, string>,
): Promise<AuthSubmitResult> {
  try {
    const response = await fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const parsed: unknown = await response.json().catch(() => null);
    const result = isRecord(parsed) ? (parsed as ApiErrorBody) : {};

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: apiErrorMessage(result, "We couldn't complete that request. Check your details and try again."),
        body: result,
      };
    }

    return { ok: true, status: response.status, data: result };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "We couldn't reach Kestrel. Check your connection and try again.",
      body: {},
    };
  }
}
