"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { PageTransition } from "@/components/MotionPrimitives";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

export default function VerifyAgePage() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const [method, setMethod] = useState("govt_id_ocr");
  const [documentType, setDocumentType] = useState("aadhaar");
  const [documentLast4, setDocumentLast4] = useState("");
  const [submittedDob, setSubmittedDob] = useState("");
  const [livenessPassed, setLivenessPassed] = useState(true);
  const [consent, setConsent] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        is_adult_verified: boolean;
        age_verification_status: string;
        attempt: { status: string; rejection_reason?: string };
      }>("/verification/age/submit/", {
        method: "POST",
        body: JSON.stringify({
          method,
          document_type: documentType,
          document_last4: documentLast4,
          submitted_dob: submittedDob,
          liveness_passed: livenessPassed,
          liveness_confidence: livenessPassed ? 0.95 : 0.4,
          consent_to_verify: consent,
        }),
      });
      await refreshUser();
      if (res.is_adult_verified) {
        setMessage("18+ verification approved! Taking you to your profile...");
        setTimeout(() => router.push("/profile"), 900);
      } else {
        setError(res.attempt.rejection_reason || `Status: ${res.age_verification_status}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-lg px-4 py-14">
        <div className="glass-card rounded-3xl p-8">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-pink-500/20 p-3 text-pink-300">
              <ShieldCheck size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">18+ Age Verification</h1>
              <p className="text-xs text-slate-300">
                Current status:{" "}
                <span className="font-semibold text-pink-300">
                  {user?.age_verification_status || "unverified"}
                </span>
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-300">
            Beyond a typed birthday, HeartLoop checks government ID consistency and selfie liveness.
            Only a salted hash of the last 4 characters is stored.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Verification Method</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#12123a] px-3 py-2.5 text-sm text-white"
                >
                  <option value="govt_id_ocr">Govt ID + Selfie Liveness</option>
                  <option value="digilocker">DigiLocker OAuth</option>
                  <option value="sandbox_mock">Sandbox Test Provider</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Document Type</label>
                <select
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#12123a] px-3 py-2.5 text-sm text-white"
                >
                  <option value="aadhaar">Aadhaar (Last 4 Hash)</option>
                  <option value="pan">PAN Card</option>
                  <option value="passport">Passport</option>
                  <option value="driving_license">Driving License</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-300">ID Last 4 Characters</label>
                <input
                  type="text"
                  required
                  maxLength={4}
                  minLength={4}
                  value={documentLast4}
                  onChange={(e) => setDocumentLast4(e.target.value)}
                  placeholder="4821"
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">DOB on Document</label>
                <input
                  type="date"
                  required
                  value={submittedDob}
                  onChange={(e) => setSubmittedDob(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={livenessPassed}
                onChange={(e) => setLivenessPassed(e.target.checked)}
                className="accent-pink-500"
              />
              <span>Selfie liveness check captured (sandbox verification)</span>
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="accent-pink-500"
              />
              <span>I consent to one-time age verification under the DPDP Act</span>
            </label>

            {message && (
              <p className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                {message}
              </p>
            )}
            {error && (
              <p className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {error}
              </p>
            )}

            <button
              disabled={submitting}
              className="w-full rounded-full bg-gradient-to-r from-purple-600 to-pink-500 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/25 transition hover:scale-[1.02]"
            >
              {submitting ? "Verifying..." : "Verify My 18+ Status"}
            </button>
          </form>
        </div>
      </div>
    </PageTransition>
  );
}
