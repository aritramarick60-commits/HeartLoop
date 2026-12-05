"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Mic, MicOff, Phone, PhoneOff, ShieldCheck, Video, VideoOff } from "lucide-react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, CallSessionItem, getStoredTokens, WS_BASE } from "@/lib/api";

export default function OneToOneCallPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const reduceMotion = useReducedMotion();

  const [call, setCall] = useState<CallSessionItem | null>(null);
  const [consentChecked, setConsentChecked] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [mediaNotice, setMediaNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    apiFetch<CallSessionItem>(`/calls/${id}/`)
      .then((c) => {
        setCall(c);
        setCamEnabled(c.call_type === "video");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load call."))
      .finally(() => setLoading(false));
  }, [id]);

  const startWebRTC = async (session: CallSessionItem, isCaller: boolean) => {
    if (pcRef.current) return;
    try {
      const iceRes = await apiFetch<{ ice_servers: RTCIceServer[] }>("/calls/ice-servers/");
      const pc = new RTCPeerConnection({ iceServers: iceRes.ice_servers });
      pcRef.current = pc;

      pc.onicecandidate = (evt) => {
        if (evt.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "webrtc.ice", data: evt.candidate }));
        }
      };

      pc.ontrack = (evt) => {
        if (remoteVideoRef.current && evt.streams[0]) {
          remoteVideoRef.current.srcObject = evt.streams[0];
        }
      };

      if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: session.call_type === "video",
          });
          localStreamRef.current = stream;
          stream.getTracks().forEach((track) => pc.addTrack(track, stream));
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
        } catch {
          setMediaNotice("Microphone/camera permission unavailable; signaling connected.");
        }
      }

      if (isCaller) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        wsRef.current?.send(JSON.stringify({ type: "webrtc.offer", data: offer }));
      }
    } catch {
      setMediaNotice("WebRTC setup fallback active.");
    }
  };

  useEffect(() => {
    if (!call || !user) return;
    const { access } = getStoredTokens();
    if (!access) return;

    const ws = new WebSocket(`${WS_BASE}/ws/calls/${call.id}/?token=${access}`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (call.status === "active" && call.caller_id === user.id) {
        startWebRTC(call, true);
      }
    };

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === "call.accepted" && msg.call) {
        setCall(msg.call);
        if (msg.call.caller_id === user.id) {
          await startWebRTC(msg.call, true);
        }
      } else if (msg.type === "call.declined" || msg.type === "call.ended") {
        if (msg.call) setCall(msg.call);
      } else if (msg.type === "webrtc.offer" && msg.data) {
        await startWebRTC(call, false);
        const pc = pcRef.current;
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.data));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(JSON.stringify({ type: "webrtc.answer", data: answer }));
        }
      } else if (msg.type === "webrtc.answer" && msg.data && pcRef.current) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.data));
      } else if (msg.type === "webrtc.ice" && msg.data && pcRef.current) {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.data));
      }
    };

    return () => {
      ws.close();
      pcRef.current?.close();
      pcRef.current = null;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [call?.id, call?.status, user?.id]);

  const handleRespond = async (accept: boolean) => {
    if (!call) return;
    const updated = await apiFetch<CallSessionItem>(`/calls/${call.id}/respond/`, {
      method: "POST",
      body: JSON.stringify({ accept, consent_given: accept ? consentChecked : false }),
    });
    setCall(updated);
  };

  const handleEnd = async () => {
    if (!call) return;
    const updated = await apiFetch<CallSessionItem>(`/calls/${call.id}/end/`, {
      method: "POST",
      body: JSON.stringify({ reason: "hangup" }),
    });
    setCall(updated);
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    setTimeout(() => router.push("/chat"), 700);
  };

  const toggleMic = () => {
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !micEnabled));
    setMicEnabled((v) => !v);
  };

  const toggleCam = () => {
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !camEnabled));
    setCamEnabled((v) => !v);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <SkeletonCard className="h-96" />
      </div>
    );
  }

  if (error || !call) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14">
        <div className="glass-card rounded-3xl p-8 text-center text-sm text-rose-200">
          {error || "Call not found."}
        </div>
      </div>
    );
  }

  const isCallee = user?.id === call.callee_id;
  const partnerName = isCallee ? call.caller_name : call.callee_name;
  const isRinging = call.status === "ringing";

  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="glass-card rounded-3xl p-8 text-center">
          <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-4 py-1 text-xs font-medium text-emerald-200">
            <ShieldCheck size={14} /> Free 1:1 {call.call_type} call • Consent Required • No Recording
          </div>

          <h1 className="text-2xl font-bold text-white">{partnerName}</h1>
          <p className="mt-1 text-xs uppercase tracking-wider text-pink-300">{call.status}</p>

          {/* Pulsing rings while connecting/ringing */}
          {isRinging && (
            <div className="relative mx-auto my-10 flex h-36 w-36 items-center justify-center">
              {!reduceMotion &&
                [0, 1, 2].map((ring) => (
                  <motion.span
                    key={ring}
                    className="absolute inset-0 rounded-full border border-pink-400/50"
                    initial={{ scale: 0.7, opacity: 0.75 }}
                    animate={{ scale: 1.7, opacity: 0 }}
                    transition={{
                      duration: 2.2,
                      repeat: Infinity,
                      delay: ring * 0.65,
                      ease: "easeOut",
                    }}
                  />
                ))}
              <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-pink-500 text-2xl font-bold text-white shadow-xl shadow-pink-500/40">
                {partnerName[0]}
              </div>
            </div>
          )}

          {call.status === "active" && call.call_type === "video" && (
            <div className="my-6 grid gap-4 sm:grid-cols-2">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-56 w-full rounded-2xl border border-white/10 bg-black/40 object-cover"
              />
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="h-56 w-full rounded-2xl border border-white/10 bg-black/40 object-cover"
              />
            </div>
          )}

          {call.status === "active" && call.call_type === "voice" && (
            <div className="my-8">
              <audio ref={remoteVideoRef} autoPlay />
              <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-pink-500 text-2xl font-bold text-white">
                {partnerName[0]}
              </div>
              <p className="mt-3 text-xs text-emerald-300">Connected (Voice)</p>
            </div>
          )}

          {mediaNotice && <p className="mb-4 text-xs text-amber-200">{mediaNotice}</p>}

          {isRinging && isCallee ? (
            <div className="space-y-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="accent-pink-500"
                />
                I consent to join this unrecorded 1:1 {call.call_type} call
              </label>
              <div className="flex justify-center gap-4">
                <button
                  onClick={() => handleRespond(false)}
                  className="flex items-center gap-2 rounded-full border border-rose-400/40 bg-rose-500/20 px-6 py-3 text-sm font-semibold text-rose-200"
                >
                  <PhoneOff size={18} /> Decline
                </button>
                <button
                  onClick={() => handleRespond(true)}
                  className="flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-3 text-sm font-semibold text-white"
                >
                  <Phone size={18} /> Accept Call
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-6 flex justify-center gap-4">
              {call.status === "active" && (
                <>
                  <button
                    onClick={toggleMic}
                    className="glass-pill rounded-full p-3.5 text-white"
                    aria-label="Toggle Microphone"
                  >
                    {micEnabled ? <Mic size={20} /> : <MicOff size={20} className="text-rose-300" />}
                  </button>
                  {call.call_type === "video" && (
                    <button
                      onClick={toggleCam}
                      className="glass-pill rounded-full p-3.5 text-white"
                      aria-label="Toggle Camera"
                    >
                      {camEnabled ? (
                        <Video size={20} />
                      ) : (
                        <VideoOff size={20} className="text-rose-300" />
                      )}
                    </button>
                  )}
                </>
              )}
              {["ringing", "active"].includes(call.status) && (
                <button
                  onClick={handleEnd}
                  className="flex items-center gap-2 rounded-full bg-rose-600 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-rose-500/30"
                >
                  <PhoneOff size={18} /> End Call
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
