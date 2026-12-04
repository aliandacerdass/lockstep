"use client";

import { usePoolSnapshot } from "@/hooks/useChainData";
import { useInView, useTicker } from "@/hooks/useMotion";
import { formatPct } from "@/lib/format";

const num = (v: bigint) => Number(v) / 1e6;

/**
 * The two tranches as a stack, readable without a wallet: senior sits on top and is paid first,
 * junior sits underneath and takes losses first. Heights follow the live split of pool value.
 */
export function TrancheOverview() {
  const snap = usePoolSnapshot();
  const s = snap.data;
  const [ref, seen] = useInView<HTMLDivElement>();
  const pool = s ? num(s.poolValue) : 0;
  const juniorShare = s && pool > 0 ? num(s.juniorValue) / pool : 0.25;
  const senior = useTicker(s ? num(s.seniorValue) : null);
  const junior = useTicker(s ? num(s.juniorValue) : null);
  const apr = s ? Number(s.seniorAprBps) / 100 : null;

  return (
    <section ref={ref} aria-label="The two tranches" className="grid gap-8 rounded-2xl border border-line bg-surface p-6 sm:p-8 lg:grid-cols-[220px_minmax(0,1fr)]">
      {/* The stack */}
      <div className="flex gap-4">
        <div className="relative flex h-80 w-28 flex-col overflow-hidden rounded-xl border border-line-strong" role="img" aria-label={`Senior ${formatPct(1 - juniorShare)} on top, junior ${formatPct(juniorShare)} underneath`}>
          <div className="bg-senior transition-[flex-grow] duration-1000 ease-out" style={{ flexGrow: seen ? 1 - juniorShare : 0.5 }} />
          <div className="relative bg-junior transition-[flex-grow] duration-1000 ease-out" style={{ flexGrow: seen ? juniorShare : 0.5 }}>
            <span className="absolute inset-x-0 top-0 border-t-2 border-dashed border-white/80" />
          </div>
        </div>
        <div className="flex flex-col justify-between py-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <svg viewBox="0 0 12 12" className="size-3" aria-hidden><path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            Paid first
          </span>
          <span className="flex items-center gap-1.5">
            <svg viewBox="0 0 12 12" className="size-3" aria-hidden><path d="M6 2v8M2.5 6.5 6 10l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            Loses first
          </span>
        </div>
      </div>

      {/* The two products */}
      <div className="grid gap-6 sm:grid-cols-2">
        <Product
          name="Senior"
          color="bg-senior"
          value={senior}
          share={s ? 1 - juniorShare : null}
          lines={[
            ["Return", apr === null ? "…" : `${apr}% a year, accrued on chain`],
            ["Risk", "Loses money only after the junior tranche is used up"],
            ["Who can hold it", "KYC tier 1"],
          ]}
        />
        <Product
          name="Junior (first loss)"
          color="bg-junior"
          value={junior}
          share={s ? juniorShare : null}
          lines={[
            ["Return", "Everything left after senior is paid"],
            ["Risk", "Absorbs defaults first; must stay at least 20% of the pool"],
            ["Who can hold it", "KYC tier 2; the lender keeps at least 10% of the pool here"],
          ]}
        />
      </div>
    </section>
  );
}

function Product({ name, color, value, share, lines }: { name: string; color: string; value: number | null; share: number | null; lines: [string, string][] }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <span className={`size-2.5 rounded-sm ${color}`} aria-hidden />
        {name}
      </p>
      <p className="mt-2 font-serif text-4xl text-ink">
        {value === null ? <span className="skeleton inline-block w-28">…</span> : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        <span className="ml-1 font-sans text-sm text-muted">USDC</span>
      </p>
      <p className="text-xs text-muted">{share === null ? "" : `${formatPct(share)} of pool value`}</p>
      <dl className="mt-5 space-y-3 text-sm">
        {lines.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted">{k}</dt>
            <dd className="mt-0.5 text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
