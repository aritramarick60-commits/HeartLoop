"use client";

import { motion, useReducedMotion } from "framer-motion";

export function AnimatedBackground() {
  const reduceMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden hl-gradient-bg"
    >
      {/* Soft blurred glowing orbs drifting slowly using transform + opacity only */}
      <motion.div
        className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-purple-600/30 blur-3xl"
        animate={
          reduceMotion
            ? undefined
            : { x: [0, 48, -20, 0], y: [0, 35, 10, 0], opacity: [0.35, 0.55, 0.35] }
        }
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute top-1/3 -right-28 h-[28rem] w-[28rem] rounded-full bg-pink-500/25 blur-3xl"
        animate={
          reduceMotion
            ? undefined
            : { x: [0, -55, 20, 0], y: [0, -40, 25, 0], opacity: [0.28, 0.5, 0.28] }
        }
        transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-indigo-500/25 blur-3xl"
        animate={
          reduceMotion
            ? undefined
            : { x: [0, 35, -35, 0], y: [0, -30, 15, 0], opacity: [0.25, 0.45, 0.25] }
        }
        transition={{ duration: 20, repeat: Infinity, ease: "easeInOut" }}
      />
    </div>
  );
}
