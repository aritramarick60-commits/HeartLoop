"use client";

import { useEffect, useState } from "react";
import { ShieldAlert, Users, IndianRupee } from "lucide-react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { apiFetch, GroupCallsAdminMetrics } from "@/lib/api";

interface AnalyticsData {
  total_users: number;
  verified_adults: number;
  pending_verifications: number;
  active_matches: number;
  open_reports: number;
  active_suspensions: number;
  group_calls?: GroupCallsAdminMetrics;
}

interface ReportItem {
  id: string;
  reporter_email: string;
  reported_email: string;
  reason: string;
  details: string;
  status: string;
}

interface VerificationItem {
  id: string;
  user_email: string;
  method: string;
  document_type: string;
  liveness_confidence: number;
  status: string;
}

export default function AdminPanelPage() {
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [verifications, setVerifications] = useState<VerificationItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    try {
      const [stats, reps, vers] = await Promise.all([
        apiFetch<AnalyticsData>("/admin-panel/analytics/"),
        apiFetch<ReportItem[]>("/admin-panel/reports/"),
        apiFetch<VerificationItem[]>("/admin-panel/verifications/"),
      ]);
      setAnalytics(stats);
      setReports(reps);
      setVerifications(vers);
    } catch (err) {
      setError(err instanceof Error ? err.message : "MFA-enabled staff role required.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const decideVerification = async (id: string, decision: "approved" | "rejected") => {
    await apiFetch(`/admin-panel/verifications/${id}/decision/`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    });
    loadAll();
  };

  const resolveReport = async (id: string, status: "resolved" | "dismissed") => {
    await apiFetch(`/admin-panel/reports/${id}/resolve/`, {
      method: "POST",
      body: JSON.stringify({ status }),
    });
    loadAll();
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <SkeletonCard className="h-64" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="glass-card rounded-3xl p-8 text-center">
          <ShieldAlert className="mx-auto mb-3 text-rose-300" size={28} />
          <p className="text-sm text-rose-200">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <PageTransition>
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-12">
        <div>
          <h1 className="text-2xl font-bold text-white">Admin &amp; Safety Console</h1>
          <p className="text-xs text-slate-300">MFA-verified • All actions recorded to Audit Logs</p>
        </div>

        {analytics && (
          <>
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {(
                [
                  ["total_users", analytics.total_users],
                  ["verified_adults", analytics.verified_adults],
                  ["pending_verifications", analytics.pending_verifications],
                  ["active_matches", analytics.active_matches],
                  ["open_reports", analytics.open_reports],
                  ["active_suspensions", analytics.active_suspensions],
                ] as const
              ).map(([key, val]) => (
                <div key={key} className="glass-card rounded-2xl p-4">
                  <p className="text-[11px] uppercase text-slate-400">{key.replace(/_/g, " ")}</p>
                  <p className="mt-1 text-2xl font-bold text-pink-300">{val}</p>
                </div>
              ))}
            </div>

            {analytics.group_calls && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Users size={16} className="text-pink-300" />
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                    Group Connect &amp; Payments
                  </h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="glass-card rounded-2xl p-4">
                    <p className="text-[11px] uppercase text-slate-400">Total Group Rooms</p>
                    <p className="mt-1 text-2xl font-bold text-purple-300">
                      {analytics.group_calls.total_rooms}
                    </p>
                  </div>
                  <div className="glass-card rounded-2xl p-4">
                    <p className="text-[11px] uppercase text-slate-400">Active Group Rooms</p>
                    <p className="mt-1 text-2xl font-bold text-emerald-300">
                      {analytics.group_calls.active_rooms}
                    </p>
                  </div>
                  <div className="glass-card rounded-2xl p-4">
                    <p className="text-[11px] uppercase text-slate-400">Verified Payments</p>
                    <p className="mt-1 text-2xl font-bold text-pink-300">
                      {analytics.group_calls.total_verified_payments}
                    </p>
                  </div>
                  <div className="glass-card rounded-2xl p-4">
                    <p className="flex items-center gap-1 text-[11px] uppercase text-slate-400">
                      <IndianRupee size={12} /> Total Revenue
                    </p>
                    <p className="mt-1 text-2xl font-bold text-amber-300">
                      ₹
                      {(analytics.group_calls.total_revenue_paise / 100).toFixed(
                        analytics.group_calls.total_revenue_paise % 100 === 0 ? 0 : 2
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="glass-card rounded-3xl p-6">
            <h2 className="text-base font-semibold text-white">18+ Verification Queue</h2>
            <div className="mt-4 space-y-3">
              {verifications.map((v) => (
                <div key={v.id} className="rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{v.user_email}</span>
                    <span className="text-pink-300">{v.status}</span>
                  </div>
                  <p className="mt-1 text-slate-300">
                    {v.method} • {v.document_type} • Liveness: {Math.round(v.liveness_confidence * 100)}%
                  </p>
                  {v.status === "pending" && (
                    <div className="mt-2.5 flex gap-2">
                      <button
                        onClick={() => decideVerification(v.id, "approved")}
                        className="rounded-full bg-emerald-500/80 px-3 py-1 text-white"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => decideVerification(v.id, "rejected")}
                        className="rounded-full bg-rose-500/80 px-3 py-1 text-white"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card rounded-3xl p-6">
            <h2 className="text-base font-semibold text-white">Safety Reports</h2>
            <div className="mt-4 space-y-3">
              {reports.map((r) => (
                <div key={r.id} className="rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{r.reported_email}</span>
                    <span className="text-amber-300">{r.status}</span>
                  </div>
                  <p className="mt-1 text-slate-300">
                    {r.reason} — {r.details || "No notes"}
                  </p>
                  {r.status === "open" && (
                    <div className="mt-2.5 flex gap-2">
                      <button
                        onClick={() => resolveReport(r.id, "resolved")}
                        className="rounded-full bg-purple-600 px-3 py-1 text-white"
                      >
                        Resolve
                      </button>
                      <button
                        onClick={() => resolveReport(r.id, "dismissed")}
                        className="rounded-full border border-white/15 px-3 py-1 text-slate-300"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
