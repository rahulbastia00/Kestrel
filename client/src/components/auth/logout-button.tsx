"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton({
  className = "text-button",
  label = "Sign out",
  role,
}: {
  className?: string;
  label?: string;
  role?: "menuitem";
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("logout_failed");
      router.replace("/login");
      router.refresh();
    } catch {
      setPending(false);
      setError("We couldn't sign you out. Check your connection and try again.");
    }
  }

  return (
    <span className="logout-control">
      <button
        className={className}
        disabled={pending}
        aria-busy={pending}
        onClick={logout}
        role={role}
        type="button"
      >
        {pending ? "Signing out…" : label}
      </button>
      {error && (
        <span className="inline-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
