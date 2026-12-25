"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Icon } from "@/components/ui/icon";
import { submitAuth } from "@/lib/auth/submit";

type Step = "request" | "verify" | "success";

export function ChangeEmailForm({ currentEmail }: { currentEmail: string }) {
  const [step, setStep] = useState<Step>("request");
  const [pendingEmail, setPendingEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const nextEmail = String(form.get("new_email") ?? "").trim().toLowerCase();
    if (!nextEmail) {
      setError("Enter your new email address.");
      return;
    }
    setPending(true);
    setError("");
    const result = await submitAuth("change-email-request", { new_email: nextEmail });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setPendingEmail(nextEmail);
    setNotice(`We sent a six-digit code to ${nextEmail}.`);
    setStep("verify");
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code") ?? "").trim();
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the six-digit verification code.");
      return;
    }
    setPending(true);
    setError("");
    const result = await submitAuth("change-email-verify", { code });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice("");
    setStep("success");
  }

  if (step === "success") {
    return (
      <div className="change-email-success" role="status">
        <span className="check-mark">
          <Icon name="check" size={16} />
        </span>
        <div>
          <h3>Email updated</h3>
          <p>
            Your login email is now <strong>{pendingEmail}</strong>. Existing sessions were
            invalidated. Sign in again with your new address.
          </p>
        </div>
        <Link className="primary-button link-button" href="/login">
          Sign in with new email
        </Link>
      </div>
    );
  }

  return (
    <div className="change-email-flow">
      <div className="account-email-display">
        <Icon name="mail" size={19} />
        <strong>{currentEmail}</strong>
      </div>

      {step === "request" ? (
        <form className="auth-form" onSubmit={handleRequest} noValidate>
          <div className="field">
            <label htmlFor="change-email-new">New email address</label>
            <input
              id="change-email-new"
              name="new_email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              autoFocus
            />
            <span className="field-hint">
              We will send a six-digit confirmation code to the new address.
            </span>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button" type="submit" disabled={pending} aria-busy={pending}>
            {pending ? "Sending code…" : "Send verification code"}
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={handleVerify} noValidate>
          <p className="form-context-note">{notice}</p>
          <div className="field">
            <label htmlFor="change-email-code">Verification code</label>
            <input
              id="change-email-code"
              name="code"
              className="code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
            />
            <span className="field-hint">The code contains six numbers.</span>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button className="primary-button" type="submit" disabled={pending} aria-busy={pending}>
              {pending ? "Confirming…" : "Confirm new email"}
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setStep("request");
                setError("");
                setNotice("");
              }}
            >
              Use a different address
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
