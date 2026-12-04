"use client";

import { useEffect, useState } from "react";
import { useInView, useReducedMotion } from "@/hooks/useMotion";

/**
 * Text that types itself out, fast, the first time it scrolls into view, like output arriving in a
 * terminal. The full text is always in the DOM for screen readers and search; the typing is visual.
 */
export function TypeOn({ text, className = "", speed = 2.2 }: { text: string; className?: string; speed?: number }) {
  const [ref, seen] = useInView<HTMLParagraphElement>("0px 0px -8% 0px");
  const [n, setN] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!seen || reduced) return;
    let frame = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const chars = Math.min(text.length, Math.floor(((t - t0) / 1000) * text.length * speed + 1));
      setN(chars);
      if (chars < text.length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [seen, reduced, text, speed]);

  const done = reduced || n >= text.length;
  return (
    <p ref={ref} className={`relative ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {/* The untyped rest keeps its space so the layout never jumps. */}
        <span>{done ? text : text.slice(0, n)}</span>
        {!done && <span className="caret ml-0.5 inline-block h-[1em] w-[0.5em] translate-y-[0.12em] bg-brand-ink" />}
        {!done && <span className="invisible">{text.slice(n)}</span>}
      </span>
    </p>
  );
}
