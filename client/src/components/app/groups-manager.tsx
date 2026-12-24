"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";

import { ActionMenu } from "@/components/app/action-menu";
import {
  ManagementEmpty,
  ManagementError,
  ManagementLoading,
  Pagination,
} from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage, fieldErrors } from "@/lib/api/types";
import { createGroup } from "@/lib/organization/api";
import { formatDate, formatGroupStatus } from "@/lib/organization/format";
import type { GroupStatus } from "@/lib/organization/types";
import { useTeamDirectory } from "@/lib/organization/use-team-directory";

const PAGE_SIZE = 10;

type StatusFilter = "all" | GroupStatus;

export function GroupsManager({
  canManage,
  organizationName,
}: {
  canManage: boolean;
  organizationName: string;
}) {
  const directory = useTeamDirectory();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [success, setSuccess] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);

  const memberCountByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const membership of directory.memberships ?? []) {
      for (const groupId of membership.groupIds) {
        counts.set(groupId, (counts.get(groupId) ?? 0) + 1);
      }
    }
    return counts;
  }, [directory.memberships]);

  const groups = directory.groups;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (groups ?? []).filter((group) => {
      if (needle && !group.name.toLowerCase().includes(needle)) return false;
      if (statusFilter !== "all" && group.status !== statusFilter) return false;
      return true;
    });
  }, [groups, query, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canManage) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Enter a group name.");
      setGeneralError("");
      setSuccess("");
      return;
    }
    setPending(true);
    setNameError("");
    setGeneralError("");
    setSuccess("");
    const result = await createGroup(trimmed);
    setPending(false);
    if (!result.ok) {
      const errors = fieldErrors(result.body);
      setNameError(errors.name ?? "");
      setGeneralError(
        errors.name
          ? ""
          : apiErrorMessage(
              result.body,
              "We couldn't create that group. Only active super admins can create groups.",
            ),
      );
      return;
    }
    setName("");
    setPage(1);
    setSuccess(`Group “${result.data.name}” created.`);
    directory.reload();
  }

  return (
    <div className="management-stack">
      {canManage ? (
        <form className="panel create-panel" onSubmit={handleSubmit} noValidate>
          <div className="section-heading">
            <div>
              <h2>Create a group</h2>
              <p>Groups organize members and can be assigned when sending invitations.</p>
            </div>
          </div>
          <div className="create-form-row">
            <div className="field">
              <label htmlFor="group-name">Group name</label>
              <input
                id="group-name"
                name="name"
                autoComplete="off"
                maxLength={80}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError("");
                }}
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? "group-name-error" : "group-name-hint"}
                placeholder="e.g. Design"
                required
              />
              {nameError ? (
                <span className="field-error" id="group-name-error">
                  {nameError}
                </span>
              ) : (
                <span className="field-hint" id="group-name-hint">
                  Group names are unique within {organizationName}.
                </span>
              )}
            </div>
            <button
              className="primary-button"
              type="submit"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? "Creating…" : "Create group"}
            </button>
          </div>
          {generalError && (
            <p className="form-error" role="alert">
              {generalError}
            </p>
          )}
          {success && (
            <p className="form-success" role="status">
              {success}
            </p>
          )}
        </form>
      ) : (
        <section className="panel notice-panel management-notice" aria-label="Group permissions">
          <span className="notice-icon" aria-hidden="true">
            <Icon name="groups" size={20} />
          </span>
          <div>
            <h2>Groups are read only for your role</h2>
            <p>Only active super admins can create groups in {organizationName}.</p>
          </div>
        </section>
      )}

      <section className="panel management-panel" aria-labelledby="groups-list-title">
        <div className="section-heading">
          <div>
            <h2 id="groups-list-title">Groups</h2>
            <p>Every group is scoped to {organizationName}.</p>
          </div>
          {groups && <span className="count-badge">{groups.length} total</span>}
        </div>

        <p className="panel-note" role="note">
          Member counts are derived from the organization membership list. Rename, archive,
          delete, and member add/remove controls are unavailable because the backend has no
          group update endpoint.
        </p>

        <div className="team-toolbar-row is-compact">
          <div className="search-input-wrap">
            <Icon name="search" size={18} />
            <label className="sr-only" htmlFor="group-search">
              Search groups
            </label>
            <input
              id="group-search"
              type="search"
              placeholder="Search groups"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="filter-select">
            <label htmlFor="group-status-filter">Status</label>
            <select
              id="group-status-filter"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as StatusFilter);
                setPage(1);
              }}
            >
              <option value="all">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </div>
        </div>

        {directory.loading && !groups && <ManagementLoading label="Loading groups…" />}
        {directory.error && (
          <ManagementError
            status={directory.error.status}
            message={directory.error.message}
            onRetry={directory.reload}
          />
        )}
        {groups && groups.length === 0 && (
          <ManagementEmpty icon="groups" title="No groups yet">
            {canManage
              ? "Create a group above to start organizing members and invitations."
              : "An active super admin can create groups for this organization."}
          </ManagementEmpty>
        )}
        {groups && groups.length > 0 && filtered.length === 0 && (
          <ManagementEmpty icon="search" title="No groups match these filters">
            Try clearing the search or changing the status filter.
          </ManagementEmpty>
        )}
        {groups && filtered.length > 0 && (
          <>
            <div className="management-list">
              <div className="management-list-head group-grid" aria-hidden="true">
                <span>Group</span>
                <span>Status</span>
                <span>Members</span>
                <span>Created</span>
                <span>Actions</span>
              </div>
              <ul className="management-rows">
                {visible.map((group) => (
                  <li className="management-row group-grid" key={group.id}>
                    <div className="row-primary">
                      <span className="mini-avatar" aria-hidden="true">
                        {group.name.slice(0, 1).toUpperCase()}
                      </span>
                      <Link className="row-email meeting-link" href={`/team/groups/${group.id}`}>
                        {group.name}
                      </Link>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Status</span>
                      <span
                        className={`status-pill${
                          group.status === "ACTIVE" ? " is-positive" : ""
                        }`}
                      >
                        {formatGroupStatus(group.status)}
                      </span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Members</span>
                      <span className="row-value">{memberCountByGroup.get(group.id) ?? 0}</span>
                    </div>
                    <div className="row-cell">
                      <span className="cell-label">Created</span>
                      <span className="row-value">{formatDate(group.createdAt)}</span>
                    </div>
                    <div className="row-action">
                      <ActionMenu
                        label={`Actions for ${group.name}`}
                        items={[
                          {
                            key: "view",
                            label: "View group",
                            href: `/team/groups/${group.id}`,
                          },
                        ]}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <Pagination
              page={safePage}
              count={filtered.length}
              noun="groups"
              hasNext={safePage < totalPages}
              hasPrevious={safePage > 1}
              onPageChange={setPage}
              disabled={pending}
            />
          </>
        )}
      </section>
    </div>
  );
}
