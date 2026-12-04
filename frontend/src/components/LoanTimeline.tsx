"use client";

import { TxLink } from "@/components/ui";
import type { ChainKey } from "@/config/chain";
import { useEventIndex } from "@/hooks/useChainData";
import { formatUsdc, formatUtc } from "@/lib/format";

interface Item {
  key: string;
  time: number;
  block: bigint;
  chain: ChainKey;
  tx: string;
  title: string;
  detail: string;
  tone: "pine" | "ink" | "red";
}

/** Everything the chains recorded about one loan, newest first, each linked to its transaction. */
export function LoanTimeline({ loanId }: { loanId: bigint }) {
  const ev = useEventIndex();
  const d = ev.data;
  if (ev.isLoading) return <p className="text-sm text-muted">Indexing this loan&apos;s events…</p>;
  if (!d) return <p className="text-sm text-muted">The event index is unavailable right now; the numbers above are still live.</p>;

  const items: Item[] = [
    ...d.originations
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `o${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "money" as const, tx: e.transactionHash, title: "Loan originated", detail: `${formatUsdc(e.principal)} USDC paid to the distributor`, tone: "ink" as const })),
    ...d.heartbeats
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `h${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "device" as const, tx: e.transactionHash, title: "Heartbeat verified", detail: `sequence ${e.seq}, P-256 signature checked on chain`, tone: "pine" as const })),
    ...d.payments
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `p${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "money" as const, tx: e.transactionHash, title: "Payment", detail: `${formatUsdc(e.interest + e.principal)} USDC; paid until ${formatUtc(e.paidUntil)}`, tone: "pine" as const })),
    ...d.unlocks
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `u${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "device" as const, tx: e.transactionHash, title: "Device chain updated", detail: "Unlocked event: lock level follows the new paid-until", tone: "pine" as const })),
    ...d.lateUnlocks
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `l${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "device" as const, tx: e.transactionHash, title: "Late unlock recorded", detail: `${e.delay.toString()} s after payment`, tone: "red" as const })),
  ].sort((a, b) => b.time - a.time || Number(b.block - a.block));

  if (items.length === 0) return <p className="text-sm text-muted">No events for this loan yet.</p>;
  const dot = { pine: "bg-accent", ink: "bg-ink", red: "bg-lv3" };

  return (
    <ol className="relative ml-1.5 border-l border-line">
      {items.map((it) => (
        <li key={it.key} className="relative pb-5 pl-6 last:pb-0">
          <span className={`absolute -left-[5px] top-1.5 size-2.5 rounded-full ring-4 ring-surface ${dot[it.tone]}`} aria-hidden />
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
            <span className="font-medium text-ink">{it.title}</span>
            <span className="text-xs text-muted">{it.time ? formatUtc(it.time) : `block ${it.block}`}</span>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-2">
            {it.detail}
            <TxLink hash={it.tx} chain={it.chain} />
          </p>
        </li>
      ))}
    </ol>
  );
}
