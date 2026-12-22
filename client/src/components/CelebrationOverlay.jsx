import React, { useEffect, useRef } from 'react';
import { getTeamCelebrationColors } from '../lib/cricketStats.js';

// Subtle, short, hardware-accelerated confetti burst in the winning team's colors.
// Automatically skips animation when prefers-reduced-motion is enabled.
export default function CelebrationOverlay({ active = false, triggerKey = null, teamCode = null }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active || !triggerKey) return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = getTeamCelebrationColors(teamCode);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const width = () => window.innerWidth;
    const height = () => window.innerHeight;
    const count = 90;
    const particles = Array.from({ length: count }, (_, i) => {
      const fromLeft = i % 2 === 0;
      return {
        x: fromLeft ? width() * 0.12 + Math.random() * width() * 0.25 : width() * 0.63 + Math.random() * width() * 0.25,
        y: -15 - Math.random() * 140,
        vx: (fromLeft ? 1 : -1) * (1.2 + Math.random() * 2.8) + (Math.random() - 0.5) * 1.4,
        vy: 2.2 + Math.random() * 3.8,
        size: 5 + Math.random() * 5,
        aspect: 0.45 + Math.random() * 0.45,
        color: palette[i % palette.length],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.2,
        drag: 0.992
      };
    });

    const start = performance.now();
    const duration = 3600;
    let rafId = null;

    const tick = (now) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, width(), height());

      if (elapsed >= duration) {
        ctx.clearRect(0, 0, width(), height());
        return;
      }

      const fade = elapsed > duration - 900 ? Math.max(0, (duration - elapsed) / 900) : 1;
      ctx.globalAlpha = fade;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= p.drag;
        p.vy = Math.min(6.4, p.vy + 0.06);
        p.rot += p.vRot;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, (-p.size * p.aspect) / 2, p.size, p.size * p.aspect);
        ctx.restore();
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width(), height());
    };
  }, [active, triggerKey, teamCode]);

  if (!active || !triggerKey) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] w-screen h-screen"
    />
  );
}
