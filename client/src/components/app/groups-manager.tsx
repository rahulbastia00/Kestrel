"use client";

import { useState, type FormEvent } from "react";

import {
  ManagementEmpty,
  ManagementError,
  ManagementLoading,
  Pagination,
} from "@/components/app/management-ui";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage, fieldErrors } from "@/lib/api/types";
import { createGroup, loadGroupsPage } from "@/lib/organization/api";
import { formatDate, formatGroupStatus } from "@/lib/organization/format";
import { usePagedResource } from "@/lib/organization/use-paged-resource";

export function GroupsManager({
  canManage,
  organizationName,
}: {
  canManage: boolean;
  organizationName: string;
}) {
  const groups = usePagedResource(loadGroupsPage, "We couldn't load the groups.");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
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
    setSuccess(`Group “${result.data.name}” created.`);
    groups.reload(true);
  }

  const data = groups.data;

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
          {data && <span className="count-badge">{data.count} total</span>}
        </div>

        {groups.loading && <ManagementLoading label="Loading groups…" />}
        {groups.error && (
          <ManagementError
            status={groups.error.status}
            message={groups.error.message}
            onRetry={() => groups.reload()}
          />
        )}
        {data && data.results.length === 0 && (
          <ManagementEmpty icon="groups" title="No groups yet">
            {canManage
              ? "Create a group above to start organizing members and invitations."
              : "An active super admin can create groups for this organization."}
          </ManagementEmpty>
        )}
        {data && data.results.length > 0 && (
          <>
            <div className="management-list">
              <div className="management-list-head group-grid" aria-hidden="true">
                <span>Group</span>
                <span>Status</span>
                <span>Created</span>
              </div>
              <ul className="management-rows">
                {data.results.map((group) => (
                  <li className="management-row group-grid" key={group.id}>
                    <div className="row-primary">
                      <span className="mini-avatar" aria-hidden="true">
                        {group.name.slice(0, 1).toUpperCase()}
                      </span>
                      <strong className="row-email">{group.name}</strong>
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
                      <span className="cell-label">Created</span>
                      <span className="row-value">{formatDate(group.createdAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <Pagination
              page={groups.page}
              count={data.count}
              noun="groups"
              hasNext={data.hasNext}
              hasPrevious={data.hasPrevious}
              onPageChange={groups.setPage}
              disabled={pending}
            />
          </>
        )}
      </section>
    </div>
  );
}
