"use client";

import { useEffect, useState } from "react";
import { PageTransition, SkeletonCard } from "@/components/MotionPrimitives";
import { apiFetch, InterestItem, ProfileData } from "@/lib/api";

export default function ProfilePage() {
  const [loading, setLoading] = useState(true);
  const [interests, setInterests] = useState<InterestItem[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [gender, setGender] = useState("woman");
  const [interestedIn, setInterestedIn] = useState<string[]>(["everyone"]);
  const [city, setCity] = useState("");
  const [minAge, setMinAge] = useState(20);
  const [maxAge, setMaxAge] = useState(38);
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [showOnline, setShowOnline] = useState(true);
  const [isDiscoverable, setIsDiscoverable] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const allInterests = await apiFetch<InterestItem[]>("/profiles/interests/");
        setInterests(allInterests);
        try {
          const prof = await apiFetch<ProfileData>("/profiles/me/");
          setDisplayName(prof.display_name);
          setBio(prof.bio);
          setGender(prof.gender);
          setInterestedIn(prof.interested_in.length ? prof.interested_in : ["everyone"]);
          setCity(prof.city);
          setMinAge(prof.min_age_pref);
          setMaxAge(prof.max_age_pref);
          setSelectedSlugs(prof.interests.map((i) => i.slug));
          setShowOnline(prof.show_online_status);
          setIsDiscoverable(prof.is_discoverable);
        } catch {
          // Profile does not exist yet
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const toggleSlug = (slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("");
    try {
      await apiFetch("/profiles/me/", {
        method: "PUT",
        body: JSON.stringify({
          display_name: displayName,
          bio,
          gender,
          interested_in: interestedIn,
          city,
          min_age_pref: Number(minAge),
          max_age_pref: Number(maxAge),
          interest_slugs: selectedSlugs,
          show_online_status: showOnline,
          is_discoverable: isDiscoverable,
        }),
      });
      setStatusMsg("Profile saved! Ready for discovery.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not save profile");
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <SkeletonCard className="h-96" />
      </div>
    );
  }

  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="glass-card rounded-3xl p-8">
          <h1 className="text-2xl font-bold text-white">Your Profile &amp; Preferences</h1>
          <p className="mt-1 text-xs text-slate-300">
            Interests power your discovery recommendations; privacy controls take effect immediately.
          </p>

          <form onSubmit={handleSave} className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Display Name</label>
                <input
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">City</label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bengaluru"
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-300">Bio</label>
              <textarea
                rows={3}
                maxLength={500}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white"
                placeholder="Tell verified matches what sparks a great conversation..."
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#12123a] px-3 py-2.5 text-sm text-white"
                >
                  <option value="woman">Woman</option>
                  <option value="man">Man</option>
                  <option value="non_binary">Non-binary</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Min Age (18+)</label>
                <input
                  type="number"
                  min={18}
                  max={99}
                  value={minAge}
                  onChange={(e) => setMinAge(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Max Age</label>
                <input
                  type="number"
                  min={18}
                  max={99}
                  value={maxAge}
                  onChange={(e) => setMaxAge(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs text-slate-300">Interests</label>
              <div className="flex flex-wrap gap-2">
                {interests.map((item) => {
                  const active = selectedSlugs.includes(item.slug);
                  return (
                    <button
                      type="button"
                      key={item.slug}
                      onClick={() => toggleSlug(item.slug)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                        active
                          ? "bg-gradient-to-r from-purple-600 to-pink-500 text-white shadow shadow-pink-500/30"
                          : "glass-pill text-slate-300 hover:text-white"
                      }`}
                    >
                      {item.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-2">
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={showOnline}
                  onChange={(e) => setShowOnline(e.target.checked)}
                  className="accent-pink-500"
                />
                Show my online status
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={isDiscoverable}
                  onChange={(e) => setIsDiscoverable(e.target.checked)}
                  className="accent-pink-500"
                />
                Show me in Discovery
              </label>
            </div>

            {statusMsg && (
              <p className="rounded-xl border border-pink-400/35 bg-pink-500/15 px-3 py-2 text-xs text-pink-100">
                {statusMsg}
              </p>
            )}

            <button className="w-full rounded-full bg-gradient-to-r from-purple-600 to-pink-500 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:scale-[1.01]">
              Save Profile
            </button>
          </form>
        </div>
      </div>
    </PageTransition>
  );
}
