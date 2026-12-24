import { cookies } from "next/headers";

import { VerifyEmailForm } from "@/components/auth/verify-email-form";
import {
  PENDING_EMAIL_COOKIE,
  PENDING_INVITATION_COOKIE,
  PENDING_SENT_AT_COOKIE,
} from "@/lib/auth/cookies";
import { remainingResendCooldown } from "@/lib/auth/cooldown";

export default async function VerifyEmailPage() {
  const cookieStore = await cookies();
  const email = cookieStore.get(PENDING_EMAIL_COOKIE)?.value ?? "";
  const invitationId = cookieStore.get(PENDING_INVITATION_COOKIE)?.value || undefined;
  const sentAtRaw = Number(cookieStore.get(PENDING_SENT_AT_COOKIE)?.value ?? "");
  const initialCooldown = remainingResendCooldown(sentAtRaw);
  return (
    <VerifyEmailForm
      initialEmail={email}
      invitationId={invitationId}
      initialCooldown={initialCooldown}
    />
  );
}
