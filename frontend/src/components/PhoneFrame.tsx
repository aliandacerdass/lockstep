/**
 * A realistic phone: brushed titanium edge, thin black bezel, dynamic island, side buttons and a
 * faint glass reflection over the screen.
 */
export function Phone({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="relative w-[300px] rounded-[52px] p-[3px] shadow-[0_50px_100px_-30px_rgb(0_0_0/0.95),0_0_0_1px_rgb(255_255_255/0.06)]"
      style={{ background: "linear-gradient(145deg, #5a5a5e 0%, #232326 28%, #3c3c40 55%, #1b1b1d 80%, #4a4a4e 100%)" }}
    >
      <span aria-hidden className="absolute -left-[3px] top-24 h-8 w-[3px] rounded-l bg-[#3a3a3e]" />
      <span aria-hidden className="absolute -left-[3px] top-36 h-14 w-[3px] rounded-l bg-[#3a3a3e]" />
      <span aria-hidden className="absolute -left-[3px] top-[13.5rem] h-14 w-[3px] rounded-l bg-[#3a3a3e]" />
      <span aria-hidden className="absolute -right-[3px] top-40 h-20 w-[3px] rounded-r bg-[#3a3a3e]" />
      <div className="rounded-[49px] bg-black p-[9px]">
        <div className="relative h-[600px] overflow-hidden rounded-[40px] bg-[#0b0b0b] ring-1 ring-white/[0.04]">
          <span aria-hidden className="absolute left-1/2 top-3 z-20 h-6 w-16 -translate-x-1/2 rounded-full bg-black shadow-[inset_0_0_0_1px_rgb(255_255_255/0.04)]">
            <span className="absolute right-2 top-1/2 size-2 -translate-y-1/2 rounded-full bg-[#141c2b] ring-1 ring-white/10" />
          </span>
          {children}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 z-30"
            style={{ background: "linear-gradient(115deg, rgb(255 255 255 / 0.07) 0%, rgb(255 255 255 / 0.02) 22%, transparent 38%)" }}
          />
        </div>
      </div>
    </div>
  );
}
