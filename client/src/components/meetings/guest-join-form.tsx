"use client";

import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";

type GuestTokenResponse = { token: string; url: string; expires_in: number };

function readFragmentToken(): string {
  const hash = window.location.hash.replace(/^#/, "");
  const params = new URLSearchParams(hash);
  return params.get("token")?.trim() ?? "";
}

export function GuestJoinForm({
  organizationId,
  capabilityId,
}: {
  organizationId: string;
  capabilityId: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [access, setAccess] = useState<GuestTokenResponse | null>(null);

  async function requestAccess() {
    if (pending) return;
    const token = readFragmentToken();
    if (!token) {
      setError("This guest link is missing its access token. Open the complete link from your invitation.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/kestrel/meetings/guest-room-token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          organization_id: organizationId,
          capability_id: capabilityId,
          token,
        }),
        cache: "no-store",
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(
          apiErrorMessage(
            body,
            "This guest link is invalid, expired, or the meeting room is not ready.",
          ),
        );
        return;
      }
      if (
        typeof body !== "object" ||
        body === null ||
        typeof (body as Record<string, unknown>).token !== "string" ||
        typeof (body as Record<string, unknown>).url !== "string" ||
        typeof (body as Record<string, unknown>).expires_in !== "number"
      ) {
        setError("The meeting service returned an unreadable response.");
        return;
      }
      setAccess(body as GuestTokenResponse);
    } catch {
      setError("We couldn't reach Kestrel. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  if (access) {
    return (
      <section className="panel guest-access-panel" aria-labelledby="guest-access-title">
        <span className="success-mark" aria-hidden="true" />
        <div>
          <h2 id="guest-access-title">Guest room access issued</h2>
          <p>
            This short-lived token expires in {access.expires_in} seconds. Use the room URL and
            token with a LiveKit room client.
          </p>
        </div>
        <div className="room-access-row">
          <div>
            <span>Room URL</span>
            <code>{access.url || "Not configured"}</code>
          </div>
        </div>
        <div className="room-access-row">
          <div>
            <span>Guest access token</span>
            <code className="token-code">{access.token}</code>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="panel guest-access-panel" aria-labelledby="guest-join-title">
      <div>
        <h2 id="guest-join-title">Guest meeting access</h2>
        <p>
          Your guest link keeps its access token in the URL fragment, so it is not sent to the
          page server. Continue to ask the backend for a short-lived room token.
        </p>
      </div>
      {error && (
        <p className="form-error" role="alert">{error}</p>
      )}
      <button
        className="primary-button"
        type="button"
        onClick={() => void requestAccess()}
        disabled={pending}
        aria-busy={pending}
      >
        <Icon name="video" size={18} />
        {pending ? "Checking access…" : "Continue to meeting"}
      </button>
      <p className="form-context-note">
        Guest access requires the meeting to allow guests, a valid unexpired capability, and a
        provisioned room inside its join window. The backend enforces all three checks.
      </p>
    </section>
  );
}
