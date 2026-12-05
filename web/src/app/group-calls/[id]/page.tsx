"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Crown,
  LogOut,
  Mic,
  MicOff,
  PhoneOff,
  ShieldCheck,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { useAuth } from "@/context/AuthContext";
import {
  apiFetch,
  declineGroupCall,
  endGroupCall,
  getGroupCall,
  getStoredTokens,
  GroupCallRoom,
  inviteToGroupCall,
  joinGroupCall,
  leaveGroupCall,
  MatchItem,
  WS_BASE,
} from "@/lib/api";

function formatMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function RemoteMediaTile({
  stream,
  displayName,
  callType,
}: {
  stream: MediaStream;
  displayName: string;
  callType: "video" | "audio";
}) {
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (callType === "video" && mediaRef.current) {
      mediaRef.current.srcObject = stream;
    } else if (callType === "audio" && audioRef.current) {
      audioRef.current.srcObject = stream;
    }
  }, [stream, callType]);

  if (callType === "video") {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black/50">
        <video
          ref={mediaRef}
          autoPlay
          playsInline
          className="h-56 w-full object-cover sm:h-64"
        />
        <div className="absolute bottom-2.5 left-2.5 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
          {displayName}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-white/15 bg-[#0B0B2B]/70 p-4">
      <audio ref={audioRef} autoPlay />
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-pink-500 text-xl font-bold text-white shadow-lg shadow-pink-500/30">
        {(displayName || "?")[0].toUpperCase()}
      </div>
      <p className="mt-3 text-sm font-semibold text-white">{displayName}</p>
      <span className="mt-1 text-[11px] text-emerald-300">Connected</span>
    </div>
  );
}

export default function GroupCallRoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [room, setRoom] = useState<GroupCallRoom | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const [consentChecked, setConsentChecked] = useState(false);
  const [joining, setJoining] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [endedReason, setEndedReason] = useState<string>("");

  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [mediaNotice, setMediaNotice] = useState("");
  const [wsConnected, setWsConnected] = useState(false);

  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerNames, setPeerNames] = useState<Record<string, string>>({});

  // Invite Match drawer/modal state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);
  const [inviteFeedback, setInviteFeedback] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: "stun:stun.l.google.com:19302" },
  ]);

  const cleanupMediaAndConnections = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setRemoteStreams({});
    setWsConnected(false);
  }, []);

  const refreshRoom = useCallback(async () => {
    try {
      const data = await getGroupCall(id);
      setRoom(data);
      setRemainingSeconds(Math.max(0, Math.floor(data.remaining_seconds)));
      setCamEnabled(data.call_type === "video");
      setPeerNames((prev) => {
        const next = { ...prev };
        data.participants.forEach((p) => {
          next[p.user_id] = p.display_name;
        });
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load Group Connect room.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    refreshRoom();
  }, [refreshRoom]);

  const myParticipant = room?.participants.find((p) => p.user_id === user?.id);
  const isHost = Boolean(user && room && room.host_id === user.id);
  const isRoomActive =
    Boolean(room) && room?.status === "active" && remainingSeconds > 0 && !endedReason;
  const hasJoinedWithConsent = Boolean(
    myParticipant && myParticipant.status === "joined" && myParticipant.consent_given
  );

  // Live 1-second countdown timer with auto-expiry
  useEffect(() => {
    if (!room || room.status !== "active" || endedReason) return;
    if (remainingSeconds <= 0) {
      setEndedReason("30-minute session timer expired.");
      cleanupMediaAndConnections();
      return;
    }

    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setEndedReason("30-minute session timer expired.");
          cleanupMediaAndConnections();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [room?.id, room?.status, endedReason, remainingSeconds <= 0, cleanupMediaAndConnections]);

  // Multi-peer WebRTC mesh + WebSocket signaling
  useEffect(() => {
    if (!room || !user || !hasJoinedWithConsent || !isRoomActive) return;
    const { access } = getStoredTokens();
    if (!access) return;

    let cancelled = false;

    const getOrCreatePeer = (remoteUserId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(remoteUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      peersRef.current.set(remoteUserId, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (evt) => {
        if (evt.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "ice_candidate",
              target_user_id: remoteUserId,
              payload: evt.candidate,
            })
          );
        }
      };

      pc.ontrack = (evt) => {
        const [stream] = evt.streams;
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [remoteUserId]: stream }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (["failed", "closed", "disconnected"].includes(pc.connectionState)) {
          setRemoteStreams((prev) => {
            if (!(remoteUserId in prev)) return prev;
            const copy = { ...prev };
            delete copy[remoteUserId];
            return copy;
          });
        }
      };

      return pc;
    };

    const startSignaling = async () => {
      try {
        const iceRes = await apiFetch<{ ice_servers: RTCIceServer[] }>("/calls/ice-servers/");
        if (iceRes?.ice_servers?.length) {
          iceServersRef.current = iceRes.ice_servers;
        }
      } catch {
        // Keep default STUN fallback
      }

      if (cancelled) return;

      if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: room.call_type === "video",
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = stream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
        } catch {
          setMediaNotice("Microphone/camera permission unavailable; connected in listen-only mode.");
        }
      }

      if (cancelled) return;

      const ws = new WebSocket(`${WS_BASE}/ws/group-calls/${room.id}/?token=${access}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setWsConnected(true);
      };

      ws.onclose = () => {
        if (!cancelled) setWsConnected(false);
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === "timer_sync") {
            if (typeof msg.remaining_seconds === "number") {
              setRemainingSeconds(Math.max(0, Math.floor(msg.remaining_seconds)));
            }
          } else if (msg.type === "room_ended") {
            setEndedReason(msg.reason || "This Group Connect room has ended.");
            setRoom((prev) => (prev ? { ...prev, status: "ended" } : prev));
            cleanupMediaAndConnections();
          } else if (msg.type === "peer_joined" && msg.user_id) {
            if (msg.user_id === user.id) return;
            if (msg.display_name) {
              setPeerNames((prev) => ({ ...prev, [msg.user_id]: msg.display_name }));
            }
            refreshRoom();
            const pc = getOrCreatePeer(msg.user_id);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: "offer",
                  target_user_id: msg.user_id,
                  payload: offer,
                })
              );
            }
          } else if (msg.type === "peer_left" && msg.user_id) {
            const pc = peersRef.current.get(msg.user_id);
            if (pc) {
              pc.close();
              peersRef.current.delete(msg.user_id);
            }
            setRemoteStreams((prev) => {
              const copy = { ...prev };
              delete copy[msg.user_id];
              return copy;
            });
            refreshRoom();
          } else if (msg.type === "offer" && msg.from_user_id && msg.payload) {
            const pc = getOrCreatePeer(msg.from_user_id);
            await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: "answer",
                  target_user_id: msg.from_user_id,
                  payload: answer,
                })
              );
            }
          } else if (msg.type === "answer" && msg.from_user_id && msg.payload) {
            const pc = peersRef.current.get(msg.from_user_id);
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
            }
          } else if (msg.type === "ice_candidate" && msg.from_user_id && msg.payload) {
            const pc = peersRef.current.get(msg.from_user_id);
            if (pc) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(msg.payload));
              } catch {
                // Ignore stale ICE candidates
              }
            }
          }
        } catch {
          // Ignore malformed WS packets
        }
      };
    };

    startSignaling();

    return () => {
      cancelled = true;
      cleanupMediaAndConnections();
    };
  }, [room?.id, room?.call_type, user?.id, hasJoinedWithConsent, isRoomActive, cleanupMediaAndConnections, refreshRoom]);

  const handleJoinWithConsent = async () => {
    if (!room || !consentChecked) return;
    setJoining(true);
    setActionError("");
    try {
      const updated = await joinGroupCall(room.id, true);
      setRoom(updated);
      setRemainingSeconds(Math.max(0, Math.floor(updated.remaining_seconds)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setJoining(false);
    }
  };

  const handleDeclineInvite = async () => {
    if (!room) return;
    setActionError("");
    try {
      await declineGroupCall(room.id);
      router.push("/group-calls");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not decline invite.");
    }
  };

  const handleLeaveRoom = async () => {
    if (!room) return;
    try {
      await leaveGroupCall(room.id);
    } catch {
      // Proceed with cleanup even if already ended
    } finally {
      cleanupMediaAndConnections();
      router.push("/group-calls");
    }
  };

  const handleEndRoom = async () => {
    if (!room) return;
    try {
      await endGroupCall(room.id);
    } catch {
      // Proceed with cleanup
    } finally {
      cleanupMediaAndConnections();
      router.push("/group-calls");
    }
  };

  const toggleMic = () => {
    const next = !micEnabled;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
  };

  const toggleCam = () => {
    const next = !camEnabled;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCamEnabled(next);
  };

  const openInviteModal = async () => {
    setInviteOpen(true);
    setInviteFeedback("");
    setMatchesLoading(true);
    try {
      const data = await apiFetch<MatchItem[]>("/discovery/matches/");
      setMatches(data);
    } catch (err) {
      setInviteFeedback(
        err instanceof Error ? err.message : "Could not load mutual matches."
      );
    } finally {
      setMatchesLoading(false);
    }
  };

  const handleInviteMatch = async (matchUserId: string, displayName: string) => {
    if (!room) return;
    setInvitingUserId(matchUserId);
    setInviteFeedback("");
    try {
      const updated = await inviteToGroupCall(room.id, matchUserId);
      setRoom(updated);
      setInviteFeedback(`Invited ${displayName} to this room.`);
    } catch (err) {
      setInviteFeedback(
        err instanceof Error ? err.message : `Could not invite ${displayName}.`
      );
    } finally {
      setInvitingUserId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <SkeletonCard className="h-96" />
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14">
        <div className="glass-card space-y-4 rounded-3xl p-8 text-center">
          <p className="text-sm text-rose-200">{error || "Group Connect room not found."}</p>
          <Link
            href="/group-calls"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
          >
            <ArrowLeft size={14} /> Back to Group Connect
          </Link>
        </div>
      </div>
    );
  }

  const activeParticipants = room.participants.filter(
    (p) => p.status === "joined" || p.status === "invited"
  );
  const joinedParticipants = room.participants.filter((p) => p.status === "joined");
  const timerColor =
    remainingSeconds <= 60
      ? "border-rose-400/50 bg-rose-500/20 text-rose-200 animate-pulse"
      : remainingSeconds <= 300
        ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
        : "border-pink-400/35 bg-pink-500/15 text-pink-200";

  // Room Expired / Ended State
  if (!isRoomActive) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-xl px-4 py-16">
          <div className="glass-card space-y-5 rounded-3xl p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/20 text-rose-300">
              <Clock size={26} />
            </div>
            <h1 className="text-2xl font-bold text-white">
              {room.title || "Group Connect Room"} Ended
            </h1>
            <p className="text-sm text-slate-300">
              {endedReason ||
                (room.status === "expired"
                  ? "This 30-minute Group Connect session has expired."
                  : "This Group Connect room is no longer active.")}
            </p>
            <p className="text-xs text-slate-400">
              No recordings were made. Zero auto-renewal applies.
            </p>
            <Link
              href="/group-calls"
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-6 py-2.5 text-sm font-semibold text-white"
            >
              <ArrowLeft size={15} /> Back to Group Connect
            </Link>
          </div>
        </div>
      </PageTransition>
    );
  }

  // Explicit Non-Recorded Consent Gate before joining
  if (!hasJoinedWithConsent) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-xl px-4 py-14">
          <div className="glass-card space-y-6 rounded-3xl p-8">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
                <ShieldCheck size={14} /> Non-Recorded Consent Gate
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold ${timerColor}`}
              >
                <Clock size={13} /> {formatMMSS(remainingSeconds)}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-bold text-white">
                {room.title || "Group Connect Room"}
              </h1>
              <p className="mt-1 text-xs text-slate-300">
                Hosted by <span className="font-semibold text-white">{room.host_name}</span> •{" "}
                {room.call_type === "video" ? "Video Call" : "Audio Call"} •{" "}
                {joinedParticipants.length}/{room.max_participants} currently joined
              </p>
            </div>

            <div className="space-y-2 rounded-2xl border border-white/10 bg-white/5 p-4 text-xs text-slate-300">
              <p className="font-semibold text-white">Before entering this room:</p>
              <ul className="list-disc space-y-1 pl-4">
                <li>This call is strictly non-recorded by HeartLoop.</li>
                <li>Only mutually matched 18+ adults (max {room.max_participants}) can participate.</li>
                <li>The room automatically closes when the 30-minute timer reaches 00:00.</li>
              </ul>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-[#0B0B2B]/60 p-4 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-pink-500"
              />
              <span>
                I explicitly consent to join this unrecorded Group Connect {room.call_type} call
                and agree to respect everyone&apos;s privacy and safety.
              </span>
            </label>

            {actionError && (
              <p className="text-xs text-rose-300">{actionError}</p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3">
              {myParticipant?.status === "invited" ? (
                <button
                  type="button"
                  onClick={handleDeclineInvite}
                  className="rounded-full border border-rose-400/35 bg-rose-500/15 px-5 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                >
                  Decline Invite
                </button>
              ) : (
                <Link
                  href="/group-calls"
                  className="rounded-full border border-white/15 px-5 py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  Cancel
                </Link>
              )}

              <button
                type="button"
                disabled={!consentChecked || joining}
                onClick={handleJoinWithConsent}
                className="rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {joining ? "Joining..." : "Consent & Join Room"}
              </button>
            </div>
          </div>
        </div>
      </PageTransition>
    );
  }

  const remoteEntries = Object.entries(remoteStreams);

  return (
    <PageTransition>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        {/* Top Bar */}
        <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-3xl px-6 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-white">
                {room.title || "Group Connect Room"}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                <ShieldCheck size={12} /> No Recording
              </span>
              <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-300">
                {wsConnected ? "Live Signaling" : "Connecting..."}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Host: {room.host_name} • {joinedParticipants.length}/{room.max_participants} joined
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 font-mono text-sm font-bold ${timerColor}`}
            >
              <Clock size={15} />
              <span>{formatMMSS(remainingSeconds)}</span>
            </div>

            {isHost && activeParticipants.length < room.max_participants && (
              <button
                type="button"
                onClick={openInviteModal}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-pink-500/20 transition hover:opacity-95"
              >
                <UserPlus size={14} /> Invite Match
              </button>
            )}
          </div>
        </div>

        {mediaNotice && (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/15 px-4 py-2.5 text-xs text-amber-200">
            {mediaNotice}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-4">
          {/* Multi-Peer Video/Audio Grid */}
          <div className="space-y-4 lg:col-span-3">
            <div className="glass-card rounded-3xl p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Local Tile */}
                {room.call_type === "video" ? (
                  <div className="relative overflow-hidden rounded-2xl border border-pink-400/35 bg-black/50">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="h-56 w-full object-cover sm:h-64"
                    />
                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
                      <span>You</span>
                      {!micEnabled && <MicOff size={12} className="text-rose-300" />}
                      {!camEnabled && <VideoOff size={12} className="text-rose-300" />}
                    </div>
                  </div>
                ) : (
                  <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-pink-400/35 bg-[#0B0B2B]/70 p-4">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-pink-500 text-xl font-bold text-white">
                      You
                    </div>
                    <p className="mt-3 text-sm font-semibold text-white">You (Audio)</p>
                    <span className="mt-1 text-[11px] text-emerald-300">
                      {micEnabled ? "Mic On" : "Muted"}
                    </span>
                  </div>
                )}

                {/* Remote Peer Tiles */}
                {remoteEntries.map(([peerUserId, stream]) => (
                  <RemoteMediaTile
                    key={peerUserId}
                    stream={stream}
                    displayName={peerNames[peerUserId] || "Match"}
                    callType={room.call_type}
                  />
                ))}

                {remoteEntries.length === 0 && (
                  <div className="flex h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center sm:h-64">
                    <Users size={28} className="mb-2 text-pink-300/70" />
                    <p className="text-sm font-semibold text-white">Waiting for matches to join</p>
                    <p className="mt-1 max-w-xs text-xs text-slate-400">
                      Invite up to {room.max_participants - 1} mutual matches to join this 30-minute
                      unrecorded room.
                    </p>
                  </div>
                )}
              </div>

              {/* Controls Bar */}
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={toggleMic}
                  className="glass-pill flex items-center gap-2 rounded-full px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/15"
                  aria-label="Toggle Microphone"
                >
                  {micEnabled ? (
                    <>
                      <Mic size={18} /> Mute
                    </>
                  ) : (
                    <>
                      <MicOff size={18} className="text-rose-300" /> Unmute
                    </>
                  )}
                </button>

                {room.call_type === "video" && (
                  <button
                    type="button"
                    onClick={toggleCam}
                    className="glass-pill flex items-center gap-2 rounded-full px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/15"
                    aria-label="Toggle Camera"
                  >
                    {camEnabled ? (
                      <>
                        <Video size={18} /> Camera Off
                      </>
                    ) : (
                      <>
                        <VideoOff size={18} className="text-rose-300" /> Camera On
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  className="flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-3 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  <LogOut size={16} /> Leave Room
                </button>

                {isHost && (
                  <button
                    type="button"
                    onClick={handleEndRoom}
                    className="flex items-center gap-2 rounded-full bg-rose-600 px-5 py-3 text-xs font-semibold text-white shadow-lg shadow-rose-500/30 transition hover:bg-rose-500"
                  >
                    <PhoneOff size={16} /> End Room
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Participants Sidebar */}
          <aside className="glass-card flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">
                  Participants ({joinedParticipants.length}/{room.max_participants})
                </h2>
                <Users size={15} className="text-pink-300" />
              </div>

              <div className="space-y-2.5">
                {room.participants.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-pink-500 text-xs font-bold text-white">
                        {(p.display_name || "?")[0].toUpperCase()}
                      </div>
                      <div>
                        <p className="flex items-center gap-1 text-xs font-semibold text-white">
                          {p.display_name}
                          {p.role === "host" && (
                            <Crown size={11} className="text-amber-300" />
                          )}
                        </p>
                        <p className="text-[10px] capitalize text-slate-400">{p.role}</p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                        p.status === "joined"
                          ? "bg-emerald-500/20 text-emerald-200"
                          : p.status === "invited"
                            ? "bg-amber-500/20 text-amber-200"
                            : "bg-white/10 text-slate-400"
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {isHost && activeParticipants.length < room.max_participants && (
              <button
                type="button"
                onClick={openInviteModal}
                className="mt-5 flex w-full items-center justify-center gap-1.5 rounded-full border border-pink-400/40 bg-pink-500/15 py-2.5 text-xs font-semibold text-pink-200 transition hover:bg-pink-500/25"
              >
                <UserPlus size={14} /> Invite Mutual Match
              </button>
            )}
          </aside>
        </div>

        {/* Invite Match Modal */}
        {inviteOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="glass-card w-full max-w-md space-y-4 rounded-3xl p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-white">Invite Mutual Match</h3>
                  <p className="text-xs text-slate-400">
                    Up to {room.max_participants} total participants per room
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="rounded-full p-1.5 text-slate-300 hover:bg-white/10"
                  aria-label="Close Invite Modal"
                >
                  <X size={18} />
                </button>
              </div>

              {inviteFeedback && (
                <div className="rounded-xl border border-pink-400/30 bg-pink-500/15 px-3 py-2 text-xs text-pink-200">
                  {inviteFeedback}
                </div>
              )}

              {matchesLoading ? (
                <SkeletonCard className="h-32" />
              ) : matches.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  No mutual matches found yet. Match with people in Discover first!
                </p>
              ) : (
                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {matches.map((m) => {
                    const existing = room.participants.find(
                      (p) => p.user_id === m.partner.user_id
                    );
                    const alreadyIn =
                      existing && ["joined", "invited"].includes(existing.status);

                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 p-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={
                              m.partner.photos?.[0]?.url ||
                              `https://api.dicebear.com/9.x/glass/svg?seed=${encodeURIComponent(
                                m.partner.display_name
                              )}`
                            }
                            alt={m.partner.display_name}
                            className="h-10 w-10 rounded-xl object-cover"
                          />
                          <div>
                            <p className="text-xs font-semibold text-white">
                              {m.partner.display_name}
                            </p>
                            {m.partner.city && (
                              <p className="text-[11px] text-slate-400">{m.partner.city}</p>
                            )}
                          </div>
                        </div>

                        {alreadyIn ? (
                          <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] capitalize text-slate-300">
                            {existing.status}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={invitingUserId === m.partner.user_id}
                            onClick={() =>
                              handleInviteMatch(m.partner.user_id, m.partner.display_name)
                            }
                            className="rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
                          >
                            {invitingUserId === m.partner.user_id ? "Inviting..." : "Invite"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
