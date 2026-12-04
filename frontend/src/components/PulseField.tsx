"use client";

import { useEffect, useRef } from "react";

/**
 * Background field of heartbeat traces: thin lines across the hero, each carrying ECG-like beats that
 * travel to the right, slightly out of phase, brighter near the pointer. It is the product's own signal
 * (a phone proving it is alive) used as texture. Pauses off-screen; static under reduced motion.
 */
export function PulseField({ className = "", lines = 26, color = "227, 16, 15" }: { className?: string; lines?: number; color?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let frame = 0;
    let visible = true;
    const pointer = { x: -1e4, y: -1e4 };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    // One heartbeat shape: small P wave, sharp QRS spike, T wave. x in [0, 1].
    const beat = (x: number) => {
      const g = (m: number, s: number, a: number) => a * Math.exp(-((x - m) ** 2) / (2 * s * s));
      return g(0.18, 0.025, 0.12) - g(0.36, 0.008, 0.25) + g(0.4, 0.009, 1) - g(0.44, 0.01, 0.35) + g(0.62, 0.04, 0.22);
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const period = 520; // px between beats
      for (let i = 0; i < lines; i++) {
        const k = i / (lines - 1);
        const base = h * (0.12 + 0.82 * k);
        const speed = 0.045 + 0.02 * Math.sin(i * 1.7);
        const offset = (t * speed + i * 137) % period;
        const amp = 26 + 30 * Math.sin(i * 0.9 + 1.3) ** 2;
        const focus = 1 - Math.min(1, Math.abs(k - 0.55) * 1.8);
        ctx.beginPath();
        for (let x = 0; x <= w; x += 3) {
          const phase = ((x - offset + period * 10) % period) / period;
          const near = Math.max(0, 1 - Math.hypot(x - pointer.x, base - pointer.y) / 260);
          const y = base - beat(phase) * amp * (0.55 + 0.45 * focus + near * 0.8);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        const alpha = 0.05 + 0.22 * focus;
        ctx.strokeStyle = i % 5 === 2 ? `rgba(${color}, ${alpha + 0.12})` : `rgba(255, 255, 255, ${alpha * 0.55})`;
        ctx.lineWidth = i % 5 === 2 ? 1.4 : 1;
        ctx.stroke();
      }
    };

    const loop = (t: number) => {
      frame = 0;
      draw(t);
      if (visible && !reduced) frame = requestAnimationFrame(loop);
    };

    resize();
    draw(0);
    if (!reduced) frame = requestAnimationFrame(loop);

    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      if (visible && !reduced && !frame) frame = requestAnimationFrame(loop);
    });
    io.observe(canvas);
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointer.x = e.clientX - r.left;
      pointer.y = e.clientY - r.top;
    };
    const onLeave = () => {
      pointer.x = -1e4;
      pointer.y = -1e4;
    };
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [lines, color]);

  return <canvas ref={ref} aria-hidden className={`pointer-events-none block h-full w-full ${className}`} />;
}
