"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageTransition } from "@/components/MotionPrimitives";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, setStoredTokens, UserSummary } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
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
      }>("/auth/login/", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          ...(totpCode ? { totp_code: totpCode } : {}),
        }),
      });
      setStoredTokens(res.tokens.access, res.tokens.refresh);
      await refreshUser();
      router.push(res.user.is_adult_verified ? "/discover" : "/verify-age");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login failed";
      if (message.toLowerCase().includes("totp")) setNeedsMfa(true);
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="glass-card rounded-3xl p-8">
          <h1 className="text-2xl font-bold text-white">Welcome Back</h1>
          <p className="mt-1 text-sm text-slate-300">Log in to your 18+ HeartLoop account.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:border-pink-400"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white outline-none focus:border-pink-400"
              />
            </div>

            {needsMfa && (
              <div>
                <label className="mb-1 block text-xs font-medium text-pink-300">
                  Authenticator MFA Code
                </label>
                <input
                  type="text"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  className="w-full rounded-xl border border-pink-400/40 bg-white/5 px-4 py-2.5 text-sm text-white outline-none"
                  placeholder="6-digit code"
                />
              </div>
            )}

            {error && (
              <p className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {error}
              </p>
            )}

            <button
              disabled={submitting}
              className="w-full rounded-full bg-gradient-to-r from-purple-600 to-pink-500 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:scale-[1.02] disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Login"}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-300">
            New to HeartLoop?{" "}
            <Link href="/register" className="font-semibold text-pink-300 hover:underline">
              Create an 18+ account
            </Link>
          </p>
        </div>
      </div>
    </PageTransition>
  );
}
