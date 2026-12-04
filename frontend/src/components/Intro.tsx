"use client";

import { useEffect, useState } from "react";

const RED = "#e3100f";

/**
 * First-visit intro (about 1.8 s): the mark draws itself in outline while a counter runs to 100%, the
 * box fills red, the four bars rise, then the curtain lifts. Once per browser session; a click or any
 * key skips it; reduced motion skips it entirely.
 */
export function Intro() {
  const [phase, setPhase] = useState<"draw" | "fill" | "lift" | "done">("done");
  const [pct, setPct] = useState(0);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("lockstep-intro") === "1";
    } catch {}
    const remember = () => {
      try {
        sessionStorage.setItem("lockstep-intro", "1");
      } catch {}
    };
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timers: number[] = [];
    const start = performance.now();
    let frame = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 1100);
      setPct(Math.round(k * 100));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    timers.push(window.setTimeout(() => setPhase("draw"), 0));
    frame = requestAnimationFrame(tick);
    timers.push(window.setTimeout(() => setPhase("fill"), 1050));
    timers.push(window.setTimeout(() => setPhase("lift"), 1650));
    timers.push(window.setTimeout(() => {
      setPhase("done");
      remember();
    }, 2350));
    const skip = () => {
      setPhase("done");
      remember();
    };
    window.addEventListener("keydown", skip, { once: true });
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", skip);
    };
  }, []);

  if (phase === "done") return null;
  const filled = phase !== "draw";
  return (
    <div
      role="presentation"
      onClick={() => {
        setPhase("done");
        try {
          sessionStorage.setItem("lockstep-intro", "1");
        } catch {}
      }}
      className={`fixed inset-0 z-[100] grid place-items-center bg-[#080808] transition-transform duration-700 ease-[cubic-bezier(.76,0,.24,1)] ${phase === "lift" ? "-translate-y-full" : ""}`}
    >
      <svg viewBox="600 340 730 1230" className="h-44 w-auto sm:h-56" aria-hidden>
        <g fill={filled ? RED : "transparent"} stroke={RED} strokeWidth="14" strokeLinejoin="round" style={{ transition: "fill .45s ease" }}>
          {[
            "M965 364 L1254 534 L965 712 L676 534 Z",
            "M622 628 L932 808 L932 1030 L622 852 Z",
            "M1309 628 L999 808 L999 1030 L1309 852 Z",
          ].map((d, i) => (
            <path key={d} d={d} pathLength={1} className="intro-draw" style={{ animationDelay: `${i * 140}ms` }} />
          ))}
        </g>
        <g fill="#080808" style={{ opacity: filled ? 1 : 0, transition: "opacity .3s ease .15s" }}>
          <ellipse cx="815" cy="857" rx="30" ry="45" />
          <ellipse cx="1116" cy="857" rx="30" ry="45" />
        </g>
        <g stroke={RED} strokeWidth="83" strokeLinecap="round">
          {[
            [713, 1042, 1350],
            [871, 1132, 1508],
            [1037, 1132, 1402],
            [1203, 1035, 1290],
          ].map(([x, y1, y2], i) => (
            <path
              key={x}
              d={`M${x} ${y1} V${y2}`}
              style={{
                transform: filled ? "scaleY(1)" : "scaleY(0)",
                transformOrigin: `${x}px ${y1}px`,
                transformBox: "view-box",
                transition: `transform .5s cubic-bezier(.34,1.56,.64,1) ${i * 70}ms`,
              }}
            />
          ))}
        </g>
      </svg>
      <span className="absolute bottom-6 left-6 font-mono text-xs tabular-nums text-white/60">{String(pct).padStart(3, "0")}%</span>
      <span className="absolute bottom-6 right-6 font-mono text-xs uppercase tracking-[0.08em] text-white/40">Lockstep</span>
    </div>
  );
}
