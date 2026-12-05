"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

interface Particle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  speedX: number;
  alpha: number;
  isHeart: boolean;
  color: string;
}

export function HeroParticles() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const isLowEndOrMobile =
      window.innerWidth < 768 || (navigator.hardwareConcurrency || 4) <= 4;
    const count = isLowEndOrMobile ? 12 : 26;

    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const colors = ["rgba(236,72,153,0.55)", "rgba(168,85,247,0.5)", "rgba(244,114,182,0.45)"];
    const particles: Particle[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: 4 + Math.random() * 6,
      speedY: 0.25 + Math.random() * 0.45,
      speedX: (Math.random() - 0.5) * 0.3,
      alpha: 0.25 + Math.random() * 0.45,
      isHeart: idx % 2 === 0,
      color: colors[idx % colors.length],
    }));

    const drawHeart = (x: number, y: number, s: number, color: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.3);
      ctx.bezierCurveTo(0, 0, -s * 0.6, 0, -s * 0.6, s * 0.35);
      ctx.bezierCurveTo(-s * 0.6, s * 0.7, 0, s * 0.95, 0, s * 1.15);
      ctx.bezierCurveTo(0, s * 0.95, s * 0.6, s * 0.7, s * 0.6, s * 0.35);
      ctx.bezierCurveTo(s * 0.6, 0, 0, 0, 0, s * 0.3);
      ctx.fill();
      ctx.restore();
    };

    let rafId = 0;
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of particles) {
        p.y -= p.speedY;
        p.x += p.speedX;
        if (p.y < -20) {
          p.y = canvas.height + 15;
          p.x = Math.random() * canvas.width;
        }
        if (p.x < -15) p.x = canvas.width + 10;
        if (p.x > canvas.width + 15) p.x = -10;

        ctx.globalAlpha = p.alpha;
        if (p.isHeart) {
          drawHeart(p.x, p.y, p.size, p.color);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [reduceMotion]);

  if (reduceMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
