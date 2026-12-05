"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { apiFetch, NotificationItem } from "@/lib/api";

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<NotificationItem[]>("/notifications/")
      .then(setItems)
      .finally(() => setLoading(false));
  }, []);

  const markAllRead = async () => {
    await apiFetch("/notifications/read-all/", { method: "POST" });
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Bell size={22} className="text-pink-300" /> Notifications
          </h1>
          <button
            onClick={markAllRead}
            className="glass-pill flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium text-white"
          >
            <CheckCheck size={14} /> Mark all read
          </button>
        </div>

        {loading && <SkeletonCard className="h-56" />}

        {!loading && items.length === 0 && (
          <div className="glass-card rounded-3xl p-8 text-center text-sm text-slate-300">
            No notifications yet.
          </div>
        )}

        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className={`glass-card rounded-2xl p-4 ${
                item.is_read ? "opacity-75" : "border-pink-400/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-white">{item.title}</p>
                {!item.is_read && (
                  <span className="rounded-full bg-pink-500 px-2 py-0.5 text-[10px] font-bold text-white">
                    NEW
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-300">{item.body}</p>
              {typeof item.payload?.call_id === "string" && (
                <Link
                  href={`/call/${item.payload.call_id}`}
                  className="mt-2 inline-block rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-3.5 py-1 text-[11px] font-semibold text-white"
                >
                  Open Incoming Call
                </Link>
              )}
            </div>
          ))}
        </div>
      </div>
    </PageTransition>
  );
}
