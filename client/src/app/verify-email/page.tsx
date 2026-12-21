import { cookies } from "next/headers";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";

export default async function VerifyEmailPage() {
  const cookieStore = await cookies();
  const email = cookieStore.get("kestrel_pending_email")?.value ?? "";
  return <VerifyEmailForm initialEmail={email} />;
}
