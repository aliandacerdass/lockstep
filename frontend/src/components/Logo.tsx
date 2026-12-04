/**
 * The LOCKSTEP mark: a closed box (the locked phone) watching, standing on four bars of rising
 * height (the lock ladder). Drawn from the brand artwork; the eyes are cut out of the side faces.
 */
export function LogoMark({ className = "size-7", color = "var(--color-brand)" }: { className?: string; color?: string }) {
  return (
    <svg viewBox="600 340 730 1230" className={className} aria-hidden>
      <g fill={color} stroke={color} strokeWidth="22" strokeLinejoin="round">
        <path d="M965 364 L1254 534 L965 712 L676 534 Z" />
        <path fillRule="evenodd" d="M622 628 L932 808 L932 1030 L622 852 Z M815 812 a30 45 0 1 0 0.1 0 Z" />
        <path fillRule="evenodd" d="M1309 628 L999 808 L999 1030 L1309 852 Z M1116 812 a30 45 0 1 0 0.1 0 Z" />
      </g>
      <g stroke={color} strokeWidth="83" strokeLinecap="round">
        <path d="M713 1042 V1350" />
        <path d="M871 1132 V1508" />
        <path d="M1037 1132 V1402" />
        <path d="M1203 1035 V1290" />
      </g>
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className="h-7 w-auto" />
      <span className="text-[15px] font-extrabold tracking-[0.06em] text-ink">LOCKSTEP</span>
    </span>
  );
}
