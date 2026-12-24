export const RESEND_COOLDOWN_SECONDS = 30;

export function remainingResendCooldown(
  sentAtRaw: number,
  windowSeconds = RESEND_COOLDOWN_SECONDS,
): number {
  if (!Number.isFinite(sentAtRaw) || sentAtRaw <= 0) return windowSeconds;
  const elapsed = Math.floor((Date.now() - sentAtRaw) / 1000);
  return Math.max(0, Math.min(windowSeconds, windowSeconds - elapsed));
}
