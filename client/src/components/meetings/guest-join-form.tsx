"use client";

import { useState } from "react";

import { LiveKitRoom } from "@/components/meetings/livekit-room";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import type { RoomToken } from "@/lib/meetings/types";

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
  const [access, setAccess] = useState<RoomToken | null>(null);

  async function requestRoomToken(): Promise<RoomToken> {
    const token = readFragmentToken();
    if (!token) {
      throw new Error(
        "This guest link is missing its access token. Open the complete link from your invitation.",
      );
    }
    let response: Response;
    try {
      response = await fetch("/api/kestrel/meetings/guest-room-token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          organization_id: organizationId,
          capability_id: capabilityId,
          token,
        }),
        cache: "no-store",
      });
    } catch {
      throw new Error("We couldn't reach Kestrel. Check your connection and try again.");
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        apiErrorMessage(
          body,
          "This guest link is invalid, expired, or the meeting room is not ready.",
        ),
      );
    }
    if (
      typeof body !== "object" ||
      body === null ||
      typeof (body as Record<string, unknown>).token !== "string" ||
      typeof (body as Record<string, unknown>).url !== "string" ||
      typeof (body as Record<string, unknown>).expires_in !== "number"
    ) {
      throw new Error("The meeting service returned an unreadable response.");
    }
    const data = body as { token: string; url: string; expires_in: number };
    return { token: data.token, url: data.url, expiresIn: data.expires_in };
  }

  async function requestAccess() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      setAccess(await requestRoomToken());
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We couldn't reach Kestrel. Check your connection and try again.",
      );
    } finally {
      setPending(false);
    }
  }

  if (access) {
    return (
      <LiveKitRoom
        serverUrl={access.url}
        token={access.token}
        expiresIn={access.expiresIn}
        onRefreshAccess={requestRoomToken}
        onLeave={() => setAccess(null)}
      />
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
