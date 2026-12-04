"use client";

import { useEffect, useState } from "react";
import { useInView, useReducedMotion } from "@/hooks/useMotion";

export interface TermLine {
  text: string;
  tone?: "cmd" | "ok" | "bad" | "dim" | "plain";
}

const TONE = {
  cmd: "text-white",
  ok: "text-accent-ink",
  bad: "text-brand-ink",
  dim: "text-white/40",
  plain: "text-white/80",
} as const;

/**
 * A terminal window whose lines type out one after another once it scrolls into view. With `loop`,
 * it starts over after a pause, so a live feed keeps moving.
 */
export function Terminal({ title, lines, loop = false, className = "" }: { title: string; lines: TermLine[]; loop?: boolean; className?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const reduced = useReducedMotion();
  const [pos, setPos] = useState({ line: 0, ch: 0 });
  const key = lines.map((l) => l.text).join("|");

  useEffect(() => {
    if (!seen || reduced) return;
    const cur = lines[pos.line];
    let delay = 14;
    let next = pos;
    if (!cur) {
      if (!loop) return;
      delay = 2600;
      next = { line: 0, ch: 0 };
    } else if (pos.ch < cur.text.length) {
      next = { line: pos.line, ch: pos.ch + (cur.tone === "cmd" ? 1 : 3) };
      delay = cur.tone === "cmd" ? 34 : 12;
    } else {
      next = { line: pos.line + 1, ch: 0 };
      delay = cur.tone === "cmd" ? 380 : 160;
    }
    const id = window.setTimeout(() => setPos(next), delay);
    return () => window.clearTimeout(id);
  }, [seen, reduced, pos, lines, loop, key]);

  return (
    <div ref={ref} className={`overflow-hidden rounded-2xl border border-white/10 bg-[#0a0a0a] shadow-[0_30px_60px_-30px_rgb(0_0_0/0.9)] ${className}`}>
      <div className="flex items-center gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-3">
        <span className="size-3 rounded-full bg-[#ff5f57]" />
        <span className="size-3 rounded-full bg-[#febc2e]" />
        <span className="size-3 rounded-full bg-[#28c840]" />
        <span className="ml-3 font-mono text-[11.5px] text-white/50">{title}</span>
      </div>
      <div className="min-h-[15rem] space-y-1.5 p-5 font-mono text-[13px] leading-relaxed" aria-label={lines.map((l) => l.text).join(". ")}>
        {lines.map((l, i) => {
          const shown = reduced ? l.text : i < pos.line ? l.text : i === pos.line ? l.text.slice(0, pos.ch) : "";
          if (!reduced && i > pos.line) return null;
          return (
            <p key={`${i}-${l.text}`} aria-hidden className={TONE[l.tone ?? "plain"]}>
              {l.tone === "cmd" && <span className="mr-2 text-brand-ink">$</span>}
              {shown}
              {!reduced && i === pos.line && <span className="caret ml-0.5 inline-block h-[1em] w-[0.55em] translate-y-[0.15em] bg-white/80" />}
            </p>
          );
        })}
      </div>
    </div>
  );
}
