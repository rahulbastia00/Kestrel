"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { ManagementLoading } from "@/components/app/management-ui";
import { LiveKitRoom } from "@/components/meetings/livekit-room";
import { MeetingStatusBadge } from "@/components/meetings/meeting-status";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { apiErrorMessage } from "@/lib/api/types";
import {
  cancelMeeting,
  loadMeeting,
  mintMemberRoomToken,
} from "@/lib/meetings/api";
import {
  formatDateTime,
  formatDuration,
  meetingTitle,
} from "@/lib/meetings/format";
import type { MeetingRecord, RoomToken } from "@/lib/meetings/types";

export function MeetingDetail({
  meetingId,
  currentUserId,
  canManageAny,
  autoJoin = false,
}: {
  meetingId: string;
  currentUserId: number;
  canManageAny: boolean;
  autoJoin?: boolean;
}) {
  const [meeting, setMeeting] = useState<MeetingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [roomToken, setRoomToken] = useState<RoomToken | null>(null);
  const [joining, setJoining] = useState(false);
  const autoJoinAttempted = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await loadMeeting(meetingId);
    setLoading(false);
    if (!result.ok) {
      setError({
        status: result.status,
        message: apiErrorMessage(result.body, "We couldn't load that meeting."),
      });
      return;
    }
    setMeeting(result.data);
  }, [meetingId]);

  useEffect(() => {
    let active = true;
    void loadMeeting(meetingId).then((result) => {
      if (!active) return;
      setLoading(false);
      if (!result.ok) {
        setError({
          status: result.status,
          message: apiErrorMessage(result.body, "We couldn't load that meeting."),
        });
        return;
      }
      setMeeting(result.data);
    });
    return () => {
      active = false;
    };
  }, [meetingId]);

  useEffect(() => {
    if (meeting?.status !== "PROVISIONING") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const result = await loadMeeting(meetingId);
      if (!active) return;
      if (result.ok) {
        setMeeting(result.data);
        if (result.data.status === "PROVISIONING") {
          timer = setTimeout(poll, 2000);
        }
        return;
      }
      if ([401, 403, 404].includes(result.status)) {
        setError({
          status: result.status,
          message: apiErrorMessage(result.body, "We couldn't load that meeting."),
        });
        setMeeting(null);
        return;
      }
      timer = setTimeout(poll, 2000);
    };
    timer = setTimeout(poll, 2000);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [meeting?.status, meetingId]);

  async function handleCancel() {
    if (!meeting) return;
    setActionError("");
    setSuccess("");
    const result = await cancelMeeting(meeting.id);
    if (!result.ok) {
      setActionError(
        apiErrorMessage(
          result.body,
          "We couldn't cancel that meeting. Only the creator or a super admin can cancel it.",
        ),
      );
      setConfirmCancel(false);
      return;
    }
    setMeeting(result.data);
    setConfirmCancel(false);
    setRoomToken(null);
    setSuccess("Meeting canceled. Room cleanup is queued on the server.");
  }

  const handleJoin = useCallback(async () => {
    if (!meeting || joining) return;
    setJoining(true);
    setActionError("");
    setSuccess("");
    const result = await mintMemberRoomToken(meeting.id);
    setJoining(false);
    if (!result.ok) {
      setRoomToken(null);
      setActionError(
        apiErrorMessage(
          result.body,
          "We couldn't issue room access. The room may not be ready or configured.",
        ),
      );
      return;
    }
    setRoomToken(result.data);
  }, [joining, meeting]);

  useEffect(() => {
    if (
      !autoJoin ||
      !meeting ||
      !["READY", "ACTIVE"].includes(meeting.status) ||
      roomToken ||
      joining ||
      autoJoinAttempted.current === meetingId
    ) {
      return;
    }
    autoJoinAttempted.current = meetingId;
    const timer = setTimeout(() => void handleJoin(), 0);
    return () => clearTimeout(timer);
  }, [autoJoin, handleJoin, joining, meeting, meetingId, roomToken]);

  const meetingStatus = meeting?.status;
  const meetingStartsAt = meeting?.startsAt;
  useEffect(() => {
    if (!autoJoin || meetingStatus !== "SCHEDULED" || !meetingStartsAt) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const result = await loadMeeting(meetingId);
      if (!active) return;
      if (result.ok) {
        setMeeting(result.data);
        if (result.data.status === "SCHEDULED") {
          const untilProvisioningWindow = Math.min(
            2_147_483_647,
            Math.max(2000, new Date(result.data.startsAt).getTime() - Date.now() - 60_000),
          );
          timer = setTimeout(poll, untilProvisioningWindow);
        }
      }
    };
    const firstPollDelay = Math.min(
      2_147_483_647,
      Math.max(2000, new Date(meetingStartsAt).getTime() - Date.now() - 60_000),
    );
    timer = setTimeout(poll, firstPollDelay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [autoJoin, meetingStartsAt, meetingStatus, meetingId]);

  async function refreshRoomAccess(): Promise<RoomToken> {
    const result = await mintMemberRoomToken(meetingId);
    if (!result.ok) {
      throw new Error(
        apiErrorMessage(
          result.body,
          "We couldn't refresh room access. The room may not be ready or configured.",
        ),
      );
    }
    return result.data;
  }

  if (loading) {
    return (
      <section className="panel">
        <ManagementLoading label="Loading meeting details…" />
      </section>
    );
  }

  if (error || !meeting) {
    return (
      <section className="panel resource-error" role="alert">
        <span className="resource-error-icon" aria-hidden="true">
          <Icon name="alert" size={20} />
        </span>
        <div>
          <h3>{error?.status === 404 ? "Meeting not found" : "We couldn’t load this meeting"}</h3>
          <p>{error?.message ?? "The meeting could not be loaded."}</p>
          {error?.status === 404 ? (
            <Link className="secondary-button link-button" href="/meetings">
              Back to meetings
            </Link>
          ) : (
            <button className="secondary-button" type="button" onClick={() => void load()}>
              Try again
            </button>
          )}
        </div>
      </section>
    );
  }

  const canCancel =
    !["CANCELED", "ENDED"].includes(meeting.status) &&
    (meeting.createdById === currentUserId || canManageAny);
  const roomReady = ["READY", "ACTIVE"].includes(meeting.status);
  const hostParticipant = meeting.participants.find(
    (participant) => participant.userId === meeting.createdById,
  );

  return (
    <div className="management-stack">
      <section className="panel meeting-detail-head" aria-labelledby="meeting-detail-title">
        <div className="meeting-detail-title-row">
          <div>
            <div className="meeting-status-row">
              <span className="status-pill is-info">
                {meeting.meetingType === "INSTANT" ? "Instant meeting" : "Scheduled meeting"}
              </span>
              <MeetingStatusBadge status={meeting.status} />
            </div>
            <h2 id="meeting-detail-title">{meetingTitle(meeting)}</h2>
            <p>
              {formatDateTime(meeting.startsAt)} – {formatDateTime(meeting.endsAt)} ·{" "}
              {formatDuration(meeting.startsAt, meeting.endsAt)}
            </p>
          </div>
          <div className="meeting-detail-actions">
            {!roomToken && (
              <Link className="secondary-button link-button" href="/meetings">
                Back to meetings
              </Link>
            )}
            {!roomToken && (
              <button
                className="primary-button"
                type="button"
                onClick={() => void handleJoin()}
                disabled={joining || !roomReady}
                aria-busy={joining}
                title={
                  !roomReady
                    ? "Room access becomes available after the server provisions the room."
                    : undefined
                }
              >
                <Icon name="video" size={17} />
                {joining ? "Preparing room…" : "Join meeting"}
              </button>
            )}
            {canCancel && (
              <button
                className="secondary-button danger-outline"
                type="button"
                onClick={() => setConfirmCancel(true)}
              >
                Cancel meeting
              </button>
            )}
          </div>
        </div>

        {meeting.status === "PROVISIONING" && (
          <p className="panel-note" role="status" aria-live="polite">
            Provisioning room… this page checks automatically until LiveKit reports ready.
          </p>
        )}
        {meeting.status === "SCHEDULED" && (
          <p className="panel-note">
            Room access becomes available when provisioning completes and the meeting window
            begins. The backend validates both on join.
          </p>
        )}
        {roomReady && !roomToken && (
          <p className="panel-note">
            Room is ready. Join opens the embedded LiveKit room; the backend still checks the
            meeting window and participant access.
          </p>
        )}
        {meeting.status === "FAILED" && (
          <p className="form-error" role="alert">
            Room provisioning failed. Create a new meeting or try again later.
          </p>
        )}
        {meeting.status === "ENDED" && (
          <p className="panel-note">This meeting has ended.</p>
        )}
        {actionError && (
          <p className="form-error" role="alert">{actionError}</p>
        )}
        {success && (
          <p className="form-success" role="status">{success}</p>
        )}

      </section>

      {roomToken && (
        <LiveKitRoom
          serverUrl={roomToken.url}
          token={roomToken.token}
          expiresIn={roomToken.expiresIn}
          onRefreshAccess={refreshRoomAccess}
          onLeave={() => setRoomToken(null)}
          meetingId={meeting.id}
          meetingParticipants={meeting.participants}
          allowGuests={meeting.allowGuests}
          canInvite={meeting.createdById === currentUserId || canManageAny}
          hostIdentity={hostParticipant ? `participant-${hostParticipant.id.replaceAll("-", "")}` : null}
          onInvited={(participants) =>
            setMeeting((current) => current ? { ...current, participants } : current)
          }
        />
      )}

      <div className="meeting-detail-grid">
        <section className="panel" aria-labelledby="meeting-info-title">
          <h2 id="meeting-info-title" className="panel-title">Meeting details</h2>
          <dl className="status-list">
            <div>
              <dt>Agenda</dt>
              <dd className="meeting-agenda-value">{meeting.agenda || "No agenda provided"}</dd>
            </div>
            <div>
              <dt>Starts</dt>
              <dd>{formatDateTime(meeting.startsAt)}</dd>
            </div>
            <div>
              <dt>Ends</dt>
              <dd>{formatDateTime(meeting.endsAt)}</dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>{formatDuration(meeting.startsAt, meeting.endsAt)}</dd>
            </div>
            <div>
              <dt>Guests allowed</dt>
              <dd>{meeting.allowGuests ? "Yes" : "No"}</dd>
            </div>
            <div>
              <dt>Room name</dt>
              <dd><code>{meeting.roomName}</code></dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDateTime(meeting.createdAt)}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatDateTime(meeting.updatedAt)}</dd>
            </div>
          </dl>
        </section>

        <section className="panel" aria-labelledby="meeting-participants-title">
          <div className="section-heading">
            <div>
              <h2 id="meeting-participants-title">Participants</h2>
              <p>Snapshots captured when this meeting was created.</p>
            </div>
            <span className="count-badge">{meeting.participants.length} total</span>
          </div>
          {meeting.participants.length === 0 ? (
            <div className="empty-inline">
              <Icon name="users" size={20} />
              <div>
                <strong>No participant snapshots</strong>
                <p>The backend did not return participant records for this meeting.</p>
              </div>
            </div>
          ) : (
            <ul className="participant-list">
              {meeting.participants.map((participant) => (
                <li key={participant.id}>
                  <span className="mini-avatar" aria-hidden="true">
                    {participant.name.slice(0, 1).toUpperCase() || "?"}
                  </span>
                  <div>
                    <strong>{participant.name || participant.email}</strong>
                    <span>{participant.email}</span>
                  </div>
                  <span className={`status-pill${participant.userId === null ? " is-info" : ""}`}>
                    {participant.userId === null ? "Guest" : "Member"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this meeting?"
        description="The meeting status changes to Canceled. Pending room provisioning is stopped and cleanup is queued; this action cannot be undone from the current backend contract."
        confirmLabel="Cancel meeting"
        cancelLabel="Keep meeting"
        destructive
        onCancel={() => setConfirmCancel(false)}
        onConfirm={handleCancel}
      />
    </div>
  );
}
