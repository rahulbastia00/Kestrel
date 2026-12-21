"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthFrame } from "@/components/auth/auth-frame";
import { submitAuth } from "@/lib/auth/submit";

export function SignupForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const result = await submitAuth("signup", {
      email,
      password: String(form.get("password") ?? ""),
    });

    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    router.push("/verify-email");
  }

  return (
    <AuthFrame
      title="Create your account"
      description="Start with your work email. We’ll send a code to verify it."
      footer={<>Already have an account? <Link href="/login">Sign in</Link></>}
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Work email</span>
          <input autoComplete="email" autoFocus name="email" type="email" required maxLength={254} />
        </label>
        <div className="field">
          <label htmlFor="signup-password">Password</label>
          <input
            id="signup-password"
            aria-describedby="signup-password-hint"
            autoComplete="new-password"
            name="password"
            type="password"
            required
            minLength={12}
            maxLength={128}
          />
          <span className="field-hint" id="signup-password-hint">Use at least 12 characters.</span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthFrame>
  );
}
