/** A round rubber stamp with text on its rim, for "verified on chain" evidence. */
export function Stamp({ text, center, tone = "pine", className = "" }: { text: string; center: string; tone?: "pine" | "red" | "pulse"; className?: string }) {
  const color = tone === "pine" ? "var(--color-accent)" : tone === "pulse" ? "var(--color-pulse)" : "var(--color-lv3)";
  const id = `rim-${text.replace(/[^a-z0-9]/gi, "").slice(0, 12)}`;
  return (
    <svg viewBox="0 0 120 120" className={className} aria-label={`${center}: ${text}`} role="img">
      <defs>
        <path id={id} d="M60 60 m-44 0 a44 44 0 1 1 88 0 a44 44 0 1 1 -88 0" />
      </defs>
      <g fill="none" stroke={color} opacity="0.92">
        <circle cx="60" cy="60" r="56" strokeWidth="3" />
        <circle cx="60" cy="60" r="33" strokeWidth="1.5" />
      </g>
      <text fill={color} fontSize="11.5" fontWeight="700" letterSpacing="2.2" fontFamily="var(--font-sans)">
        <textPath href={`#${id}`}>{text}</textPath>
      </text>
      <text x="60" y="66" textAnchor="middle" fill={color} fontSize="17" fontWeight="800" fontFamily="var(--font-sans)">
        {center}
      </text>
    </svg>
  );
}
