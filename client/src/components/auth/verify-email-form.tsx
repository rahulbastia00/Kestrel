"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthFrame } from "@/components/auth/auth-frame";
import { submitAuth } from "@/lib/auth/submit";

export function VerifyEmailForm({ initialEmail }: { initialEmail: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");

    const form = new FormData(event.currentTarget);
    const result = await submitAuth("verify-email", {
      email: String(form.get("email") ?? "").trim(),
      code: String(form.get("code") ?? "").trim(),
    });

    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    router.push("/auth/complete");
    router.refresh();
  }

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
      <p className="resend-line">
        Didn’t receive a code? Check your spam folder or try signing up again later.
      </p>
    </AuthFrame>
  );
}
