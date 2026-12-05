"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Ban, Flag, Image as ImageIcon, Mic, Phone, Send, Video } from "lucide-react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { useAuth } from "@/context/AuthContext";
import {
  apiFetch,
  CallSessionItem,
  ChatMessageItem,
  ConversationItem,
  getStoredTokens,
  WS_BASE,
} from "@/lib/api";

export default function ChatPage() {
  const router = useRouter();
  const { user } = useAuth();
  const reduceMotion = useReducedMotion();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [text, setText] = useState("");
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [loading, setLoading] = useState(true);
  const [statusNotice, setStatusNotice] = useState("");
  const [reportModal, setReportModal] = useState(false);
  const [reportReason, setReportReason] = useState("harassment");
  const [reportDetails, setReportDetails] = useState("");
  const wsRef = useRef<WebSocket | null>(null);

  const activeConv = conversations.find((c) => c.id === activeId) || null;

  useEffect(() => {
    apiFetch<ConversationItem[]>("/chat/conversations/")
      .then((list) => {
        setConversations(list);
        if (list.length > 0) setActiveId(list[0].id);
      })
      .catch((err) => setStatusNotice(err instanceof Error ? err.message : "Could not load chat"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!activeId) return;
    apiFetch<ChatMessageItem[]>(`/chat/conversations/${activeId}/messages/`)
      .then(setMessages)
      .catch(() => setMessages([]));

    const { access } = getStoredTokens();
    if (!access) return;

    const ws = new WebSocket(`${WS_BASE}/ws/chat/${activeId}/?token=${access}`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "message" && data.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
          );
          setPartnerTyping(false);
        } else if (data.type === "typing.start") {
          setPartnerTyping(true);
        } else if (data.type === "typing.stop") {
          setPartnerTyping(false);
        }
      } catch {
        // Ignore malformed WS events
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [activeId]);

  const sendTyping = (typing: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: typing ? "typing.start" : "typing.stop" }));
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !text.trim()) return;
    const body = text.trim();
    setText("");
    sendTyping(false);

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "message", message_type: "text", body }));
      return;
    }

    const msg = await apiFetch<ChatMessageItem>(`/chat/conversations/${activeId}/messages/`, {
      method: "POST",
      body: JSON.stringify({ message_type: "text", body }),
    });
    setMessages((prev) => [...prev, msg]);
  };

  const handleSendMedia = async (kind: "image" | "voice_note") => {
    if (!activeId) return;
    const isImage = kind === "image";
    const presign = await apiFetch<{ object_key: string; file_url: string }>("/chat/media/presign/", {
      method: "POST",
      body: JSON.stringify({
        filename: isImage ? "photo.jpg" : "voice_note.webm",
        content_type: isImage ? "image/jpeg" : "audio/webm",
      }),
    });

    const msg = await apiFetch<ChatMessageItem>(`/chat/conversations/${activeId}/messages/`, {
      method: "POST",
      body: JSON.stringify({
        message_type: kind,
        media_key: presign.object_key,
        media_url: presign.file_url,
        ...(isImage ? {} : { duration_seconds: 6 }),
      }),
    });
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
  };

  const handleBlock = async () => {
    if (!activeConv) return;
    await apiFetch("/safety/blocks/", {
      method: "POST",
      body: JSON.stringify({ target_user_id: activeConv.partner.user_id }),
    });
    setConversations((prev) => prev.filter((c) => c.id !== activeConv.id));
    setActiveId(null);
    setStatusNotice("User blocked. Messaging and calls are disabled.");
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv) return;
    await apiFetch("/safety/reports/", {
      method: "POST",
      body: JSON.stringify({
        reported_user_id: activeConv.partner.user_id,
        reason: reportReason,
        details: reportDetails,
      }),
    });
    setReportModal(false);
    setReportDetails("");
    setStatusNotice("Safety report submitted to our moderation team.");
  };

  const handleStartCall = async (callType: "voice" | "video") => {
    if (!activeConv) return;
    const call = await apiFetch<CallSessionItem>("/calls/initiate/", {
      method: "POST",
      body: JSON.stringify({
        callee_user_id: activeConv.partner.user_id,
        call_type: callType,
        caller_consent: true,
      }),
    });
    router.push(`/call/${call.id}`);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10">
        <SkeletonCard className="h-[32rem]" />
      </div>
    );
  }

  return (
    <PageTransition>
      <div className="mx-auto max-w-5xl px-4 py-10">
        {statusNotice && (
          <div className="mb-4 rounded-2xl border border-pink-400/35 bg-pink-500/15 px-4 py-2.5 text-xs text-pink-100">
            {statusNotice}
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-[260px_1fr]">
          {/* Conversations Sidebar */}
          <div className="glass-card rounded-3xl p-4">
            <h1 className="px-2 text-base font-bold text-white">Conversations</h1>
            <div className="mt-3 space-y-2">
              {conversations.length === 0 && (
                <p className="px-2 text-xs text-slate-400">
                  Match with someone in Discover to unlock 1:1 chat.
                </p>
              )}
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => setActiveId(conv.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition ${
                    conv.id === activeId ? "bg-pink-500/20 border border-pink-400/40" : "hover:bg-white/5"
                  }`}
                >
                  <div className="relative h-10 w-10 shrink-0 rounded-full bg-purple-700/50 text-center leading-10 font-semibold text-white">
                    {conv.partner.display_name[0]}
                    {conv.partner.online_status === "online" && (
                      <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0B0B2B]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">
                      {conv.partner.display_name}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">
                      {conv.last_message?.body || "Say hello"}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Active Chat Pane */}
          <div className="glass-card flex h-[34rem] flex-col rounded-3xl p-5">
            {activeConv ? (
              <>
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <p className="font-semibold text-white">{activeConv.partner.display_name}</p>
                    <p className="text-[11px] text-slate-400">
                      Status: {activeConv.partner.online_status}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleStartCall("voice")}
                      title="Free 1:1 voice call"
                      className="glass-pill flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-emerald-200"
                    >
                      <Phone size={13} /> Voice
                    </button>
                    <button
                      onClick={() => handleStartCall("video")}
                      title="Free 1:1 video call"
                      className="glass-pill flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-purple-200"
                    >
                      <Video size={13} /> Video
                    </button>
                    <button
                      onClick={() => setReportModal(true)}
                      className="glass-pill flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-amber-200"
                    >
                      <Flag size={13} /> Report
                    </button>
                    <button
                      onClick={handleBlock}
                      className="glass-pill flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-rose-200"
                    >
                      <Ban size={13} /> Block
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto py-4 pr-1">
                  <AnimatePresence initial={false}>
                    {messages.map((m) => {
                      const mine = m.sender_id === user?.id;
                      return (
                        <motion.div
                          key={m.id}
                          initial={reduceMotion ? false : { opacity: 0, x: mine ? 18 : -18 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.22 }}
                          className={`flex ${mine ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${
                              mine
                                ? "bg-gradient-to-r from-purple-600 to-pink-500 text-white"
                                : "border border-white/10 bg-white/10 text-slate-100"
                            }`}
                          >
                            {m.message_type === "text" && <p>{m.body}</p>}
                            {m.message_type === "voice_note" && (
                              <p className="flex items-center gap-1.5 text-xs">
                                <Mic size={14} /> Voice note ({m.duration_seconds || 5}s)
                              </p>
                            )}
                            {m.message_type === "image" && (
                              <p className="flex items-center gap-1.5 text-xs">
                                <ImageIcon size={14} /> Moderated image ({m.moderation_status})
                              </p>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>

                  {partnerTyping && (
                    <div className="flex items-center gap-1.5 px-2 text-xs text-pink-300">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-pink-400" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-pink-400 [animation-delay:0.15s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-pink-400 [animation-delay:0.3s]" />
                      <span className="ml-1">typing...</span>
                    </div>
                  )}
                </div>

                <form onSubmit={handleSendText} className="flex items-center gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => handleSendMedia("voice_note")}
                    title="Send voice note"
                    className="glass-pill rounded-full p-2.5 text-slate-200 hover:text-pink-300"
                  >
                    <Mic size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendMedia("image")}
                    title="Send moderated image"
                    className="glass-pill rounded-full p-2.5 text-slate-200 hover:text-pink-300"
                  >
                    <ImageIcon size={16} />
                  </button>
                  <input
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      sendTyping(Boolean(e.target.value));
                    }}
                    placeholder="Write a message..."
                    className="flex-1 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:border-pink-400"
                  />
                  <button
                    type="submit"
                    className="rounded-full bg-gradient-to-r from-purple-600 to-pink-500 p-2.5 text-white"
                  >
                    <Send size={16} />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
                Select a conversation to start chatting.
              </div>
            )}
          </div>
        </div>

        {reportModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
            <form onSubmit={handleReport} className="glass-card w-full max-w-sm rounded-3xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-white">Report User</h2>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#12123a] px-3 py-2 text-sm text-white"
              >
                <option value="harassment">Harassment or Abuse</option>
                <option value="underage_concern">Suspected Underage User</option>
                <option value="spam_scam">Spam or Scam</option>
                <option value="inappropriate_media">Inappropriate Media</option>
                <option value="impersonation">Impersonation</option>
              </select>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Optional details for moderators..."
                className="w-full rounded-xl border border-white/15 bg-white/5 p-3 text-sm text-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setReportModal(false)}
                  className="glass-pill flex-1 rounded-full py-2 text-xs text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-full bg-pink-500 py-2 text-xs font-semibold text-white"
                >
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
