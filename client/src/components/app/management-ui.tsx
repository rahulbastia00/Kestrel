"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui/icon";

export function ManagementLoading({ label }: { label: string }) {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <span className="loading-spinner" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ManagementEmpty({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon" aria-hidden="true">
        <Icon name={icon} size={22} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

export function ManagementError({
  status,
  message,
  onRetry,
}: {
  status: number;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="resource-error" role="alert">
      <span className="resource-error-icon" aria-hidden="true">
        <Icon name="alert" size={20} />
      </span>
      <div>
        <h3>{status === 401 ? "Session expired" : "We couldn’t load this page"}</h3>
        <p>{message}</p>
        {status === 401 ? (
          <Link className="secondary-button" href="/login">
            Sign in again
          </Link>
        ) : (
          <button className="secondary-button" type="button" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function Pagination({
  page,
  count,
  noun,
  hasNext,
  hasPrevious,
  onPageChange,
  disabled = false,
}: {
  page: number;
  count: number;
  noun: string;
  hasNext: boolean;
  hasPrevious: boolean;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}) {
  if (count === 0) return null;
  const nounLabel = count === 1 && noun.endsWith("s") ? noun.slice(0, -1) : noun;
  return (
    <nav className="pagination" aria-label={`${noun} pagination`}>
      <p className="pagination-summary">
        Page {page} · {count} {nounLabel}
      </p>
      {(hasPrevious || hasNext) && (
        <div className="pagination-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={disabled || !hasPrevious}
          >
            Previous
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={disabled || !hasNext}
          >
            Next
          </button>
        </div>
      )}
    </nav>
  );
}
