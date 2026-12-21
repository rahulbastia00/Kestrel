import { authErrorMessage, type ApiErrorBody } from "@/lib/auth/api-error";

export type AuthAction = "login" | "signup" | "verify-email";

export async function submitAuth(
  action: AuthAction,
  body: Record<string, string>,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const response = await fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = (await response.json()) as ApiErrorBody;

    if (!response.ok) {
      return {
        ok: false,
        message: authErrorMessage(result, "We couldn't complete that request. Check your details and try again."),
      };
    }

    return { ok: true };
  } catch {
    return { ok: false, message: "We couldn't reach Kestrel. Check your connection and try again." };
  }
}
