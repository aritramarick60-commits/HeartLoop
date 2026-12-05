"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Clock,
  IndianRupee,
  Lock,
  Mic,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  X,
} from "lucide-react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { useAuth } from "@/context/AuthContext";
import {
  createGroupCall,
  createPaymentOrder,
  declineGroupCall,
  GroupCallRoom,
  listGroupCalls,
  verifyPayment,
} from "@/lib/api";

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  theme?: { color?: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
}

interface RazorpayInstance {
  open: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function formatMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function GroupCallsHubPage() {
  const router = useRouter();
  const { user } = useAuth();

  const [rooms, setRooms] = useState<GroupCallRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const [title, setTitle] = useState("");
  const [callType, setCallType] = useState<"video" | "audio">("video");
  const [creating, setCreating] = useState(false);
  const [decliningId, setDecliningId] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    setError("");
    try {
      const data = await listGroupCalls();
      setRooms(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Group Connect rooms.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const handleStartRoom = async () => {
    setCreating(true);
    setActionError("");
    setStatusMessage("Creating ₹5 one-time Razorpay order...");

    try {
      const order = await createPaymentOrder();

      if (order.sandbox) {
        setStatusMessage("Sandbox mode: verifying ₹5 test payment...");
        await verifyPayment({
          payment_id: order.id,
          razorpay_order_id: order.razorpay_order_id,
          razorpay_payment_id: `pay_sandbox_${Date.now()}`,
          razorpay_signature: order.sandbox_token || "sandbox_verified_token",
        });
      } else {
        setStatusMessage("Opening Razorpay checkout...");
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          throw new Error("Unable to load Razorpay Checkout. Please check your connection.");
        }

        const rzpResponse = await new Promise<RazorpaySuccessResponse>((resolve, reject) => {
          const rzp = new window.Razorpay!({
            key: order.key_id,
            amount: order.amount_paise,
            currency: order.currency,
            name: "HeartLoop",
            description: "Group Connect — 30-min Room (One-Time, No Auto-Renewal)",
            order_id: order.razorpay_order_id,
            theme: { color: "#ec4899" },
            handler: (response) => resolve(response),
            modal: {
              ondismiss: () => reject(new Error("Payment cancelled before completion.")),
            },
          });
          rzp.open();
        });

        setStatusMessage("Verifying payment with HeartLoop...");
        await verifyPayment({
          payment_id: order.id,
          razorpay_order_id: rzpResponse.razorpay_order_id,
          razorpay_payment_id: rzpResponse.razorpay_payment_id,
          razorpay_signature: rzpResponse.razorpay_signature,
        });
      }

      setStatusMessage("Payment verified! Opening your 30-minute room...");
      const room = await createGroupCall({
        payment_id: order.id,
        title: title.trim() || undefined,
        call_type: callType,
      });

      router.push(`/group-calls/${room.id}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not start Group Connect room.");
      setStatusMessage("");
      setCreating(false);
    }
  };

  const handleDecline = async (roomId: string) => {
    setDecliningId(roomId);
    setActionError("");
    try {
      await declineGroupCall(roomId);
      await loadRooms();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to decline invite.");
    } finally {
      setDecliningId(null);
    }
  };

  const getMyParticipant = (room: GroupCallRoom) =>
    room.participants.find((p) => p.user_id === user?.id);

  const pendingInvites = rooms.filter((room) => {
    const me = getMyParticipant(room);
    return room.status === "active" && me?.status === "invited";
  });

  const activeRooms = rooms.filter((room) => {
    const me = getMyParticipant(room);
    return (
      room.status === "active" &&
      me?.status !== "invited" &&
      me?.status !== "declined"
    );
  });

  const pastRooms = rooms.filter((room) => {
    const me = getMyParticipant(room);
    return room.status !== "active" || me?.status === "declined";
  });

  return (
    <PageTransition>
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-12">
        {/* Hero / Transparent Pricing & Safety Banner */}
        <section className="glass-card relative overflow-hidden rounded-3xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-pink-500/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-purple-600/20 blur-3xl" />

          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1 text-xs font-semibold text-emerald-200">
                <ShieldCheck size={14} /> Non-Recorded • Consent Required • Mutual Matches Only
              </div>
              <h1 className="text-3xl font-bold tracking-tight text-white">
                Group Connect
              </h1>
              <p className="text-sm leading-relaxed text-slate-300">
                Host an intimate 30-minute video or audio room with up to{" "}
                <span className="font-semibold text-white">6 mutually matched people</span>.
                Flat <span className="font-semibold text-pink-300">₹5 one-time</span> per room
                (host pays) — zero subscriptions and zero auto-renewal.
              </p>

              <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-medium text-slate-200">
                <span className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1">
                  <IndianRupee size={12} className="text-pink-300" /> ₹5 One-Time
                </span>
                <span className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1">
                  <Clock size={12} className="text-purple-300" /> 30-Min Live Timer
                </span>
                <span className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1">
                  <Users size={12} className="text-pink-300" /> Max 6 Mutual Matches
                </span>
                <span className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1">
                  <Lock size={12} className="text-emerald-300" /> Zero Auto-Renewal
                </span>
              </div>
            </div>

            {/* Start Room Card */}
            <div className="w-full rounded-2xl border border-white/15 bg-[#0B0B2B]/70 p-5 lg:w-80">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-pink-300">
                  Host a Room
                </span>
                <span className="rounded-full bg-pink-500/20 px-2.5 py-0.5 text-xs font-bold text-pink-200">
                  ₹5 / 30 min
                </span>
              </div>

              <div className="space-y-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={80}
                  placeholder="Room title (optional)"
                  disabled={creating}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-sm text-white placeholder:text-slate-400 focus:border-pink-400 focus:outline-none"
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setCallType("video")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      callType === "video"
                        ? "border-pink-400/60 bg-pink-500/20 text-white"
                        : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <Video size={14} /> Video
                  </button>
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setCallType("audio")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      callType === "audio"
                        ? "border-pink-400/60 bg-pink-500/20 text-white"
                        : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <Mic size={14} /> Audio
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleStartRoom}
                  disabled={creating}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:scale-[1.01] hover:shadow-pink-500/40 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Sparkles size={15} />
                  {creating ? "Setting up room..." : "Start 30-min Room (₹5)"}
                </button>

                {statusMessage && (
                  <p className="text-center text-[11px] text-emerald-300">{statusMessage}</p>
                )}
              </div>
            </div>
          </div>
        </section>

        {actionError && (
          <div className="rounded-2xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
            {actionError}
          </div>
        )}

        {/* Rooms Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Your Group Connect Rooms</h2>
            <p className="text-xs text-slate-400">
              Pending invites, live sessions, and completed rooms
            </p>
          </div>
          <button
            type="button"
            onClick={loadRooms}
            className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/15"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        {loading && (
          <div className="grid gap-4 sm:grid-cols-2">
            <SkeletonCard className="h-40" />
            <SkeletonCard className="h-40" />
          </div>
        )}

        {!loading && error && (
          <div className="glass-card rounded-3xl p-6 text-sm text-rose-200">{error}</div>
        )}

        {!loading && !error && (
          <div className="space-y-8">
            {/* Pending Invites */}
            {pendingInvites.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Pending Invites ({pendingInvites.length})
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  {pendingInvites.map((room) => {
                    const joinedCount = room.participants.filter(
                      (p) => p.status === "joined"
                    ).length;
                    return (
                      <div
                        key={room.id}
                        className="glass-card flex flex-col justify-between rounded-3xl border border-amber-400/30 p-5"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                              Invited by {room.host_name}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-mono text-pink-200">
                              <Clock size={12} /> {formatMMSS(room.remaining_seconds)}
                            </span>
                          </div>
                          <h4 className="text-base font-semibold text-white">
                            {room.title || "Group Connect Room"}
                          </h4>
                          <p className="text-xs text-slate-300">
                            {room.call_type === "video" ? "Video" : "Audio"} • {joinedCount}/
                            {room.max_participants} joined • Non-recorded
                          </p>
                        </div>

                        <div className="mt-4 flex items-center gap-2">
                          <Link
                            href={`/group-calls/${room.id}`}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95"
                          >
                            <Check size={14} /> Accept &amp; Join
                          </Link>
                          <button
                            type="button"
                            disabled={decliningId === room.id}
                            onClick={() => handleDecline(room.id)}
                            className="inline-flex items-center gap-1 rounded-full border border-rose-400/35 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                          >
                            <X size={14} /> Decline
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Active Rooms */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Active Rooms ({activeRooms.length})
              </h3>
              {activeRooms.length === 0 ? (
                <div className="glass-card rounded-3xl p-8 text-center">
                  <Users className="mx-auto mb-2 text-pink-400" size={26} />
                  <p className="text-sm font-semibold text-white">No active rooms right now</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Start a ₹5 30-minute room above and invite up to 5 mutual matches.
                  </p>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {activeRooms.map((room) => {
                    const joinedCount = room.participants.filter(
                      (p) => p.status === "joined"
                    ).length;
                    const isHost = room.host_id === user?.id;
                    return (
                      <div
                        key={room.id}
                        className="glass-card flex flex-col justify-between rounded-3xl p-5"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              Live {isHost ? "• Host" : ""}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-pink-200">
                              <Clock size={12} /> {formatMMSS(room.remaining_seconds)}
                            </span>
                          </div>
                          <h4 className="text-base font-semibold text-white">
                            {room.title || "Group Connect Room"}
                          </h4>
                          <p className="text-xs text-slate-300">
                            Host: {room.host_name} •{" "}
                            {room.call_type === "video" ? "Video" : "Audio"} • {joinedCount}/
                            {room.max_participants} in room
                          </p>
                        </div>

                        <div className="mt-4 flex justify-end">
                          <Link
                            href={`/group-calls/${room.id}`}
                            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-4 py-2 text-xs font-semibold text-white transition hover:opacity-95"
                          >
                            Enter Room <ArrowRight size={14} />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Past / Expired Rooms */}
            {pastRooms.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Past &amp; Expired Rooms ({pastRooms.length})
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  {pastRooms.map((room) => {
                    const me = getMyParticipant(room);
                    const badgeLabel =
                      me?.status === "declined" ? "declined" : room.status || "ended";
                    return (
                      <div
                        key={room.id}
                        className="glass-card rounded-3xl p-5 opacity-80"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-white">
                            {room.title || "Group Connect Room"}
                          </h4>
                          <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                            {badgeLabel}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-400">
                          Host: {room.host_name} •{" "}
                          {room.call_type === "video" ? "Video" : "Audio"} •{" "}
                          {room.duration_minutes} min session
                        </p>
                        {room.ended_at && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            Ended {new Date(room.ended_at).toLocaleString()}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </PageTransition>
  );
}
