"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { switchOrganization } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/types";
import { acceptInvitation } from "@/lib/organization/api";
import type { InviteAcceptanceInput } from "@/lib/organization/types";

export function InviteAcceptForm({ invitation }: { invitation: InviteAcceptanceInput }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleAccept() {
    if (pending || accepted) return;
    setPending(true);
    setError("");
    setNotice("");
    const result = await acceptInvitation(invitation);
    if (!result.ok) {
      setPending(false);
      setError(
        apiErrorMessage(
          result.body,
          "We couldn't accept this invitation. It may have expired, already be accepted, or belong to a different email address.",
        ),
      );
      return;
    }

    setAccepted(true);
    const switched = await switchOrganization(result.data.organizationId);
    setPending(false);
    if (!switched.ok) {
      setNotice(
        apiErrorMessage(
          switched.body,
          "Invitation accepted, but we couldn't switch to that organization. Open the workspace and choose it from the organization list.",
        ),
      );
      return;
    }
    router.push("/workspace");
    router.refresh();
  }

  return (
    <div className="auth-form">
      <p className="invite-context">
        Accepting adds your account to the organization connected to this invitation. Access
        within the organization is checked by the server.
      </p>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="form-success" role="status">
          {notice}{" "}
          <Link href="/workspace">Open workspace</Link>
        </p>
      )}

      <button
        className="primary-button"
        type="button"
        onClick={handleAccept}
        disabled={pending || accepted}
        aria-busy={pending}
      >
        {pending ? "Accepting invitation…" : accepted ? "Invitation accepted" : "Accept invitation"}
      </button>
    </div>
  );
}
