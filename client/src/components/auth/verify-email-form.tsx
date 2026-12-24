"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { AuthFrame } from "@/components/auth/auth-frame";
import { submitAuth } from "@/lib/auth/submit";

type VerificationLimitBody = {
  retry_after_seconds?: unknown;
  resends_remaining?: unknown;
  cooldown_seconds?: unknown;
};

export function VerifyEmailForm({
  initialEmail,
  invitationId,
  initialCooldown = 0,
  initialResendsRemaining = 3,
}: {
  initialEmail: string;
  invitationId?: string;
  initialCooldown?: number;
  initialResendsRemaining?: number;
}) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [resendPending, setResendPending] = useState(false);
  const [cooldown, setCooldown] = useState(Math.max(0, Math.floor(initialCooldown)));
  const [resendsRemaining, setResendsRemaining] = useState(
    Math.max(0, Math.min(3, initialResendsRemaining)),
  );
  const [resendNotice, setResendNotice] = useState("");
  const [resendError, setResendError] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldown((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");

    const form = new FormData(event.currentTarget);
    const payload: Record<string, string> = {
      email: String(form.get("email") ?? "").trim(),
      code: String(form.get("code") ?? "").trim(),
    };
    if (invitationId) payload.invitation_id = invitationId;
    const result = await submitAuth("verify-email", payload);

    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    router.push("/workspace");
    router.refresh();
  }

  async function handleResend() {
    if (resendPending || cooldown > 0 || resendsRemaining <= 0) return;
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setResendError("Enter the email address you signed up with.");
      return;
    }
    setResendPending(true);
    setResendError("");
    setResendNotice("");
    const payload: Record<string, string> = { email: normalizedEmail };
    if (invitationId) payload.invitation_id = invitationId;
    const result = await submitAuth("resend-otp", payload);
    setResendPending(false);

    if (result.ok) {
      const data = result.data as VerificationLimitBody;
      const nextCooldown = typeof data.cooldown_seconds === "number" ? data.cooldown_seconds : 30;
      const nextRemaining =
        typeof data.resends_remaining === "number"
          ? data.resends_remaining
          : Math.max(0, resendsRemaining - 1);
      setCooldown(Math.max(0, Math.floor(nextCooldown)));
      setResendsRemaining(Math.max(0, Math.min(3, Math.floor(nextRemaining))));
      setResendNotice("A new six-digit code is on its way.");
      return;
    }

    const body = result.body as VerificationLimitBody;
    if (result.status === 429) {
      if (typeof body.retry_after_seconds === "number") {
        setCooldown(Math.max(0, Math.ceil(body.retry_after_seconds)));
      }
      if (typeof body.resends_remaining === "number") {
        setResendsRemaining(Math.max(0, Math.min(3, Math.floor(body.resends_remaining))));
      }
    }
    setResendError(result.message);
  }

  const resendDisabled = resendPending || cooldown > 0 || resendsRemaining <= 0;

  return (
    <AuthFrame
      title="Check your inbox"
      description="Enter the six-digit code we sent to your email address."
      footer={<>Already verified? <Link href="/login">Sign in</Link><span className="footer-separator"> · </span>Different address? <Link href="/signup">Back to sign up</Link></>}
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Email address</span>
          <input
            autoComplete="email"
            name="email"
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <div className="field">
          <label htmlFor="verification-code">Verification code</label>
          <input
            id="verification-code"
            aria-describedby="verification-code-hint"
            autoComplete="one-time-code"
            autoFocus
            className="code-input"
            inputMode="numeric"
            maxLength={6}
            name="code"
            pattern="[0-9]{6}"
            required
          />
          <span className="field-hint" id="verification-code-hint">The code contains six numbers.</span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Verifying…" : "Verify email"}
        </button>
      </form>

      <div className="resend-block">
        <p className="resend-line">
          Didn’t receive a code? Check your spam folder or request another one.
        </p>
        <button
          className="secondary-button resend-button"
          type="button"
          onClick={handleResend}
          disabled={resendDisabled}
          aria-busy={resendPending}
        >
          {resendPending
            ? "Sending…"
            : cooldown > 0
              ? `Resend code in ${cooldown}s`
              : resendsRemaining <= 0
                ? "Resend limit reached"
                : "Resend code"}
        </button>
        <p className="resend-attempts">
          {resendsRemaining > 0
            ? `${resendsRemaining} ${resendsRemaining === 1 ? "resend" : "resends"} remaining for this verification`
            : "No resends remaining. Start signup again to request a new code."}
        </p>
        {resendNotice && <p className="form-success" role="status">{resendNotice}</p>}
        {resendError && <p className="form-error" role="alert">{resendError}</p>}
      </div>
    </AuthFrame>
  );
}
