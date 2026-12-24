"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Avatar } from "@/components/app/avatar";
import { Icon } from "@/components/ui/icon";
import { apiRequest } from "@/lib/api/client";
import { apiErrorMessage, fieldErrors } from "@/lib/api/types";
import type { OnboardingProfile } from "@/lib/workspace/types";

export function OnboardingForm({
  initialProfile,
  organizationName,
  redirectTo = "/workspace",
}: {
  initialProfile: OnboardingProfile | null;
  organizationName: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialProfile?.name ?? "");
  const [companyName, setCompanyName] = useState(initialProfile?.company_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState(initialProfile?.avatar_url ?? "");
  const [termsAccepted, setTermsAccepted] = useState(Boolean(initialProfile?.terms_accepted_at));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState("");
  const [pending, setPending] = useState(false);

  const termsAlreadyAccepted = Boolean(initialProfile?.terms_accepted_at);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = "Enter your name.";
    if (!companyName.trim()) nextErrors.company_name = "Enter your organization name.";
    if (avatarUrl.trim()) {
      try {
        const parsed = new URL(avatarUrl.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          nextErrors.avatar_url = "Use an http:// or https:// image URL.";
        }
      } catch {
        nextErrors.avatar_url = "Use a full image URL.";
      }
    }
    if (!termsAccepted && !termsAlreadyAccepted) {
      nextErrors.terms_accepted = "Accept the terms to complete setup.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setGeneralError("");
      return;
    }

    setPending(true);
    setErrors({});
    setGeneralError("");
    const result = await apiRequest<OnboardingProfile>("onboarding/profile", {
      method: "PATCH",
      body: {
        name: name.trim(),
        company_name: companyName.trim(),
        avatar_url: avatarUrl.trim(),
        terms_accepted: termsAccepted,
      },
    });
    setPending(false);
    if (!result.ok) {
      setErrors(fieldErrors(result.body));
      setGeneralError(apiErrorMessage(result.body, "We couldn't save your profile. Try again."));
      return;
    }
    router.push(redirectTo);
    router.refresh();
  }

  if (!initialProfile) {
    return (
      <section className="panel error-panel" role="alert">
        <Icon name="alert" size={22} />
        <div>
          <h2>Profile unavailable</h2>
          <p>We couldn’t find your profile in this organization. Refresh the page or choose another workspace.</p>
        </div>
      </section>
    );
  }

  return (
    <form className="onboarding-form panel" onSubmit={handleSubmit} noValidate>
      <div className="form-section-heading">
        <h2>Your details</h2>
        <p>These details appear on your organization profile and meeting participant records.</p>
      </div>

      <div className="form-grid">
        <div className="field">
          <label htmlFor="profile-name">Full name</label>
          <input
            id="profile-name"
            name="name"
            autoComplete="name"
            maxLength={160}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "profile-name-error" : undefined}
            required
          />
          {errors.name && (
            <span className="field-error" id="profile-name-error">{errors.name}</span>
          )}
        </div>

        <div className="field">
          <label htmlFor="profile-company">Company name</label>
          <input
            id="profile-company"
            name="company_name"
            autoComplete="organization"
            maxLength={160}
            value={companyName}
            onChange={(event) => setCompanyName(event.target.value)}
            aria-invalid={Boolean(errors.company_name)}
            aria-describedby={errors.company_name ? "profile-company-error" : "profile-company-hint"}
            required
          />
          {errors.company_name ? (
            <span className="field-error" id="profile-company-error">{errors.company_name}</span>
          ) : (
            <span className="field-hint" id="profile-company-hint">The organization name used in this workspace.</span>
          )}
        </div>
      </div>

      <div className="avatar-field">
        <div className="avatar-field-preview">
          <Avatar
            email={initialProfile.organization_email}
            name={name || initialProfile.organization_email}
            size="xl"
            src={avatarUrl}
          />
        </div>
        <div className="field avatar-field-input">
          <label htmlFor="profile-avatar">
            Profile image URL <span className="optional-label">Optional</span>
          </label>
          <div className="avatar-input-row">
            <input
              id="profile-avatar"
              name="avatar_url"
              autoComplete="url"
              inputMode="url"
              maxLength={2048}
              placeholder="https://example.com/avatar.jpg"
              value={avatarUrl}
              onChange={(event) => setAvatarUrl(event.target.value)}
              aria-invalid={Boolean(errors.avatar_url)}
              aria-describedby={errors.avatar_url ? "profile-avatar-error" : "profile-avatar-hint"}
            />
            {avatarUrl && (
              <button
                className="secondary-button avatar-remove"
                type="button"
                onClick={() => setAvatarUrl("")}
              >
                Remove image
              </button>
            )}
          </div>
          {errors.avatar_url ? (
            <span className="field-error" id="profile-avatar-error">{errors.avatar_url}</span>
          ) : (
            <span className="field-hint" id="profile-avatar-hint">
              Paste a public http(s) image link, or remove it to use your initials. This is
              optional and is not required to complete setup.
            </span>
          )}
        </div>
      </div>

      <div className="terms-block">
        <label className="checkbox-row" htmlFor="profile-terms">
          <input
            id="profile-terms"
            name="terms_accepted"
            type="checkbox"
            checked={termsAccepted}
            disabled={termsAlreadyAccepted}
            onChange={(event) => setTermsAccepted(event.target.checked)}
            aria-invalid={Boolean(errors.terms_accepted)}
            aria-describedby={errors.terms_accepted ? "profile-terms-error" : undefined}
          />
          <span>
            {termsAlreadyAccepted
              ? `Terms accepted${initialProfile.terms_accepted_at ? ` on ${formatDate(initialProfile.terms_accepted_at)}` : ""}.`
              : "I accept the Kestrel terms for this organization."}
          </span>
        </label>
        {errors.terms_accepted && (
          <span className="field-error" id="profile-terms-error">{errors.terms_accepted}</span>
        )}
      </div>

      <div className="profile-email-row">
        <span>Organization email</span>
        <strong>{initialProfile.organization_email}</strong>
        <span className={`status-pill${initialProfile.organization_email_verified ? " is-positive" : ""}`}>
          <Icon name="check" size={14} />
          {initialProfile.organization_email_verified ? "Verified" : "Verification pending"}
        </span>
      </div>

      {generalError && (
        <p className="form-error" role="alert">{generalError}</p>
      )}

      <div className="form-actions">
        <button className="primary-button" type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : initialProfile.status === "COMPLETE" ? "Save changes" : "Complete setup"}
        </button>
        <span className="form-context-note">
          {initialProfile.status === "COMPLETE"
            ? `Profile complete in ${organizationName}.`
            : `Completing this profile activates ${organizationName}.`}
        </span>
      </div>
    </form>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "earlier";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}
