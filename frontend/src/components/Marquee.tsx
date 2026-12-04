/** A slow, endless strip of words. Duplicated once so the loop is seamless; paused on hover. */
export function Marquee({ items, className = "" }: { items: string[]; className?: string }) {
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-12 pr-12" aria-hidden={hidden || undefined}>
      {items.map((t) => (
        <li key={t} className="flex items-center gap-12 whitespace-nowrap">
          {t}
          <span className="size-1.5 rounded-full bg-brand" aria-hidden />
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
