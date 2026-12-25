"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AuthFrame } from "@/components/auth/auth-frame";
import { PasswordInput } from "@/components/auth/password-input";
import { submitAuth } from "@/lib/auth/submit";

export type SignupInvitation = {
  invitationId: string;
  organizationId: string;
  inviteToken: string;
};

export function SignupForm({ invitation }: { invitation?: SignupInvitation }) {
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
    const payload: Record<string, string> = {
      email,
      password: String(form.get("password") ?? ""),
    };
    if (invitation) {
      payload.invitation_id = invitation.invitationId;
      payload.organization_id = invitation.organizationId;
      payload.invite_token = invitation.inviteToken;
    }
    const result = await submitAuth("signup", payload);

    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    router.push("/verify-email");
  }

  return (
    <AuthFrame
      title={invitation ? "Join your organization" : "Create your account"}
      description={
        invitation
          ? "Set your password and verify your email to accept the invitation."
          : "Start with your work email. We’ll send a code to verify it."
      }
      footer={<>Already have an account? <Link href="/login">Sign in</Link></>}
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        {invitation && (
          <p className="invite-context" role="note">
            Your invitation is attached to this signup. Use the email address that received the invite.
          </p>
        )}
        <label className="field">
          <span>Work email</span>
          <input autoComplete="email" autoFocus name="email" type="email" required maxLength={254} />
        </label>
        <div className="field">
          <label htmlFor="signup-password">Password</label>
          <PasswordInput
            id="signup-password"
            aria-describedby="signup-password-hint"
            autoComplete="new-password"
            name="password"
            required
            minLength={12}
            maxLength={128}
          />
          <span className="field-hint" id="signup-password-hint">Use at least 12 characters.</span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Creating account…" : invitation ? "Continue invitation" : "Create account"}
        </button>
      </form>
    </AuthFrame>
  );
}
