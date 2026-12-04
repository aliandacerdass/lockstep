"use client";

import { useEffect, useState } from "react";

/**
 * Cycles through phrases in place: the current one slides up and out, the next slides up and in.
 * Screen readers get the first phrase only; reduced motion keeps it static.
 */
export function Cycler({ phrases, interval = 3200, className = "" }: { phrases: string[]; interval?: number; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % phrases.length), interval);
    return () => window.clearInterval(id);
  }, [phrases.length, interval]);
  return (
    <span className={`relative inline-grid overflow-hidden align-top ${className}`} aria-label={phrases[0]}>
      {phrases.map((p, k) => {
        const offset = (k - i + phrases.length) % phrases.length;
        const state = offset === 0 ? "translate-y-0 opacity-100" : offset === phrases.length - 1 ? "-translate-y-full opacity-0" : "translate-y-full opacity-0";
        return (
          <span
            key={p}
            aria-hidden
            className={`col-start-1 row-start-1 lg:whitespace-nowrap transition-[transform,opacity] duration-700 ease-[cubic-bezier(.16,1,.3,1)] ${state}`}
          >
            {p}
          </span>
        );
      })}
    </span>
  );
}
