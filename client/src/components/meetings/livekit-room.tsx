"use client";

import {
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  type LocalVideoTrack,
  type Participant,
  type RemoteAudioTrack,
  type RemoteVideoTrack,
} from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";

import { MeetingInviteDialog } from "@/components/meetings/meeting-invite-dialog";
import { Icon } from "@/components/ui/icon";
import { externalRoomUrl } from "@/lib/meetings/livekit";
import type { MeetingParticipant, RoomToken } from "@/lib/meetings/types";

type ConnectionPhase = "connecting" | "connected" | "reconnecting" | "disconnected";
type BusyAction = "mic" | "camera" | "screen" | "refresh" | null;
type VideoTrack = LocalVideoTrack | RemoteVideoTrack;

type RoomTile = {
  key: string;
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  micOn: boolean;
  videoTrack: VideoTrack | null;
  videoSource: "camera" | "screen";
  audioTracks: RemoteAudioTrack[];
};

function phaseFromState(state: ConnectionState): ConnectionPhase {
  switch (state) {
    case ConnectionState.Connected:
      return "connected";
    case ConnectionState.Connecting:
      return "connecting";
    case ConnectionState.Reconnecting:
    case ConnectionState.SignalReconnecting:
      return "reconnecting";
    default:
      return "disconnected";
  }
}

function formatRemaining(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function publicationAudioTrack(
  participant: Participant,
  source: Track.Source,
): RemoteAudioTrack | null {
  if (participant.isLocal) return null;
  const publication = participant.getTrackPublication(source);
  if (!publication || publication.isMuted) return null;
  return (publication.audioTrack as RemoteAudioTrack | undefined) ?? null;
}

function buildTiles(room: Room): RoomTile[] {
  const participants: Participant[] = [
    room.localParticipant,
    ...room.remoteParticipants.values(),
  ];
  const tiles: RoomTile[] = [];
  for (const participant of participants) {
    const name = participant.name || participant.identity;
    const microphoneTrack = publicationAudioTrack(participant, Track.Source.Microphone);
    const cameraPublication = participant.getTrackPublication(Track.Source.Camera);
    const cameraTrack =
      cameraPublication && !cameraPublication.isMuted
        ? cameraPublication.videoTrack ?? null
        : null;
    tiles.push({
      key: `${participant.identity}-camera`,
      identity: participant.identity,
      name,
      isLocal: participant.isLocal,
      isSpeaking: participant.isSpeaking,
      micOn: participant.isMicrophoneEnabled,
      videoTrack: cameraTrack,
      videoSource: "camera",
      audioTracks: microphoneTrack ? [microphoneTrack] : [],
    });
    const screenPublication = participant.getTrackPublication(Track.Source.ScreenShare);
    const screenTrack =
      screenPublication && !screenPublication.isMuted
        ? screenPublication.videoTrack ?? null
        : null;
    if (screenTrack) {
      const screenAudio = publicationAudioTrack(participant, Track.Source.ScreenShareAudio);
      tiles.push({
        key: `${participant.identity}-screen`,
        identity: participant.identity,
        name,
        isLocal: participant.isLocal,
        isSpeaking: false,
        micOn: participant.isMicrophoneEnabled,
        videoTrack: screenTrack,
        videoSource: "screen",
        audioTracks: screenAudio ? [screenAudio] : [],
      });
    }
  }
  return tiles;
}

function TrackVideo({
  track,
  muted,
  className,
}: {
  track: VideoTrack;
  muted: boolean;
  className: string;
}) {
  const elementRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);
  return <video ref={elementRef} autoPlay playsInline muted={muted} className={className} />;
}

function TrackAudio({ track }: { track: RemoteAudioTrack }) {
  const elementRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);
  return <audio ref={elementRef} autoPlay />;
}

export function LiveKitRoom({
  serverUrl,
  token,
  expiresIn,
  onRefreshAccess,
  onLeave,
  meetingId = "",
  meetingParticipants = [],
  allowGuests = false,
  canInvite = false,
  hostIdentity = null,
  onInvited = () => {},
}: {
  serverUrl: string;
  token: string;
  expiresIn: number;
  onRefreshAccess: () => Promise<RoomToken>;
  onLeave?: () => void;
  meetingId?: string;
  meetingParticipants?: MeetingParticipant[];
  allowGuests?: boolean;
  canInvite?: boolean;
  hostIdentity?: string | null;
  onInvited?: (participants: MeetingParticipant[]) => void;
}) {
  const roomRef = useRef<Room | null>(null);
  const attemptRef = useRef(0);
  const mountedRef = useRef(false);
  const [phase, setPhase] = useState<ConnectionPhase>("connecting");
  const [error, setError] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [tiles, setTiles] = useState<RoomTile[]>([]);
  const [participantCount, setParticipantCount] = useState(1);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [controls, setControls] = useState({ mic: false, camera: false, screen: false });
  const [activeAccess, setActiveAccess] = useState({ url: serverUrl, token });
  const [expiresAt, setExpiresAt] = useState(() => Date.now() + expiresIn * 1000);
  const [remainingSeconds, setRemainingSeconds] = useState(expiresIn);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [hostPresent, setHostPresent] = useState(true);

  const syncRoomState = useCallback((room: Room) => {
    if (roomRef.current !== room) return;
    setTiles(buildTiles(room));
    setParticipantCount(1 + room.remoteParticipants.size);
    setHostPresent(
      !hostIdentity ||
        room.localParticipant.identity === hostIdentity ||
        [...room.remoteParticipants.values()].some((participant) => participant.identity === hostIdentity),
    );
    setControls({
      mic: room.localParticipant.isMicrophoneEnabled,
      camera: room.localParticipant.isCameraEnabled,
      screen: room.localParticipant.isScreenShareEnabled,
    });
  }, [hostIdentity]);

  const connectWith = useCallback(
    async (access: RoomToken) => {
      const attempt = ++attemptRef.current;
      const isStale = () => attemptRef.current !== attempt;
      const previous = roomRef.current;
      if (previous) {
        previous.removeAllListeners();
        void previous.disconnect().catch(() => undefined);
        roomRef.current = null;
      }
      setError("");
      setMediaError("");
      setPhase("connecting");
      setTiles([]);
      setControls({ mic: false, camera: false, screen: false });
      if (!access.url) {
        setPhase("disconnected");
        setError(
          "The meeting room URL is not configured. Ask an administrator to check LiveKit settings.",
        );
        return;
      }
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      setActiveAccess({ url: access.url, token: access.token });
      setExpiresAt(Date.now() + access.expiresIn * 1000);
      setRemainingSeconds(access.expiresIn);

      const sync = () => {
        if (isStale() || roomRef.current !== room) return;
        syncRoomState(room);
      };
      const handleConnectionState = (state: ConnectionState) => {
        if (isStale() || roomRef.current !== room) return;
        setPhase(phaseFromState(state));
        sync();
      };
      const handleConnected = () => {
        if (isStale() || roomRef.current !== room) return;
        setPhase("connected");
        sync();
      };
      const handleReconnecting = () => {
        if (isStale() || roomRef.current !== room) return;
        setPhase("reconnecting");
      };
      const handleReconnected = () => {
        if (isStale() || roomRef.current !== room) return;
        setPhase("connected");
        sync();
      };
      const handleDisconnected = () => {
        if (isStale() || roomRef.current !== room) return;
        setPhase("disconnected");
        setTiles([]);
      };
      const handleMediaDevicesError = () => {
        if (isStale() || roomRef.current !== room) return;
        setMediaError(
          "A camera or microphone device reported an error. Check browser permissions and devices.",
        );
      };

      room.on(RoomEvent.ConnectionStateChanged, handleConnectionState);
      room.on(RoomEvent.Connected, handleConnected);
      room.on(RoomEvent.Reconnecting, handleReconnecting);
      room.on(RoomEvent.Reconnected, handleReconnected);
      room.on(RoomEvent.Disconnected, handleDisconnected);
      room.on(RoomEvent.MediaDevicesError, handleMediaDevicesError);
      room.on(RoomEvent.ParticipantConnected, sync);
      room.on(RoomEvent.ParticipantDisconnected, sync);
      room.on(RoomEvent.ParticipantNameChanged, sync);
      room.on(RoomEvent.ActiveSpeakersChanged, sync);
      room.on(RoomEvent.TrackPublished, sync);
      room.on(RoomEvent.TrackUnpublished, sync);
      room.on(RoomEvent.TrackSubscribed, sync);
      room.on(RoomEvent.TrackUnsubscribed, sync);
      room.on(RoomEvent.TrackMuted, sync);
      room.on(RoomEvent.TrackUnmuted, sync);
      room.on(RoomEvent.LocalTrackPublished, sync);
      room.on(RoomEvent.LocalTrackUnpublished, sync);

      try {
        await room.connect(access.url, access.token);
      } catch {
        if (isStale() || roomRef.current !== room) return;
        room.removeAllListeners();
        roomRef.current = null;
        setPhase("disconnected");
        setError(
          "We couldn't connect to the meeting room. Check your connection and try again.",
        );
        return;
      }
      if (isStale() || roomRef.current !== room) {
        room.removeAllListeners();
        void room.disconnect().catch(() => undefined);
        return;
      }
      setPhase("connected");
      sync();

      const deviceErrors: string[] = [];
      const [microphoneResult, cameraResult] = await Promise.allSettled([
        room.localParticipant.setMicrophoneEnabled(true),
        room.localParticipant.setCameraEnabled(true),
      ]);
      if (isStale() || roomRef.current !== room) return;
      if (microphoneResult.status === "rejected") {
        deviceErrors.push(
          "Microphone unavailable. Check browser permission, then try the mic control.",
        );
      }
      if (cameraResult.status === "rejected") {
        deviceErrors.push(
          "Camera unavailable. Check browser permission, then try the camera control.",
        );
      }
      if (deviceErrors.length > 0) setMediaError(deviceErrors.join(" "));
      sync();
    },
    [syncRoomState],
  );

  useEffect(() => {
    mountedRef.current = true;
    const startTimer = window.setTimeout(() => {
      if (mountedRef.current) void connectWith({ token, url: serverUrl, expiresIn });
    }, 0);
    return () => {
      window.clearTimeout(startTimer);
      mountedRef.current = false;
      attemptRef.current += 1;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) {
        room.removeAllListeners();
        void room.disconnect().catch(() => undefined);
      }
    };
  }, [connectWith, expiresIn, serverUrl, token]);

  useEffect(() => {
    const tick = () => {
      setRemainingSeconds(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [expiresAt]);

  async function toggleMicrophone() {
    const room = roomRef.current;
    if (!room || busy) return;
    const next = !room.localParticipant.isMicrophoneEnabled;
    setBusy("mic");
    setMediaError("");
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      syncRoomState(room);
    } catch {
      if (roomRef.current === room) {
        setMediaError(
          next
            ? "Microphone unavailable. Check browser permission and device."
            : "We couldn't change the microphone state.",
        );
        syncRoomState(room);
      }
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  }

  async function toggleCamera() {
    const room = roomRef.current;
    if (!room || busy) return;
    const next = !room.localParticipant.isCameraEnabled;
    setBusy("camera");
    setMediaError("");
    try {
      await room.localParticipant.setCameraEnabled(next);
      syncRoomState(room);
    } catch {
      if (roomRef.current === room) {
        setMediaError(
          next
            ? "Camera unavailable. Check browser permission and device."
            : "We couldn't change the camera state.",
        );
        syncRoomState(room);
      }
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  }

  async function toggleScreenShare() {
    const room = roomRef.current;
    if (!room || busy) return;
    const next = !room.localParticipant.isScreenShareEnabled;
    setBusy("screen");
    setMediaError("");
    try {
      await room.localParticipant.setScreenShareEnabled(next);
      syncRoomState(room);
    } catch {
      if (roomRef.current === room) {
        setMediaError(
          next
            ? "Screen sharing was not started. Choose a window or allow screen access in your browser."
            : "We couldn't stop screen sharing.",
        );
        syncRoomState(room);
      }
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  }

  async function handleReconnect() {
    if (busy === "refresh") return;
    const attempt = attemptRef.current;
    setBusy("refresh");
    setError("");
    try {
      const freshAccess = await onRefreshAccess();
      if (attemptRef.current !== attempt || !mountedRef.current) return;
      await connectWith(freshAccess);
    } catch (refreshError) {
      if (attemptRef.current !== attempt || !mountedRef.current) return;
      setPhase("disconnected");
      setError(
        refreshError instanceof Error && refreshError.message
          ? refreshError.message
          : "We couldn't refresh room access. Try again.",
      );
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  }

  async function handleLeave() {
    attemptRef.current += 1;
    const room = roomRef.current;
    roomRef.current = null;
    if (room) {
      room.removeAllListeners();
      await room.disconnect().catch(() => undefined);
    }
    if (!mountedRef.current) return;
    setPhase("disconnected");
    setTiles([]);
    onLeave?.();
  }

  const connected = phase === "connected";
  const phaseMeta: Record<ConnectionPhase, { label: string; tone: string }> = {
    connecting: { label: "Connecting…", tone: "warning" },
    connected: { label: "Connected", tone: "positive" },
    reconnecting: { label: "Reconnecting…", tone: "warning" },
    disconnected: { label: "Disconnected", tone: "danger" },
  };
  const externalUrl =
    activeAccess.url && activeAccess.token
      ? externalRoomUrl(activeAccess.url, activeAccess.token)
      : "";

  return (
    <section className="livekit-room" aria-labelledby="livekit-room-title">
      <div className="livekit-room-header">
        <div>
          <div className="livekit-room-title-row">
            <h2 id="livekit-room-title">Meeting room</h2>
            <span className={`status-pill tone-${phaseMeta[phase].tone}`}>
              {phaseMeta[phase].label}
            </span>
          </div>
          <p>
            {participantCount} {participantCount === 1 ? "participant" : "participants"} connected
          </p>
          {!hostPresent && (
            <p className="room-host-warning" role="status">
              The meeting host is not currently in the room.
            </p>
          )}
        </div>
        <div className="livekit-room-header-actions">
          {canInvite && (
            <button className="secondary-button" type="button" onClick={() => setInviteOpen(true)}>
              <Icon name="users" size={16} />
              Invite participants
            </button>
          )}
          {externalUrl && (
            <a
              className="secondary-button link-button"
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="external" size={16} />
              Open in new tab
            </a>
          )}
          <button
            className="secondary-button danger-outline"
            type="button"
            onClick={() => void handleLeave()}
          >
            <Icon name="phone-off" size={16} />
            Leave room
          </button>
        </div>
      </div>

      {(error || phase === "disconnected") && (
        <div className="livekit-alert" role="alert">
          <span>{error || "Disconnected from the meeting room."}</span>
          {phase === "disconnected" && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => void handleReconnect()}
              disabled={busy === "refresh"}
              aria-busy={busy === "refresh"}
            >
              {busy === "refresh" ? "Refreshing access…" : "Reconnect"}
            </button>
          )}
        </div>
      )}
      {mediaError && (
        <p className="livekit-media-note" role="status">
          {mediaError}
        </p>
      )}

      <div className="livekit-stage" aria-live="polite">
        {tiles.map((tile) => {
          const label =
            tile.videoSource === "screen" ? `${tile.name} · Screen share` : tile.name;
          return (
            <article
              key={tile.key}
              className={`livekit-tile${tile.isSpeaking ? " is-speaking" : ""}${
                tile.videoSource === "screen" ? " is-screen" : ""
              }`}
              aria-label={label}
            >
              {tile.videoTrack ? (
                <TrackVideo
                  track={tile.videoTrack}
                  muted={tile.isLocal}
                  className={`livekit-video${tile.isLocal && tile.videoSource === "camera" ? " is-mirrored" : ""}`}
                />
              ) : (
                <div className="livekit-tile-placeholder">
                  <span className="mini-avatar" aria-hidden="true">
                    {tile.name.slice(0, 1).toUpperCase() || "?"}
                  </span>
                  <span>
                    {tile.isLocal
                      ? "Camera off"
                      : `${tile.name} is not sharing video`}
                  </span>
                </div>
              )}
              {tile.audioTracks.map((track, index) => (
                <TrackAudio key={track.sid ?? `${tile.key}-audio-${index}`} track={track} />
              ))}
              <div className="livekit-tile-meta">
                <strong>{tile.name}</strong>
                {tile.isLocal && <span className="livekit-tag">You</span>}
                {tile.videoSource === "screen" && <span className="livekit-tag">Screen</span>}
                <span className="livekit-tile-mic" aria-label={tile.micOn ? "Mic on" : "Mic off"}>
                  <Icon name={tile.micOn ? "mic" : "mic-off"} size={14} />
                </span>
              </div>
            </article>
          );
        })}
        {tiles.length === 0 && (
          <div className="livekit-empty">
            <Icon name="video" size={22} />
            <span>{connected ? "Waiting for participants…" : "Connecting to the room…"}</span>
          </div>
        )}
      </div>

      <div className="livekit-controls" role="group" aria-label="Room controls">
        <button
          className="secondary-button livekit-control"
          type="button"
          onClick={() => void toggleMicrophone()}
          disabled={!connected || busy !== null}
          aria-pressed={controls.mic}
          aria-busy={busy === "mic"}
        >
          <Icon name={controls.mic ? "mic" : "mic-off"} size={17} />
          {controls.mic ? "Mute mic" : "Unmute mic"}
        </button>
        <button
          className="secondary-button livekit-control"
          type="button"
          onClick={() => void toggleCamera()}
          disabled={!connected || busy !== null}
          aria-pressed={controls.camera}
          aria-busy={busy === "camera"}
        >
          <Icon name={controls.camera ? "video" : "video-off"} size={17} />
          {controls.camera ? "Stop camera" : "Start camera"}
        </button>
        <button
          className="secondary-button livekit-control"
          type="button"
          onClick={() => void toggleScreenShare()}
          disabled={!connected || busy !== null}
          aria-pressed={controls.screen}
          aria-busy={busy === "screen"}
        >
          <Icon name="monitor" size={17} />
          {controls.screen ? "Stop sharing" : "Share screen"}
        </button>
      </div>

      {remainingSeconds === 0 ? (
        <p className="livekit-meta is-expired" role="status">
          Room access token expired. Existing media keeps running; reconnect requests a fresh
          token.
        </p>
      ) : (
        <p className="livekit-meta">
          Room access expires in {formatRemaining(remainingSeconds)}. Reconnect requests a fresh
          token.
        </p>
      )}
      {inviteOpen && (
        <MeetingInviteDialog
          meetingId={meetingId}
          allowGuests={allowGuests}
          participants={meetingParticipants}
          onClose={() => setInviteOpen(false)}
          onInvited={onInvited}
        />
      )}
    </section>
  );
}
