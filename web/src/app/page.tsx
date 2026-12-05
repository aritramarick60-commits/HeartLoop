"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { Heart, Lock, PhoneCall, ShieldCheck, Sparkles, Users } from "lucide-react";
import { HeroParticles } from "@/components/HeroParticles";
import { InfinityHeartLogo } from "@/components/InfinityHeartLogo";
import { ScrollReveal } from "@/components/MotionPrimitives";

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Verified 18+ Only",
    description:
      "Age verification beyond a typed birthday using government ID hashing and selfie liveness checks.",
  },
  {
    icon: Sparkles,
    title: "Interest-Led Discovery",
    description:
      "Swipe thoughtfully through curated profiles ranked by shared interests and mutual preferences.",
  },
  {
    icon: Heart,
    title: "Strictly Mutual Matches",
    description:
      "No cold spam. Chat and calls unlock only when both people choose to connect.",
  },
  {
    icon: PhoneCall,
    title: "Free 1:1 Calls, No Recording",
    description:
      "Consent-based 1:1 voice and video calls with zero recording and instant block/report protection.",
  },
  {
    icon: Users,
    title: "Group Connect (₹5 / 30m)",
    description:
      "Hang out with up to 6 matched friends in a timed call—verified via Razorpay with no auto-renewal.",
  },
  {
    icon: Lock,
    title: "DPDP Act Aligned",
    description:
      "Explicit consents, encryption at rest and in transit, data minimisation, and instant account erasure.",
  },
];

export default function HomePage() {
  const reduceMotion = useReducedMotion();

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden px-4 py-20 sm:px-6 sm:py-28">
        <HeroParticles />
        <div className="relative mx-auto flex max-w-5xl flex-col items-center text-center">
          <InfinityHeartLogo size={96} animateDraw />

          <motion.span
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.15 }}
            className="glass-pill mt-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-pink-200"
          >
            Love. Connect. Repeat. • Adults 18+ Only
          </motion.span>

          <motion.h1
            initial={reduceMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.25 }}
            className="mt-6 max-w-3xl text-4xl font-bold tracking-tight text-white sm:text-6xl"
          >
            Your Connection.{" "}
            <span className="bg-gradient-to-r from-purple-300 via-pink-400 to-rose-300 bg-clip-text text-transparent">
              Your Conversation.
            </span>{" "}
            Your Way.
          </motion.h1>

          <motion.p
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.35 }}
            className="mt-5 max-w-2xl text-base text-slate-200 sm:text-lg"
          >
            HeartLoop brings verified adults together with interest-first matching, private 1:1
            chats &amp; calls, and transparent DPDP-first safety.
          </motion.p>

          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.45 }}
            className="mt-9 flex flex-wrap items-center justify-center gap-4"
          >
            <Link
              href="/register"
              className="rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-8 py-3.5 text-sm font-semibold text-white shadow-xl shadow-pink-500/30 transition hover:scale-[1.03] hover:shadow-pink-500/50 active:scale-[0.98]"
            >
              Start Your Loop (18+)
            </Link>
            <Link
              href="/how-it-works"
              className="glass-pill rounded-full px-8 py-3.5 text-sm font-semibold text-white transition hover:bg-white/15"
            >
              How It Works
            </Link>
          </motion.div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <ScrollReveal className="mb-12 text-center">
          <h2 className="text-2xl font-bold text-white sm:text-3xl">
            Designed for Real Trust &amp; Warmth
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            Every feature puts consent, verification, and privacy first.
          </p>
        </ScrollReveal>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat, index) => {
            const Icon = feat.icon;
            return (
              <ScrollReveal key={feat.title} delay={index * 0.07}>
                <div className="glass-card h-full rounded-3xl p-6 transition hover:-translate-y-1 hover:border-pink-400/35">
                  <div className="mb-4 inline-flex rounded-2xl bg-gradient-to-br from-purple-600/30 to-pink-500/30 p-3 text-pink-300">
                    <Icon size={22} />
                  </div>
                  <h3 className="text-lg font-semibold text-white">{feat.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">{feat.description}</p>
                </div>
              </ScrollReveal>
            );
          })}
        </div>
      </section>
    </div>
  );
}
