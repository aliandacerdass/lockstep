"use client";

import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";

const COPY: Copy<{ label: (n: number) => string }> = {
  en: { label: (n) => `${n} heartbeat${n === 1 ? "" : "s"} in the last 24 hours` },
  tr: { label: (n) => `Son 24 saatte ${n} sinyal` },
};

/**
 * One device's accepted heartbeats over the last `windowSec`, drawn as an ECG trace: a flat line
 * with a beat at the time of each heartbeat. Missing beats show as flat stretches.
 */
export function HeartbeatStrip({ times, now, windowSec = 86_400, fresh }: { times: number[]; now: number; windowSec?: number; fresh: boolean }) {
  const t = useCopy(COPY);
  const W = 160;
  const H = 28;
  const mid = H / 2;
  const start = now - windowSec;
  const xs = times.filter((t) => t > start && t <= now).map((t) => ((t - start) / windowSec) * W).sort((a, b) => a - b);
  let d = `M0 ${mid}`;
  for (const x of xs) {
    const a = Math.max(0, x - 5);
    d += ` L${a.toFixed(1)} ${mid} L${(a + 2).toFixed(1)} ${mid - 10} L${(a + 5).toFixed(1)} ${mid + 9} L${(a + 7).toFixed(1)} ${mid}`;
  }
  d += ` L${W} ${mid}`;
  const last = xs[xs.length - 1];
  const color = fresh ? "var(--color-accent)" : "var(--color-lv3)";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-40" role="img" aria-label={t.label(xs.length)}>
      <line x1="0" x2={W} y1={mid} y2={mid} stroke="var(--color-line)" strokeWidth="1" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
      {last !== undefined && <circle cx={last + 2} cy={mid} r="2.5" fill={color} className={fresh ? "live-dot" : undefined} />}
    </svg>
  );
}
