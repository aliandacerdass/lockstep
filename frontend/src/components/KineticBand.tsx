"use client";

import { useEffect, useRef } from "react";

/**
 * A line of giant type that slides sideways as the page scrolls (scroll-linked, not on a timer), so
 * the motion follows the reader. Alternating words are filled and outlined.
 */
export function KineticBand({ words, reverse = false }: { words: string[]; reverse?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = track.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const p = (window.innerHeight - r.top) / (window.innerHeight + r.height); // 0..1 while visible
      const x = (reverse ? -1 : 1) * (p - 0.5) * 40; // percent of own width
      el.style.transform = `translate3d(${-25 + x}%, 0, 0)`;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [reverse]);
  const line = [...words, ...words, ...words];
  return (
    <div aria-hidden className="overflow-hidden border-y border-line py-6 sm:py-8">
      <div ref={track} className="flex w-max gap-10 whitespace-nowrap will-change-transform" style={{ transform: "translate3d(-25%,0,0)" }}>
        {line.map((w, i) => (
          <span key={`${w}-${i}`} className="flex items-center gap-10">
          <span
            className="text-[64px] font-black uppercase leading-none tracking-[-0.04em] sm:text-[120px]"
            style={i % 2 ? { color: "transparent", WebkitTextStroke: "2px var(--color-line-strong)" } : { color: i % 3 === 0 ? "var(--color-brand)" : "var(--color-ink)" }}
          >
            {w}
          </span>
          <span className="size-4 rounded-full bg-brand sm:size-6" />
          </span>
        ))}
      </div>
    </div>
  );
}
