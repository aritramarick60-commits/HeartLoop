"use client";

import { motion, useReducedMotion } from "framer-motion";

interface LogoProps {
  size?: number;
  animateDraw?: boolean;
  className?: string;
}

export function InfinityHeartLogo({
  size = 44,
  animateDraw = true,
  className = "",
}: LogoProps) {
  const reduceMotion = useReducedMotion();
  const shouldAnimate = animateDraw && !reduceMotion;

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 120 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      animate={
        shouldAnimate
          ? { scale: [1, 1.04, 1], filter: ["drop-shadow(0 0 8px rgba(236,72,153,0.45))", "drop-shadow(0 0 16px rgba(168,85,247,0.75))", "drop-shadow(0 0 8px rgba(236,72,153,0.45))"] }
          : undefined
      }
      transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
      aria-label="HeartLoop Infinity Heart Logo"
    >
      <defs>
        <linearGradient id="heartloopGrad" x1="8" y1="14" x2="112" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A855F7" />
          <stop offset="50%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#F472B6" />
        </linearGradient>
      </defs>
      {/* Infinity-Heart continuous loop */}
      <motion.path
        d="M60 46 C44 26, 16 14, 14 38 C12 58, 36 66, 60 46 C84 26, 108 14, 106 38 C104 58, 80 66, 60 46 Z"
        stroke="url(#heartloopGrad)"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={shouldAnimate ? { pathLength: 0, opacity: 0.3 } : false}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 1.4, ease: "easeInOut" }}
      />
      {/* Top heart peak accent */}
      <motion.path
        d="M42 25 C49 14, 57 18, 60 27 C63 18, 71 14, 78 25"
        stroke="url(#heartloopGrad)"
        strokeWidth="5"
        strokeLinecap="round"
        initial={shouldAnimate ? { pathLength: 0, opacity: 0 } : false}
        animate={{ pathLength: 1, opacity: 0.95 }}
        transition={{ duration: 1.1, delay: 0.35, ease: "easeOut" }}
      />
    </motion.svg>
  );
}
