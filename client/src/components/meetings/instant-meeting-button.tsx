"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import { createMeeting } from "@/lib/meetings/api";

export function InstantMeetingButton({
  className = "primary-button",
  label = "Instant meeting",
}: {
  className?: string;
  label?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function startInstantMeeting() {
    if (pending) return;
    setPending(true);
    setError("");
    const result = await createMeeting({ meetingType: "INSTANT", allowGuests: false });
    if (!result.ok) {
      setPending(false);
      setError(
        apiErrorMessage(
          result.body,
          "We couldn't start an instant meeting. Check your connection and try again.",
        ),
      );
      return;
    }
    router.push(`/meetings/${result.data.id}`);
    router.refresh();
  }

  return (
    <span className="inline-action">
      <button
        className={className}
        type="button"
        onClick={startInstantMeeting}
        disabled={pending}
        aria-busy={pending}
      >
        <Icon name="video" size={18} />
        {pending ? "Starting…" : label}
      </button>
      {error && (
        <span className="inline-action-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
