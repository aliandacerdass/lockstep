"use client";

import { TxLink } from "@/components/ui";
import type { ChainKey } from "@/config/chain";
import { useEventIndex } from "@/hooks/useChainData";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { formatUsdc, formatUtc } from "@/lib/format";

const COPY: Copy<{
  indexing: string;
  unavailable: string;
  empty: string;
  block: (b: bigint) => string;
  originated: string;
  originatedDetail: (usdc: string) => string;
  heartbeat: string;
  heartbeatDetail: (seq: bigint) => string;
  payment: string;
  paymentDetail: (usdc: string, until: string) => string;
  unlocked: string;
  unlockedDetail: string;
  lateUnlock: string;
  lateUnlockDetail: (delay: string) => string;
  late: string;
  lateDetail: string;
}> = {
  en: {
    indexing: "Indexing this loan's events…",
    unavailable: "The event index is unavailable right now; the numbers above are still live.",
    empty: "No events for this loan yet.",
    block: (b) => `block ${b}`,
    originated: "Loan originated",
    originatedDetail: (usdc) => `${usdc} USDC paid to the distributor`,
    heartbeat: "Heartbeat verified",
    heartbeatDetail: (seq) => `sequence ${seq}, P-256 signature checked on chain`,
    payment: "Payment",
    paymentDetail: (usdc, until) => `${usdc} USDC; paid until ${until}`,
    unlocked: "Device chain updated",
    unlockedDetail: "Unlocked event: lock level follows the new paid-until",
    lateUnlock: "Late unlock recorded",
    lateUnlockDetail: (delay) => `${delay} s after payment`,
    late: "Paid-until passed: late again",
    lateDetail: "Derived from the pool's paidUntil; no transaction marks this moment",
  },
  tr: {
    indexing: "Bu kredinin olayları indeksleniyor…",
    unavailable: "Olay indeksi şu anda kullanılamıyor; yukarıdaki rakamlar yine canlı.",
    empty: "Bu kredi için henüz olay yok.",
    block: (b) => `blok ${b}`,
    originated: "Kredi açıldı",
    originatedDetail: (usdc) => `Distribütöre ${usdc} USDC ödendi`,
    heartbeat: "Sinyal doğrulandı",
    heartbeatDetail: (seq) => `sıra ${seq}, P-256 imzası zincirde doğrulandı`,
    payment: "Ödeme",
    paymentDetail: (usdc, until) => `${usdc} USDC; ödeme ${until} tarihine kadar yapıldı`,
    unlocked: "Cihaz zinciri güncellendi",
    unlockedDetail: "Unlocked olayı: kilit seviyesi yeni ödeme bitiş tarihini izliyor",
    lateUnlock: "Geç kilit açma kaydedildi",
    lateUnlockDetail: (delay) => `ödemeden ${delay} sn sonra`,
    late: "Ödeme süresi geçti: yeniden gecikmede",
    lateDetail: "Havuzun paidUntil değerinden türetildi; bu anı işaretleyen bir işlem yok",
  },
};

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
/**
 * @param paidUntil the loan's current paid-until; once it has passed (and the loan is open) a derived
 *        "late again" row is shown, since no transaction marks that moment.
 */
export function LoanTimeline({ loanId, paidUntil, now, open }: { loanId: bigint; paidUntil: number; now: number; open: boolean }) {
  const ev = useEventIndex();
  const t = useCopy(COPY);
  const d = ev.data;
  if (ev.isLoading) return <p className="text-sm text-muted">{t.indexing}</p>;
  if (!d) return <p className="text-sm text-muted">{t.unavailable}</p>;

  const items: Item[] = [
    ...d.originations
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `o${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "money" as const, tx: e.transactionHash, title: t.originated, detail: t.originatedDetail(formatUsdc(e.principal)), tone: "ink" as const })),
    ...d.heartbeats
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `h${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "device" as const, tx: e.transactionHash, title: t.heartbeat, detail: t.heartbeatDetail(e.seq), tone: "pine" as const })),
    ...d.payments
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `p${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "money" as const, tx: e.transactionHash, title: t.payment, detail: t.paymentDetail(formatUsdc(e.interest + e.principal), formatUtc(e.paidUntil)), tone: "pine" as const })),
    ...d.unlocks
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `u${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "device" as const, tx: e.transactionHash, title: t.unlocked, detail: t.unlockedDetail, tone: "pine" as const })),
    ...d.lateUnlocks
      .filter((e) => e.loanId === loanId)
      .map((e) => ({ key: `l${e.transactionHash}`, time: e.timestamp, block: e.blockNumber, chain: "device" as const, tx: e.transactionHash, title: t.lateUnlock, detail: t.lateUnlockDetail(e.delay.toString()), tone: "red" as const })),
  ];
  if (open && paidUntil < now) {
    items.push({ key: "late", time: paidUntil, block: 0n, chain: "money", tx: "", title: t.late, detail: t.lateDetail, tone: "red" });
  }
  items.sort((a, b) => b.time - a.time || Number(b.block - a.block));

  if (items.length === 0) return <p className="text-sm text-muted">{t.empty}</p>;
  const dot = { pine: "bg-accent", ink: "bg-ink", red: "bg-lv3" };

  return (
    <ol className="relative ml-1.5 border-l border-line">
      {items.map((it) => (
        <li key={it.key} className="relative pb-5 pl-6 last:pb-0">
          <span className={`absolute -left-[5px] top-1.5 size-2.5 rounded-full ring-4 ring-surface ${dot[it.tone]}`} aria-hidden />
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
            <span className="font-medium text-ink">{it.title}</span>
            <span className="text-xs text-muted">{it.time ? formatUtc(it.time) : t.block(it.block)}</span>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-2">
            {it.detail}
            {it.tx && <TxLink hash={it.tx} chain={it.chain} />}
          </p>
        </li>
      ))}
    </ol>
  );
}
