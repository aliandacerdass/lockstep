"use client";

import { useEffect, useState } from "react";

const GLYPHS = "0123456789abcdef";

/** Reveals a hash or address left to right out of random hex, once per new value. */
export function Decode({ text, ms = 700 }: { text: string; ms?: number }) {
  const [out, setOut] = useState(text);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const n = Math.floor(k * text.length);
      setOut(text.slice(0, n) + [...text.slice(n)].map((c) => (/[0-9a-f]/i.test(c) ? GLYPHS[(Math.random() * 16) | 0] : c)).join(""));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text, ms]);
  return (
    <span aria-label={text}>
      <span aria-hidden>{out}</span>
    </span>
  );
}
