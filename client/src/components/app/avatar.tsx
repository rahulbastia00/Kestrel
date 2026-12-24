"use client";

import Image from "next/image";
import { useState } from "react";

function safeImageUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function initialsFor(name: string, email: string): string {
  const source = name.trim() || email.split("@")[0] || email;
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.slice(0, 1) ?? ""}${parts[1]?.slice(0, 1) ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function Avatar({
  name,
  email,
  src,
  size = "md",
}: {
  name: string;
  email: string;
  src?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const imageUrl = safeImageUrl(src);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  const showImage = imageUrl !== null && failedUrl !== imageUrl;

  return (
    <span className={`avatar avatar-${size}${showImage ? " has-image" : ""}`} aria-hidden="true">
      {showImage ? (
        <Image
          alt=""
          className={loadedUrl === imageUrl ? "is-loaded" : undefined}
          height={96}
          loading="lazy"
          onError={() => setFailedUrl(imageUrl)}
          onLoad={() => setLoadedUrl(imageUrl)}
          referrerPolicy="no-referrer"
          src={imageUrl}
          unoptimized
          width={96}
        />
      ) : (
        <span>{initialsFor(name, email)}</span>
      )}
    </span>
  );
}
