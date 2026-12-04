"use client";

import { useEffect, useState } from "react";
import { useEventIndex } from "@/hooks/useChainData";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { formatUsdc } from "@/lib/format";

type Id = bigint | number | string;

const COPY: Copy<{ beat: (id: string, seq: Id) => string; repay: (loan: Id, amount: string) => string; originate: (loan: Id, amount: string) => string; reading: string }> = {
  en: {
    beat: (id, seq) => `heartbeat  ${id}…  seq ${seq}  P-256 ✓`,
    repay: (loan, amount) => `repay      loan #${loan}  ${amount} USDC  → unlocked`,
    originate: (loan, amount) => `originate  loan #${loan}  ${amount} USDC  → distributor`,
    reading: "reading Avalanche Fuji…",
  },
  tr: {
    beat: (id, seq) => `sinyal     ${id}…  sıra ${seq}  P-256 ✓`,
    repay: (loan, amount) => `ödeme      kredi #${loan}  ${amount} USDC  → kilit açıldı`,
    originate: (loan, amount) => `açılış     kredi #${loan}  ${amount} USDC  → dağıtıcı`,
    reading: "Avalanche Fuji okunuyor…",
  },
};

/** Recent on-chain events typed out one after another, like a terminal following the chain. */
export function LiveFeed() {
  const ev = useEventIndex();
  const t = useCopy(COPY);
  const d = ev.data;
  const lines: string[] = d
    ? [
        ...d.heartbeats.slice(-4).map((h) => t.beat(h.deviceId.slice(0, 8), h.seq)),
        ...d.payments.slice(-2).map((p) => t.repay(p.loanId, formatUsdc(p.interest + p.principal))),
        ...d.originations.slice(-2).map((o) => t.originate(o.loanId, formatUsdc(o.principal))),
      ]
    : [t.reading];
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
  // Every line is also laid out, invisibly, in the same grid cell: the feed keeps the height of its
  // longest line, so the card does not jump while a line is typed.
  return (
    <p className="grid font-mono text-[12.5px] text-ink-2" aria-live="off">
      {lines.map((l, i) => (
        <FeedLine key={i} text={l} className="invisible" />
      ))}
      <FeedLine text={shown} />
    </p>
  );
}

/** One line that wraps inside the card instead of running past its edge (long Turkish copy, phones). */
function FeedLine({ text, className = "" }: { text: string; className?: string }) {
  // Single spaces join the words of one column; the wider gaps between columns stay as places to wrap.
  const joined = text.replace(/(\S) (?=\S)/g, "$1 ");
  return (
    <span className={`col-start-1 row-start-1 flex min-h-[1.5em] items-start gap-2 ${className}`}>
      <span className="text-brand-ink">›</span>
      <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {joined}
        <span className="caret ml-2 inline-block h-[1.1em] w-[7px] bg-brand-ink align-middle" aria-hidden />
      </span>
    </span>
  );
}
