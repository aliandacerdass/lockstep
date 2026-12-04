"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { Hex } from "viem";
import { heartbeatHubAbi } from "@/abi/HeartbeatHub";
import { lockRegistryAbi } from "@/abi/LockRegistry";
import { BlockStamp, EmptyState, ErrorState, Hex as HexText, LevelPill, Panel, Skeleton, TxLink } from "@/components/ui";
import { chains } from "@/config/chain";
import { contracts } from "@/config/contracts";
import { useEventIndex, usePoolSnapshot } from "@/hooks/useChainData";
import { deviceClient, readPoint } from "@/lib/client";
import type { EventIndex } from "@/lib/events";
import { formatInt, formatUtc, timeAgo } from "@/lib/format";
import { FRESH_WINDOW } from "@/lib/metrics";
import { HeartbeatStrip } from "@/components/HeartbeatStrip";
import type { Copy } from "@/i18n/lang";
import { useCopy, useLang } from "@/i18n/LangProvider";

const COPY: Copy<{
  title: string;
  intro: string;
  enrolled: string;
  readError: string;
  noDevices: string;
  noIndex: string;
  appearsAfter: string;
  head: [string, string, string, string, string, string, string, string];
  none: string;
  closed: string;
  never: string;
  log: string;
  logError: string;
  logErrorDetail: string;
  indexing: string;
  noBeats: string;
  firstBeat: string;
  heartbeat: string;
  receipt: string;
  applying: (level: number) => string;
  applied: (level: number) => string;
  row: (loan: string, seq: string, value: string) => string;
  indexedFrom: (from: string, to: string) => string;
  viaRpc: string;
  viaApi: string;
  cached: string;
}> = {
  en: {
    title: "Devices",
    intro:
      "Every phone enrolled on the device chain with a hardware P-256 key, the loan it backs, and its signed heartbeats. A heartbeat carries a sequence number and a recent block hash, so it cannot be replayed or produced in advance.",
    enrolled: "Enrolled devices",
    readError: "Could not read devices from Fuji.",
    noDevices: "No devices enrolled yet.",
    noIndex: "The event index is unavailable, so only devices that back a loan can be listed.",
    appearsAfter: "A phone appears here after its hardware key is registered on DeviceRegistry.",
    head: ["Device id", "Loan", "Last heartbeat", "Last 24 hours", "Seq", "Lock level", "Enrolment tx", "Last heartbeat tx"],
    none: "none",
    closed: "closed",
    never: "never",
    log: "Heartbeat log",
    logError: "Heartbeat events could not be indexed.",
    logErrorDetail: "The log API and the RPC fallback both failed. Device state above is still live.",
    indexing: "Indexing Heartbeat and LockReceipt events from the deploy block…",
    noBeats: "No heartbeats yet.",
    firstBeat: "The first signed heartbeat from an enrolled phone will appear here.",
    heartbeat: "Heartbeat",
    receipt: "Lock receipt",
    applying: (level) => `phone was applying level ${level} when it signed`,
    applied: (level) => `applied level ${level}`,
    row: (loan, seq, value) => `loan #${loan}, seq ${seq}, ${value}`,
    indexedFrom: (from, to) => `Indexed from deploy block ${from} to block ${to} via`,
    viaRpc: "the Fuji RPC in 100-block chunks",
    viaApi: "the Routescan log API",
    cached: ", and cached in your browser.",
  },
  tr: {
    title: "Cihazlar",
    intro:
      "Cihaz zincirine donanım P-256 anahtarıyla kaydedilen her telefon, teminat olduğu kredi ve imzalı sinyalleri. Her sinyal bir sıra numarası ve yakın tarihli bir blok hash'i taşır; bu yüzden tekrar oynatılamaz ya da önceden üretilemez.",
    enrolled: "Kayıtlı cihazlar",
    readError: "Cihazlar Fuji'den okunamadı.",
    noDevices: "Henüz kayıtlı cihaz yok.",
    noIndex: "Olay indeksi kullanılamıyor; bu yüzden yalnızca bir krediye teminat olan cihazlar listelenebiliyor.",
    appearsAfter: "Bir telefon, donanım anahtarı DeviceRegistry'ye kaydedildikten sonra burada görünür.",
    head: ["Cihaz kimliği", "Kredi", "Son sinyal", "Son 24 saat", "Sıra", "Kilit seviyesi", "Kayıt işlemi", "Son sinyal işlemi"],
    none: "yok",
    closed: "kapalı",
    never: "hiç",
    log: "Sinyal kaydı",
    logError: "Sinyal olayları indekslenemedi.",
    logErrorDetail: "Log API'si ve RPC yedeği ikisi de başarısız oldu. Yukarıdaki cihaz durumu yine canlı.",
    indexing: "Heartbeat ve LockReceipt olayları kurulum bloğundan itibaren indeksleniyor…",
    noBeats: "Henüz sinyal yok.",
    firstBeat: "Kayıtlı bir telefondan gelen ilk imzalı sinyal burada görünecek.",
    heartbeat: "Sinyal",
    receipt: "Kilit makbuzu",
    applying: (level) => `telefon imzalarken ${level}. seviyeyi uyguluyordu`,
    applied: (level) => `${level}. seviye uygulandı`,
    row: (loan, seq, value) => `kredi #${loan}, sıra ${seq}, ${value}`,
    indexedFrom: (from, to) => `Kurulum bloğu ${from} ile blok ${to} arası şuradan indekslendi:`,
    viaRpc: "Fuji RPC, 100 blokluk parçalar halinde",
    viaApi: "Routescan log API'si",
    cached: "; tarayıcınızda önbelleğe alındı.",
  },
};

/** Live device-chain view for every known device id, pinned to one block; lock levels at money-chain time. */
async function readDevices(ids: Hex[]) {
  const { timestamp, deviceBlock: blockNumber } = await readPoint();
  const block = { timestamp };
  const [views, statuses] = await Promise.all([
    deviceClient.multicall({
      allowFailure: false,
      blockNumber,
      contracts: ids.map((id) => ({ address: contracts.lockRegistry, abi: lockRegistryAbi, functionName: "deviceViewAt" as const, args: [id, timestamp] as const })),
    }),
    deviceClient.multicall({
      allowFailure: false,
      blockNumber,
      contracts: ids.map((id) => ({ address: contracts.heartbeatHub, abi: heartbeatHubAbi, functionName: "status" as const, args: [id] as const })),
    }),
  ]);
  return {
    blockNumber,
    timestamp: Number(block.timestamp),
    rows: ids.map((id, i) => {
      const [loanId, level, paidUntil, closed] = views[i] ?? [0n, 0, 0n, false];
      const [lastSeq, lastSeen] = statuses[i] ?? [0n, 0n];
      return { id, loanId, level, paidUntil: Number(paidUntil), closed, lastSeq, lastSeen: Number(lastSeen) };
    }),
  };
}

/** Devices that back a loan first, then the most recent enrolments without a loan (capped). */
const MAX_UNBOUND_DEVICES = 20;

function knownDeviceIds(events?: EventIndex, loanDevices: Hex[] = []): Hex[] {
  const set = new Map<string, Hex>();
  for (const d of loanDevices) set.set(d.toLowerCase(), d);
  const bound = set.size;
  for (const e of [...(events?.enrollments ?? [])].reverse()) {
    if (set.size - bound >= MAX_UNBOUND_DEVICES) break;
    if (!set.has(e.deviceId.toLowerCase())) set.set(e.deviceId.toLowerCase(), e.deviceId);
  }
  return [...set.values()];
}

export default function DevicesPage() {
  const t = useCopy(COPY);
  const { lang } = useLang();
  const events = useEventIndex();
  const snap = usePoolSnapshot();
  const ids = knownDeviceIds(events.data, snap.data?.loans.map((l) => l.deviceId));
  const devices = useQuery({
    queryKey: ["devices", ids.join(",")],
    queryFn: () => readDevices(ids),
    enabled: ids.length > 0,
    refetchInterval: 10_000,
  });

  const loading = (events.isLoading && snap.isLoading) || (ids.length > 0 && devices.isLoading);
  const ev = events.data;

  return (
    <div className="space-y-8">
      <header className="max-w-2xl">
        <h1 className="font-serif text-4xl tracking-[-0.01em] text-ink sm:text-5xl">{t.title}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          {t.intro}
        </p>
      </header>

      <Panel
        title={t.enrolled}
        aside={<BlockStamp block={devices.data?.blockNumber} contract={contracts.lockRegistry} contractLabel="LockRegistry" />}
      >
        {devices.isError && !devices.data ? (
          <ErrorState title={t.readError} detail={devices.error.message} onRetry={() => devices.refetch()} />
        ) : loading ? (
          <Skeleton className="h-24 w-full" />
        ) : ids.length === 0 ? (
          <EmptyState title={t.noDevices}>
            {events.isError
              ? t.noIndex
              : t.appearsAfter}
          </EmptyState>
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-5 py-2 font-medium">{t.head[0]}</th>
                  <th className="px-3 py-2 font-medium">{t.head[1]}</th>
                  <th className="px-3 py-2 font-medium">{t.head[2]}</th>
                  <th className="px-3 py-2 font-medium">{t.head[3]}</th>
                  <th className="px-3 py-2 font-medium">{t.head[4]}</th>
                  <th className="px-3 py-2 font-medium">{t.head[5]}</th>
                  <th className="px-3 py-2 font-medium">{t.head[6]}</th>
                  <th className="px-5 py-2 font-medium">{t.head[7]}</th>
                </tr>
              </thead>
              <tbody>
                {devices.data?.rows.map((d) => {
                  const enrol = ev?.enrollments.find((e) => e.deviceId.toLowerCase() === d.id.toLowerCase());
                  const beats = ev?.heartbeats.filter((h) => h.deviceId.toLowerCase() === d.id.toLowerCase()) ?? [];
                  const last = beats[beats.length - 1];
                  const fresh = d.lastSeen > 0 && devices.data.timestamp - d.lastSeen <= FRESH_WINDOW;
                  return (
                    <tr key={d.id} className="border-b border-line/70 last:border-b-0">
                      <td className="px-5 py-3">
                        <HexText value={d.id} head={10} tail={4} />
                      </td>
                      <td className="px-3 py-3">
                        {d.loanId > 0n ? (
                          <Link href={`/borrower?loan=${d.loanId}`} className="font-medium underline decoration-line-strong underline-offset-2 hover:text-accent">
                            #{d.loanId.toString()}
                          </Link>
                        ) : (
                          <span className="text-muted">{t.none}</span>
                        )}
                        {d.closed && <span className="ml-1 text-xs text-muted">{t.closed}</span>}
                      </td>
                      <td className="px-3 py-3">
                        {d.lastSeen ? (
                          <span title={formatUtc(d.lastSeen)} className="inline-flex items-center gap-1.5">
                            <span className={`size-1.5 rounded-full ${fresh ? "bg-accent" : "bg-lv3"}`} aria-hidden />
                            {timeAgo(d.lastSeen, devices.data.timestamp, lang)}
                          </span>
                        ) : (
                          <span className="text-muted">{t.never}</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <HeartbeatStrip times={beats.map((h) => h.timestamp).concat(d.lastSeen ? [d.lastSeen] : [])} now={devices.data.timestamp} fresh={fresh} />
                      </td>
                      <td className="px-3 py-3">{formatInt(d.lastSeq)}</td>
                      <td className="px-3 py-3">
                        <LevelPill level={d.level} />
                      </td>
                      <td className="px-3 py-3">{enrol ? <TxLink hash={enrol.transactionHash} chain="device" /> : <span className="text-muted">–</span>}</td>
                      <td className="px-5 py-3">{last ? <TxLink hash={last.transactionHash} chain="device" /> : <span className="text-muted">–</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title={t.log} aside={<BlockStamp block={ev?.toBlock.device} contract={contracts.heartbeatHub} contractLabel="HeartbeatHub" />}>
        {events.isError ? (
          <ErrorState title={t.logError} detail={t.logErrorDetail} onRetry={() => events.refetch()} />
        ) : !ev ? (
          <p className="text-sm text-muted">{t.indexing}</p>
        ) : ev.heartbeats.length + ev.receipts.length === 0 ? (
          <EmptyState title={t.noBeats}>{t.firstBeat}</EmptyState>
        ) : (
          <ol className="divide-y divide-line/70">
            {[
              ...ev.heartbeats.map((h) => ({ kind: t.heartbeat, ...h, value: t.applying(h.state) })),
              ...ev.receipts.map((r) => ({ kind: t.receipt, ...r, value: t.applied(r.appliedLevel) })),
            ]
              .sort((a, b) => (a.blockNumber === b.blockNumber ? 0 : a.blockNumber > b.blockNumber ? -1 : 1))
              .slice(0, 25)
              .map((h) => (
                <li key={`${h.transactionHash}-${h.seq}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2.5 text-sm">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="w-24 font-medium text-ink">{h.kind}</span>
                    <HexText value={h.deviceId} head={10} tail={4} />
                    <span className="text-muted">
                      {t.row(h.loanId.toString(), formatInt(h.seq), h.value)}
                    </span>
                  </span>
                  <span className="flex items-center gap-3 text-muted">
                    <span title={formatUtc(h.timestamp)}>{formatUtc(h.timestamp)}</span>
                    <TxLink hash={h.transactionHash} chain="device" />
                  </span>
                </li>
              ))}
          </ol>
        )}
        {ev && (
          <p className="mt-4 text-xs text-muted">
            {t.indexedFrom(formatInt(chains.device.deployBlock), formatInt(ev.toBlock.device))}{" "}
            {ev.source === "rpc" ? t.viaRpc : t.viaApi}{t.cached}
          </p>
        )}
      </Panel>
    </div>
  );
}
