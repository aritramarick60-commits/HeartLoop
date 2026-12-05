"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import { Heart, MapPin, ShieldCheck, Sparkles, X } from "lucide-react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { apiFetch, DiscoveryCardItem, MatchItem } from "@/lib/api";

function SwipeCard({
  card,
  onSwipe,
}: {
  card: DiscoveryCardItem;
  onSwipe: (action: "like" | "pass") => void;
}) {
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 220], [-14, 14]);
  const likeOpacity = useTransform(x, [30, 130], [0, 1]);
  const passOpacity = useTransform(x, [-130, -30], [1, 0]);

  const photo =
    card.profile.photos[0]?.url ||
    `https://api.dicebear.com/9.x/glass/svg?seed=${encodeURIComponent(card.profile.display_name)}`;

  return (
    <motion.div
      style={reduceMotion ? undefined : { x, rotate }}
      drag={reduceMotion ? false : "x"}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      onDragEnd={(_, info) => {
        if (info.offset.x > 110) onSwipe("like");
        else if (info.offset.x < -110) onSwipe("pass");
      }}
      initial={{ scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.25 }}
      className="glass-card relative w-full max-w-sm cursor-grab overflow-hidden rounded-3xl active:cursor-grabbing"
    >
      {!reduceMotion && (
        <>
          <motion.span
            style={{ opacity: likeOpacity }}
            className="absolute top-6 left-6 z-20 rounded-xl border-2 border-emerald-400 bg-emerald-500/20 px-3 py-1 text-sm font-bold text-emerald-200"
          >
            LIKE
          </motion.span>
          <motion.span
            style={{ opacity: passOpacity }}
            className="absolute top-6 right-6 z-20 rounded-xl border-2 border-rose-400 bg-rose-500/20 px-3 py-1 text-sm font-bold text-rose-200"
          >
            PASS
          </motion.span>
        </>
      )}

      <div className="relative h-80 w-full overflow-hidden bg-gradient-to-br from-purple-900/60 to-pink-900/40">
        <img
          src={photo}
          alt={card.profile.display_name}
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B2B] via-transparent to-transparent" />
        <div className="absolute right-4 bottom-4 left-4">
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-white">
              {card.profile.display_name}
              {card.profile.age ? `, ${card.profile.age}` : ""}
            </h2>
            {card.profile.is_adult_verified && (
              <ShieldCheck size={18} className="text-pink-300" />
            )}
          </div>
          {card.profile.city && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-300">
              <MapPin size={13} /> {card.profile.city}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-4 p-5">
        <p className="text-sm leading-relaxed text-slate-200">
          {card.profile.bio || "Ready to connect on HeartLoop."}
        </p>

        {card.shared_interest_count > 0 && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-pink-300">
            <Sparkles size={14} /> {card.shared_interest_count} shared interest
            {card.shared_interest_count > 1 ? "s" : ""}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          {card.profile.interests.map((tag) => (
            <span
              key={tag.slug}
              className="glass-pill rounded-full px-2.5 py-1 text-[11px] text-slate-200"
            >
              {tag.name}
            </span>
          ))}
        </div>

        <div className="flex items-center justify-center gap-6 pt-2">
          <button
            onClick={() => onSwipe("pass")}
            aria-label="Pass"
            className="flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/5 text-rose-300 transition hover:scale-110 hover:bg-rose-500/20"
          >
            <X size={24} />
          </button>
          <button
            onClick={() => onSwipe("like")}
            aria-label="Like"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-lg shadow-pink-500/35 transition hover:scale-110"
          >
            <Heart size={24} />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

export default function DiscoverPage() {
  const [cards, setCards] = useState<DiscoveryCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [matchPopup, setMatchPopup] = useState<MatchItem | null>(null);

  useEffect(() => {
    apiFetch<DiscoveryCardItem[]>("/discovery/feed/")
      .then(setCards)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load discovery"))
      .finally(() => setLoading(false));
  }, []);

  const handleSwipe = async (action: "like" | "pass") => {
    const current = cards[0];
    if (!current) return;
    setCards((prev) => prev.slice(1));

    try {
      const res = await apiFetch<{ matched: boolean; match: MatchItem | null }>(
        "/discovery/swipe/",
        {
          method: "POST",
          body: JSON.stringify({ target_user_id: current.profile.user_id, action }),
        }
      );
      if (res.matched && res.match) {
        setMatchPopup(res.match);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Swipe failed");
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-12">
        <h1 className="mb-6 text-2xl font-bold text-white">Discover Verified Adults</h1>

        {loading && <SkeletonCard className="h-[32rem] w-full max-w-sm" />}

        {!loading && error && (
          <div className="glass-card w-full max-w-sm rounded-3xl p-6 text-center text-sm text-rose-200">
            <p>{error}</p>
            <Link
              href="/verify-age"
              className="mt-4 inline-block rounded-full bg-pink-500 px-5 py-2 text-xs font-semibold text-white"
            >
              Complete 18+ Verification / Profile
            </Link>
          </div>
        )}

        {!loading && !error && cards.length === 0 && (
          <div className="glass-card w-full max-w-sm rounded-3xl p-8 text-center">
            <p className="text-base font-semibold text-white">You&apos;re all caught up!</p>
            <p className="mt-2 text-xs text-slate-300">
              Check your mutual matches or update your preferences in Profile.
            </p>
            <Link
              href="/matches"
              className="mt-5 inline-block rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-6 py-2.5 text-xs font-semibold text-white"
            >
              View Matches
            </Link>
          </div>
        )}

        <AnimatePresence mode="popLayout">
          {cards[0] && <SwipeCard key={cards[0].profile.user_id} card={cards[0]} onSwipe={handleSwipe} />}
        </AnimatePresence>

        {/* "It's a Match!" Heart Burst Popup */}
        <AnimatePresence>
          {matchPopup && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#070720]/80 px-4 backdrop-blur-md"
            >
              <motion.div
                initial={{ scale: 0.75, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.85, opacity: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 18 }}
                className="glass-card relative max-w-sm rounded-3xl p-8 text-center"
              >
                <motion.div
                  animate={{ scale: [1, 1.25, 1] }}
                  transition={{ duration: 0.9, repeat: 2 }}
                  className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow-xl shadow-pink-500/45"
                >
                  <Heart size={32} fill="currentColor" />
                </motion.div>
                <h2 className="text-2xl font-bold text-white">It&apos;s a Match!</h2>
                <p className="mt-2 text-sm text-slate-300">
                  You and <span className="font-semibold text-pink-300">{matchPopup.partner.display_name}</span>{" "}
                  liked each other.
                </p>
                <div className="mt-6 flex gap-3">
                  <button
                    onClick={() => setMatchPopup(null)}
                    className="glass-pill flex-1 rounded-full py-2.5 text-xs font-semibold text-white"
                  >
                    Keep Swiping
                  </button>
                  <Link
                    href="/matches"
                    className="flex-1 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 py-2.5 text-xs font-semibold text-white"
                  >
                    See Matches
                  </Link>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </PageTransition>
  );
}
