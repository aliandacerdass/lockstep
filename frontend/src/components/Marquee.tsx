/** A slow, endless strip of words. Duplicated once so the loop is seamless; paused on hover. */
export function Marquee({ items, className = "" }: { items: string[]; className?: string }) {
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-16 pr-16" aria-hidden={hidden || undefined}>
      {items.map((t) => (
        <li
          key={t}
          className="origin-center cursor-default whitespace-nowrap text-ink-2/55 transition-[transform,color] duration-300 ease-[cubic-bezier(.16,1,.3,1)] hover:scale-[1.12] hover:text-ink"
        >
          {t}
        </li>
      ))}
    </ul>
  );
  return (
    <div className={`marquee group flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)] ${className}`}>
      <div className="marquee-track flex group-hover:[animation-play-state:paused]">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
