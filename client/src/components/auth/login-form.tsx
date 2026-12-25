"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthFrame } from "@/components/auth/auth-frame";
import { PasswordInput } from "@/components/auth/password-input";
import { safeNextPath } from "@/lib/auth/next-path";
import { submitAuth } from "@/lib/auth/submit";

function signupHref(nextPath?: string | null): string {
  const safe = safeNextPath(nextPath);
  if (safe?.startsWith("/invite?")) return `/signup?${safe.slice("/invite?".length)}`;
  return "/signup";
}

export function LoginForm({ nextPath }: { nextPath?: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");

    const form = new FormData(event.currentTarget);
    const result = await submitAuth("login", {
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });

    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    router.push(safeNextPath(nextPath) ?? "/workspace");
    router.refresh();
  }

  return (
    <AuthFrame
      title="Welcome back"
      description="Sign in to continue to your Kestrel account."
      footer={<>New to Kestrel? <Link href={signupHref(nextPath)}>Create an account</Link></>}
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Email address</span>
          <input autoComplete="email" autoFocus name="email" type="email" required maxLength={254} />
        </label>
        <div className="field">
          <label htmlFor="login-password">Password</label>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            name="password"
            required
            maxLength={128}
          />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthFrame>
  );
}
