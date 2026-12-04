"use client";

import { useEffect, useState } from "react";
import { useEventIndex } from "@/hooks/useChainData";
import { formatUsdc } from "@/lib/format";

/** Recent on-chain events typed out one after another, like a terminal following the chain. */
export function LiveFeed() {
  const ev = useEventIndex();
  const d = ev.data;
  const lines: string[] = d
    ? [
        ...d.heartbeats.slice(-4).map((h) => `heartbeat  ${h.deviceId.slice(0, 8)}…  seq ${h.seq}  P-256 ✓`),
        ...d.payments.slice(-2).map((p) => `repay      loan #${p.loanId}  ${formatUsdc(p.interest + p.principal)} USDC  → unlocked`),
        ...d.originations.slice(-2).map((o) => `originate  loan #${o.loanId}  ${formatUsdc(o.principal)} USDC  → distributor`),
      ]
    : ["reading Avalanche Fuji…"];
  return <Typer lines={lines} />;
}

function Typer({ lines }: { lines: string[] }) {
  const [state, setState] = useState({ line: 0, chars: 0 });
  const text = lines[state.line % lines.length] ?? "";

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const done = state.chars >= text.length;
    const id = window.setTimeout(
      () => setState((s) => (done ? { line: (s.line + 1) % Math.max(lines.length, 1), chars: 0 } : { ...s, chars: s.chars + 1 })),
      done ? 1800 : 22,
    );
    return () => window.clearTimeout(id);
  }, [state, text.length, lines.length]);

  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shown = reduced ? text : text.slice(0, state.chars);
  return (
    <p className="flex min-h-[1.5em] items-center gap-2 font-mono text-[12.5px] text-ink-2" aria-live="off">
      <span className="text-brand-ink">›</span>
      <span className="whitespace-pre">{shown}</span>
      <span className="caret inline-block h-[1.1em] w-[7px] bg-brand-ink" aria-hidden />
    </p>
  );
}
