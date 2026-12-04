"use client";

import { useInView } from "@/hooks/useMotion";

/** Fades and lifts its content in the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>("0px 0px -12% 0px");
  return (
    <div
      ref={ref}
      className={`transition-[opacity,transform,filter] duration-[900ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none ${className}`}
      style={{
        opacity: seen ? 1 : 0,
        transform: seen ? "none" : "translateY(28px)",
        filter: seen ? "none" : "blur(6px)",
        transitionDelay: `${delay}ms`,
      }}
    >
      {children}
    </div>
  );
}

/** A heading whose words rise from below their baseline when it scrolls into view. */
export function RiseHeading({ text, className = "" }: { text: string; className?: string }) {
  const [ref, seen] = useInView<HTMLHeadingElement>("0px 0px -10% 0px");
  return (
    <h2 ref={ref} className={className} aria-label={text}>
      {text.split(" ").map((w, i) => (
        <span key={`${w}-${i}`} aria-hidden className="inline-block overflow-hidden pb-[0.1em] align-top">
          <span
            className="inline-block transition-transform duration-[900ms] ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none"
            style={{ transform: seen ? "none" : "translateY(110%)", transitionDelay: `${i * 45}ms` }}
          >
            {w}
          </span>
          {" "}
        </span>
      ))}
    </h2>
  );
}
