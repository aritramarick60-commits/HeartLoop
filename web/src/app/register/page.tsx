"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageTransition } from "@/components/MotionPrimitives";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, setStoredTokens, UserSummary } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dob, setDob] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        user: UserSummary;
        tokens: { access: string; refresh: string };
      }>("/auth/register/", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          date_of_birth: dob,
          accepted_terms: acceptedTerms,
          accepted_privacy: acceptedPrivacy,
        }),
      });
      setStoredTokens(res.tokens.access, res.tokens.refresh);
      await refreshUser();
      router.push("/verify-age");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-md px-4 py-14">
        <div className="glass-card rounded-3xl p-8">
          <span className="glass-pill rounded-full px-3 py-1 text-[11px] font-semibold text-pink-300">
            Adults 18+ Only • DPDP Compliant
          </span>
          <h1 className="mt-3 text-2xl font-bold text-white">Create Your Account</h1>
          <p className="mt-1 text-sm text-slate-300">
            After registering, you&apos;ll complete a quick ID + liveness age check.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:border-pink-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Password (min 10 characters)
              </label>
              <input
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:border-pink-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Date of Birth</label>
              <input
                type="date"
                required
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:border-pink-400"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 accent-pink-500"
              />
              <span>
                I confirm I am 18+ and accept the{" "}
                <Link href="/terms" className="text-pink-300 underline">
                  Terms of Service
                </Link>
                .
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={acceptedPrivacy}
                onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                className="mt-0.5 accent-pink-500"
              />
              <span>
                I give explicit DPDP Act consent under the{" "}
                <Link href="/privacy" className="text-pink-300 underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>

            {error && (
              <p className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {error}
              </p>
            )}

            <button
              disabled={submitting}
              className="w-full rounded-full bg-gradient-to-r from-purple-600 to-pink-500 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:scale-[1.02] disabled:opacity-60"
            >
              {submitting ? "Creating account..." : "Continue to 18+ Verification"}
            </button>
          </form>
        </div>
      </div>
    </PageTransition>
  );
}
