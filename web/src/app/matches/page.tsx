"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Heart, MapPin, ShieldCheck } from "lucide-react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { apiFetch, MatchItem } from "@/lib/api";

export default function MatchesPage() {
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadMatches = () => {
    setLoading(true);
    apiFetch<MatchItem[]>("/discovery/matches/")
      .then(setMatches)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load matches"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMatches();
  }, []);

  const handleUnmatch = async (matchId: string) => {
    await apiFetch(`/discovery/matches/${matchId}/unmatch/`, { method: "POST" });
    setMatches((prev) => prev.filter((m) => m.id !== matchId));
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">Mutual Matches</h1>
            <p className="text-xs text-slate-300">Only people who liked each other appear here.</p>
          </div>
          <Link
            href="/discover"
            className="rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-5 py-2 text-xs font-semibold text-white"
          >
            Discover More
          </Link>
        </div>

        {loading && (
          <div className="grid gap-5 sm:grid-cols-2">
            <SkeletonCard className="h-44" />
            <SkeletonCard className="h-44" />
          </div>
        )}

        {!loading && error && (
          <div className="glass-card rounded-3xl p-6 text-sm text-rose-200">{error}</div>
        )}

        {!loading && !error && matches.length === 0 && (
          <div className="glass-card rounded-3xl p-10 text-center">
            <Heart className="mx-auto mb-3 text-pink-400" size={28} />
            <p className="text-base font-semibold text-white">No mutual matches yet</p>
            <p className="mt-1 text-xs text-slate-300">Start exploring in Discover to spark your first match.</p>
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          {matches.map((m) => (
            <div key={m.id} className="glass-card flex flex-col justify-between rounded-3xl p-5">
              <div className="flex items-start gap-4">
                <img
                  src={
                    m.partner.photos?.[0]?.url ||
                    `https://api.dicebear.com/9.x/glass/svg?seed=${encodeURIComponent(m.partner.display_name)}`
                  }
                  alt={m.partner.display_name}
                  className="h-16 w-16 rounded-2xl object-cover"
                />
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-semibold text-white">
                      {m.partner.display_name}
                      {m.partner.age ? `, ${m.partner.age}` : ""}
                    </h2>
                    {m.partner.is_adult_verified && (
                      <ShieldCheck size={15} className="text-pink-300" />
                    )}
                  </div>
                  {m.partner.city && (
                    <p className="flex items-center gap-1 text-xs text-slate-300">
                      <MapPin size={12} /> {m.partner.city}
                    </p>
                  )}
                  <p className="mt-2 line-clamp-2 text-xs text-slate-300">{m.partner.bio}</p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-end gap-2">
                <Link
                  href="/chat"
                  className="rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Chat
                </Link>
                <button
                  onClick={() => handleUnmatch(m.id)}
                  className="rounded-full border border-white/15 px-3.5 py-1.5 text-xs text-slate-300 transition hover:bg-white/10"
                >
                  Unmatch
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </PageTransition>
  );
}
