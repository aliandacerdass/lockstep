"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { erc20Abi, hexToString, isHex, type Hash, type Hex } from "viem";
import { useWriteContract } from "wagmi";
import { lockRegistryAbi } from "@/abi/LockRegistry";
import { lockstepPoolAbi } from "@/abi/LockstepPool";
import { LoanTimeline } from "@/components/LoanTimeline";
import { PhoneSimulator } from "@/components/PhoneSimulator";
import { Stamp } from "@/components/Stamp";
import { RequireWallet, useWallet } from "@/components/Wallet";
import {
  AddressLink,
  BlockStamp,
  Button,
  EmptyState,
  ErrorState,
  ExtLink,
  Hex as HexText,
  LevelPill,
  MockBadge,
  Panel,
  Row,
  Skeleton,
  TxStatus,
  useLevelNames,
} from "@/components/ui";
import { moneyChain, SINGLE_CHAIN } from "@/config/chain";
import { contracts, explorerFor } from "@/config/contracts";
import deployment from "@/config/fuji.json";
import { useTx } from "@/hooks/useTx";
import type { Copy } from "@/i18n/lang";
import { useCopy, useLang } from "@/i18n/LangProvider";
import { deviceClient, publicClient } from "@/lib/client";
import { formatDuration, formatInt, formatUsdc, formatUtc } from "@/lib/format";
import { LOAN_STATUS, STATUS_CLOSED } from "@/lib/snapshot";

const COPY: Copy<{
  title: string;
  intro: string;
  lookupLabel: string;
  placeholder: string;
  lookup: string;
  badQuery: string;
  readError: string;
  notFound: (q: string) => string;
  notFoundHint: string;
  loan: (id: string) => string;
  amountDue: string;
  amountDueHint: string;
  paidUntil: string;
  closed: string;
  ahead: (d: string) => string;
  late: (d: string) => string;
  closedHint: string;
  status: string;
  statuses: readonly string[];
  principal: string;
  payoff: string;
  payoffHint: string;
  instalment: string;
  instalmentHint: (n: number, every: string) => string;
  paidSoFar: string;
  borrower: string;
  deviceId: string;
  lockProfile: string;
  lockProfileHint: string;
  profile: (name: string, notice: string, partial: string, full: string) => string;
  demoScaleTitle: string;
  demoScale: string;
  onRamp: string;
  onRampTitle: string;
  onRampHint: string;
  noWallet: string;
  storyPage: string;
  noWalletRest: string;
  payAction: string;
  nothingDue: string;
  pay: (usdc: string) => string;
  payHint: string;
  approveLabel: string;
  payLabel: string;
  unlockLevel: (from: number) => string;
  unlockTimed: (confirm: string, unlock: string) => string;
  unlockRule: string;
  stamp: string;
  recorded: string;
  newestFirst: string;
  failOpen: string;
  failOpenAside: string;
  poolClosed: string;
  poolFuture: string;
  paidInFull: string;
  saysPaid: string;
  lateBy: (d: string) => string;
  deviceLabel: string;
  levelDetail: (level: number, name: string) => string;
  result: string;
  unlockedResult: string;
  applyLevel: (l: number) => string;
  failOpenBody: (hours: number) => string;
  dispute: string;
  simulator: string;
  simLevel: string;
  show: string;
  live: string;
  preview: string;
  liveHint: string;
  previewHint: (p: number, live: number) => string;
  simBody: string;
  forRule: string;
  chainTime: (time: string, block: string) => string;
  readFrom: string;
}> = {
  en: {
    title: "Borrower",
    intro: "One loan as the borrower's phone sees it: the pool record on C-Chain and the lock level on the device chain, polled every 2 seconds.",
    lookupLabel: "Loan id or device id",
    placeholder: "Loan id (1) or device id (0x…)",
    lookup: "Look up",
    badQuery: "Enter a loan id (a whole number) or a 32-byte device id starting with 0x.",
    readError: "Could not read this loan from Fuji.",
    notFound: (q) => `No loan found for ${q}.`,
    notFoundHint: "Loans are numbered from 1. A device id only resolves once a loan is bound to it.",
    loan: (id) => `Loan #${id}`,
    amountDue: "Amount due now",
    amountDueHint: "USDC to be current again (amountDue)",
    paidUntil: "Paid until",
    closed: "Closed",
    ahead: (d) => `${d} ahead`,
    late: (d) => `${d} late`,
    closedHint: "Paid in full; the lock is removed permanently",
    status: "Status",
    statuses: LOAN_STATUS,
    principal: "Outstanding principal",
    payoff: "Payoff now",
    payoffHint: "accrued interest + principal",
    instalment: "Instalment",
    instalmentHint: (n, every) => `${n} instalments, every ${every}`,
    paidSoFar: "Paid so far",
    borrower: "Borrower",
    deviceId: "Device id",
    lockProfile: "Lock profile",
    lockProfileHint: "fixed at origination",
    profile: (name, notice, partial, full) => `${name}: notice +${notice}, partial +${partial}, full +${full}`,
    demoScaleTitle: "Demo time scale: 1 day = 30 s. Same contract logic; the DEMO profile sets shorter timings.",
    demoScale: "Demo time scale: one day is 30 seconds.",
    onRamp: "Mobile money → USDC",
    onRampTitle: "Mobile money on-ramp is mocked: this pays test USDC directly. Production: Kotani Pay / Fonbnk.",
    onRampHint: "pays test USDC directly; anyone can repay a loan",
    noWallet: "No wallet?",
    storyPage: "The story page",
    noWalletRest: "replays a recorded payment and unlock step by step, with each Fuji transaction.",
    payAction: "pay the amount due",
    nothingDue: "Nothing due",
    pay: (usdc) => `Pay ${usdc} USDC`,
    payHint: "approve, then repay(loanId, amountDue)",
    approveLabel: "Approve USDC",
    payLabel: "Pay amount due",
    unlockLevel: (from) => `Level ${from} → 0.`,
    unlockTimed: (confirm, unlock) => `Timed from sending the payment: confirmed on C-Chain in ${confirm} s, unlock visible on the device chain in ${unlock} s.`,
    unlockRule: "The rule allows at most one hour before a LateUnlock is recorded.",
    stamp: "UNLOCKED · ON CHAIN · ",
    recorded: "What the chains recorded",
    newestFirst: "newest first",
    failOpen: "Fail-open check",
    failOpenAside: "what the phone evaluates",
    poolClosed: "C-Chain pool: the loan is closed",
    poolFuture: "C-Chain pool: paidUntil is in the future",
    paidInFull: "paid in full",
    saysPaid: "says paid",
    lateBy: (d) => `late by ${d}`,
    deviceLabel: "Device chain: LockRegistry lock level is 0",
    levelDetail: (level, name) => `level ${level}, ${name}`,
    result: "Result:",
    unlockedResult: "phone unlocked",
    applyLevel: (l) => `apply level ${l}`,
    failOpenBody: (h) =>
      `. The phone unlocks if either chain says paid. The lock is a ${h}-hour lease: with no chain contact for that long it lifts by itself, so a short airplane-mode trick does nothing and an outage affects a borrower for at most ${h} hours.`,
    dispute: " A dispute is open, which freezes the lock at level 0.",
    simulator: "Phone simulator",
    simLevel: "Simulator level",
    show: "Show",
    live: "Live",
    preview: "Preview level ",
    liveHint: "Live: shows the level the phone would apply now.",
    previewHint: (p, live) => `Preview of level ${p}; the live level is ${live}.`,
    simBody:
      " This is a simulator of the LOCKSTEP Android app, not the phone. The real app is a Device Owner kiosk; in production the lock is applied by Google Device Lock Controller or Samsung Knox Guard. See",
    forRule: " for the rule.",
    chainTime: (time, block) => `Chain time ${time}, block ${block}.`,
    readFrom: ", read from",
  },
  tr: {
    title: "Borçlu",
    intro: "Bir kredi, borçlunun telefonunun gördüğü haliyle: C-Chain'deki havuz kaydı ve cihaz zincirindeki kilit seviyesi, 2 saniyede bir sorgulanır.",
    lookupLabel: "Kredi kimliği veya cihaz kimliği",
    placeholder: "Kredi kimliği (1) veya cihaz kimliği (0x…)",
    lookup: "Sorgula",
    badQuery: "Bir kredi kimliği (tam sayı) ya da 0x ile başlayan 32 baytlık bir cihaz kimliği girin.",
    readError: "Bu kredi Fuji'den okunamadı.",
    notFound: (q) => `${q} için kredi bulunamadı.`,
    notFoundHint: "Krediler 1'den başlayarak numaralanır. Bir cihaz kimliği, ancak ona bir kredi bağlandıktan sonra sonuç verir.",
    loan: (id) => `Kredi #${id}`,
    amountDue: "Şu an ödenecek tutar",
    amountDueHint: "Yeniden güncel olmak için gereken USDC (amountDue)",
    paidUntil: "Şu tarihe kadar ödendi",
    closed: "Kapandı",
    ahead: (d) => `${d} önde`,
    late: (d) => `${d} gecikmede`,
    closedHint: "Tamamen ödendi; kilit kalıcı olarak kaldırıldı",
    status: "Durum",
    statuses: ["Yok", "Aktif", "Temerrütte", "Kapandı", "Zarar yazıldı"],
    principal: "Kalan anapara",
    payoff: "Şimdi kapatma tutarı",
    payoffHint: "işlemiş faiz + anapara",
    instalment: "Taksit",
    instalmentHint: (n, every) => `${n} taksit, her ${every}`,
    paidSoFar: "Şu ana kadar ödenen",
    borrower: "Borçlu",
    deviceId: "Cihaz kimliği",
    lockProfile: "Kilit profili",
    lockProfileHint: "kredi açılışında sabitlendi",
    profile: (name, notice, partial, full) => `${name}: uyarı +${notice}, kısmi +${partial}, tam +${full}`,
    demoScaleTitle: "Demo zaman ölçeği: 1 gün = 30 sn. Sözleşme mantığı aynı; DEMO profili daha kısa süreler belirler.",
    demoScale: "Demo zaman ölçeği: bir gün 30 saniyedir.",
    onRamp: "Mobil para → USDC",
    onRampTitle: "Mobil para girişi simüle ediliyor: bu düğme doğrudan test USDC'si öder. Üretimde: Kotani Pay / Fonbnk.",
    onRampHint: "doğrudan test USDC'si öder; herkes bir krediyi geri ödeyebilir",
    noWallet: "Cüzdanınız yok mu?",
    storyPage: "Hikâye sayfası",
    noWalletRest: "kaydedilmiş bir ödemeyi ve kilit açmayı, her Fuji işlemiyle birlikte adım adım yeniden oynatır.",
    payAction: "ödenecek tutarı ödemek",
    nothingDue: "Ödenecek tutar yok",
    pay: (usdc) => `${usdc} USDC öde`,
    payHint: "önce approve, sonra repay(loanId, amountDue)",
    approveLabel: "USDC onayı",
    payLabel: "Ödenecek tutarı öde",
    unlockLevel: (from) => `Seviye ${from} → 0.`,
    unlockTimed: (confirm, unlock) => `Ödeme gönderildiği andan itibaren: C-Chain'de ${confirm} sn'de onaylandı, kilidin açılması cihaz zincirinde ${unlock} sn'de göründü.`,
    unlockRule: "Kural, bir LateUnlock kaydedilmeden önce en fazla bir saate izin verir.",
    stamp: "KİLİT AÇILDI · ZİNCİRDE · ",
    recorded: "Zincirlerin kaydettikleri",
    newestFirst: "en yeni önce",
    failOpen: "Arızada açık kontrolü",
    failOpenAside: "telefonun değerlendirdiği",
    poolClosed: "C-Chain havuzu: kredi kapandı",
    poolFuture: "C-Chain havuzu: paidUntil gelecekte",
    paidInFull: "tamamen ödendi",
    saysPaid: "ödendi diyor",
    lateBy: (d) => `${d} gecikmede`,
    deviceLabel: "Cihaz zinciri: LockRegistry kilit seviyesi 0",
    levelDetail: (level, name) => `seviye ${level}, ${name}`,
    result: "Sonuç:",
    unlockedResult: "telefonun kilidi açık",
    applyLevel: (l) => `${l}. seviyeyi uygula`,
    failOpenBody: (h) =>
      `. Zincirlerden biri ödendi diyorsa telefonun kilidi açılır. Kilit ${h} saatlik bir kiralamadır: bu süre boyunca zincirle hiç bağlantı olmazsa kendiliğinden kalkar. Bu yüzden kısa bir uçak modu hilesi işe yaramaz ve bir kesinti borçluyu en fazla ${h} saat etkiler.`,
    dispute: " Açık bir itiraz var; bu, kilidi 0. seviyede dondurur.",
    simulator: "Telefon simülatörü",
    simLevel: "Simülatör seviyesi",
    show: "Göster",
    live: "Canlı",
    preview: "Önizleme seviyesi ",
    liveHint: "Canlı: telefonun şu an uygulayacağı seviyeyi gösterir.",
    previewHint: (p, live) => `${p}. seviyenin önizlemesi; canlı seviye ${live}.`,
    simBody:
      " Bu, telefonun kendisi değil, LOCKSTEP Android uygulamasının bir simülatörüdür. Gerçek uygulama bir Device Owner kioskudur; üretimde kilidi Google Device Lock Controller veya Samsung Knox Guard uygular. Kural için bkz.",
    forRule: ".",
    chainTime: (time, block) => `Zincir saati ${time}, blok ${block}.`,
    readFrom: ", kaynak:",
  },
};

const POLL_MS = 2_000;
const DEFAULT_LOAN = String(deployment.demoDevice?.loanId ?? 1);
const pool = { address: contracts.pool, abi: lockstepPoolAbi } as const;
const locks = { address: contracts.lockRegistry, abi: lockRegistryAbi } as const;

type Query = { kind: "loan"; loanId: bigint } | { kind: "device"; deviceId: Hex };

function parseQuery(raw: string): Query | null {
  const s = raw.trim();
  if (/^\d+$/.test(s) && BigInt(s) > 0n) return { kind: "loan", loanId: BigInt(s) };
  if (isHex(s) && s.length === 66) return { kind: "device", deviceId: s as Hex };
  return null;
}

async function readBorrower(q: Query) {
  const blockNumber = (await publicClient.getBlockNumber()) - 1n;
  const loanId = q.kind === "loan" ? q.loanId : await deviceClient.readContract({ ...locks, functionName: "loanOfDevice", args: [q.deviceId] });
  if (loanId === 0n) return { blockNumber, found: false as const };

  const [block, loan, amountDue, payoff] = await Promise.all([
    publicClient.getBlock({ blockNumber }),
    publicClient.readContract({ ...pool, functionName: "getLoan", args: [loanId], blockNumber }),
    publicClient.readContract({ ...pool, functionName: "amountDue", args: [loanId], blockNumber }),
    publicClient.readContract({ ...pool, functionName: "payoffAmount", args: [loanId], blockNumber }),
  ]);
  if (loan.status === 0) return { blockNumber, found: false as const };

  // The lock is read by loan id: `deviceView` follows the device's latest loan, which is a
  // different loan once the same phone has been financed again.
  // The level is evaluated at the money-chain block time (an idle L1 has no fresh block time).
  const [level, lockLoan, leaseSeconds, profile] = await Promise.all([
    deviceClient.readContract({ ...locks, functionName: "lockLevelAt", args: [loanId, block.timestamp] }),
    deviceClient.readContract({ ...locks, functionName: "loan", args: [loanId] }),
    deviceClient.readContract({ ...locks, functionName: "LEASE_SECONDS" }),
    deviceClient.readContract({ ...locks, functionName: "profile", args: [loan.profile] }).catch(() => null),
  ]);
  return {
    found: true as const,
    blockNumber,
    now: Number(block.timestamp),
    loanId,
    loan,
    amountDue,
    payoff,
    device: { level, paidUntil: Number(lockLoan.paidUntil), closed: lockLoan.closed, disputed: lockLoan.disputed, leaseSeconds: Number(leaseSeconds) },
    profile: profile
      ? {
          name: hexToString(profile.name, { size: 32 }).replace(/\0+$/, ""),
          noticeAfter: profile.noticeAfter,
          partialAfter: profile.partialAfter,
          fullAfter: profile.fullAfter,
        }
      : null,
  };
}

export default function BorrowerPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Borrower />
    </Suspense>
  );
}

function Borrower() {
  const t = useCopy(COPY);
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get("device") ?? params.get("loan") ?? DEFAULT_LOAN;
  const [input, setInput] = useState(initial);
  const [active, setActive] = useState(initial);
  const query = parseQuery(active);

  const q = useQuery({
    queryKey: ["borrower", active],
    queryFn: () => readBorrower(query as Query),
    enabled: !!query,
    refetchInterval: POLL_MS,
  });

  function lookup(e: React.FormEvent) {
    e.preventDefault();
    const v = input.trim();
    setActive(v);
    const key = parseQuery(v)?.kind === "device" ? "device" : "loan";
    router.replace(`/borrower?${key}=${encodeURIComponent(v)}`, { scroll: false });
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-2xl">
          <h1 className="font-serif text-4xl tracking-[-0.01em] text-ink sm:text-5xl">{t.title}</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
            {t.intro}
          </p>
        </div>
        <form onSubmit={lookup} className="flex w-full max-w-md gap-2">
          <label className="flex-1">
            <span className="sr-only">{t.lookupLabel}</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.placeholder}
              className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm outline-none focus:border-accent"
            />
          </label>
          <Button type="submit" variant="secondary">
            {t.lookup}
          </Button>
        </form>
      </header>

      {!query ? (
        <ErrorState title={t.badQuery} />
      ) : q.isError && !q.data ? (
        <ErrorState title={t.readError} detail={q.error.message} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-96 w-full" />
      ) : !q.data.found ? (
        <EmptyState title={t.notFound(active)}>{t.notFoundHint}</EmptyState>
      ) : (
        <LoanView data={q.data} />
      )}
    </div>
  );
}

type Found = Extract<Awaited<ReturnType<typeof readBorrower>>, { found: true }>;
type UnlockTiming = { from: number; confirmMs: number; unlockMs: number };

/** Milliseconds as seconds with one decimal ("2.4"). */
const seconds = (ms: number) => (ms / 1000).toFixed(1);

function LoanView({ data }: { data: Found }) {
  const { loan, device, profile, now } = data;
  const t = useCopy(COPY);
  const { lang } = useLang();
  const levelNames = useLevelNames();
  const [preview, setPreview] = useState<number | null>(null);
  const [paying, setPaying] = useState(false);
  /** Milliseconds from sending the payment until its receipt and until the device chain showed level 0 (null: not measured yet). */
  const [unlock, setUnlock] = useState<UnlockTiming | null>(null);
  const tx = useTx();
  const write = useWriteContract();
  const { address, wrongNetwork } = useWallet();

  // A closed loan is paid for good, whatever its last paidUntil was.
  const closed = loan.status === STATUS_CLOSED;
  const poolPaid = closed || now <= Number(loan.paidUntil);
  const deviceSaysOpen = device.level === 0;
  const effectiveLevel = poolPaid ? 0 : device.level;
  const shownLevel = preview ?? effectiveLevel;
  const late = now - Number(loan.paidUntil);

  let nextStepIn: number | null = null;
  if (profile && !closed && late > 0 && effectiveLevel < 3) {
    const next = effectiveLevel === 0 ? profile.noticeAfter : effectiveLevel === 1 ? profile.partialAfter : profile.fullAfter;
    nextStepIn = Math.max(0, next - late);
  }

  async function pay() {
    if (!address || paying || data.amountDue === 0n) return;
    setPaying(true);
    try {
      // Approve the payoff amount: an upper bound (repay pulls at most what is owed), so the
      // approval still covers the amount due if another instalment falls due before the payment.
      const allowance = await publicClient.readContract({ address: contracts.usdc, abi: erc20Abi, functionName: "allowance", args: [address, contracts.pool] });
      if (allowance < data.payoff) {
        const ok = await tx.run(t.approveLabel, () =>
          write.mutateAsync({ address: contracts.usdc, abi: erc20Abi, functionName: "approve", args: [contracts.pool, data.payoff], chainId: moneyChain.id }),
        );
        if (!ok) return;
      }
      // Re-read the amount due right before paying: it may have grown since the button was drawn.
      const amount = await publicClient.readContract({ ...pool, functionName: "amountDue", args: [data.loanId] });
      if (amount === 0n) return;
      const fromLevel = device.level;
      await tx.run(t.payLabel, async () => {
        const hash = await write.mutateAsync({ ...pool, functionName: "repay", args: [data.loanId, amount], chainId: moneyChain.id });
        setUnlock(null);
        // The clock starts when the wallet hands back the hash, i.e. once the payment has been sent.
        // The stamp shows as soon as the unlock is seen, not after tx.run's slower receipt poll.
        if (fromLevel > 0) {
          void timeUnlock(hash, data.loanId, fromLevel, performance.now()).then((r) => {
            if (r) setUnlock(r);
          });
        }
        return hash;
      });
    } finally {
      setPaying(false);
    }
  }

  /**
   * Times one payment from the moment it was sent: when its receipt arrives, then when the device
   * chain shows level 0 (on an L1 the message arrives over ICM). Never throws; null = not measured.
   */
  async function timeUnlock(hash: Hash, loanId: bigint, from: number, sentAt: number): Promise<UnlockTiming | null> {
    try {
      const receipt = await publicClient.waitForTransactionReceipt({ hash, pollingInterval: 250, timeout: 90_000 });
      if (receipt.status !== "success") return null;
      const confirmMs = performance.now() - sentAt;
      // One chain: the notifier updates LockRegistry inside the payment, so the unlock is visible at confirmation.
      if (SINGLE_CHAIN) {
        const level = await deviceClient.readContract({ ...locks, functionName: "lockLevel", args: [loanId], blockNumber: receipt.blockNumber }).catch(() => null);
        if (level === 0) return { from, confirmMs, unlockMs: confirmMs };
      }
      // Device L1: wait up to a minute for the ICM message. The lock rule depends only on stored state
      // and a time, so it is evaluated at the payment's block time.
      let at: bigint | undefined;
      const deadline = performance.now() + 60_000;
      while (performance.now() < deadline) {
        at ??= await publicClient.getBlock({ blockNumber: receipt.blockNumber }).then((b) => b.timestamp, () => undefined);
        const level = at === undefined ? null : await deviceClient.readContract({ ...locks, functionName: "lockLevelAt", args: [loanId, at] }).catch(() => null);
        if (level === 0) return { from, confirmMs, unlockMs: performance.now() - sentAt };
        await new Promise((r) => setTimeout(r, 250));
      }
      return null;
    } catch {
      return null;
    }
  }

  const canPay = !!address && !wrongNetwork && data.amountDue > 0n && !tx.busy && !paying;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        <Panel title={t.loan(data.loanId.toString())} aside={<BlockStamp block={data.blockNumber} contract={contracts.pool} contractLabel="LockstepPool" />}>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted">{t.amountDue}</p>
              <p className="mt-1 font-serif text-4xl text-ink">{formatUsdc(data.amountDue)}</p>
              <p className="text-xs text-muted">{t.amountDueHint}</p>
            </div>
            <div>
              <p className="text-sm text-muted">{t.paidUntil}</p>
              <p className={`mt-1 font-serif text-2xl ${poolPaid ? "text-accent-ink" : "text-danger"}`}>
                {closed ? t.closed : poolPaid ? t.ahead(formatDuration(-late, lang)) : t.late(formatDuration(late, lang))}
              </p>
              <p className="text-xs text-muted">{closed ? t.closedHint : formatUtc(Number(loan.paidUntil))}</p>
            </div>
          </div>
          <dl className="mt-5">
            <Row label={t.status}>{t.statuses[loan.status] ?? loan.status}</Row>
            <Row label={t.principal}>{formatUsdc(loan.principal)} USDC</Row>
            <Row label={t.payoff} hint={t.payoffHint}>{formatUsdc(data.payoff)} USDC</Row>
            <Row label={t.instalment} hint={t.instalmentHint(loan.instalments, formatDuration(Number(loan.period), lang))}>{formatUsdc(loan.instalment)} USDC</Row>
            <Row label={t.paidSoFar}>{formatUsdc(loan.paidTotal)} USDC</Row>
            <Row label={t.borrower}><AddressLink address={loan.borrower} /></Row>
            <Row label={t.deviceId}><HexText value={loan.deviceId} head={10} tail={6} /></Row>
            <Row label={t.lockProfile} hint={t.lockProfileHint}>
              {profile
                ? t.profile(profile.name, formatDuration(profile.noticeAfter, lang), formatDuration(profile.partialAfter, lang), formatDuration(profile.fullAfter, lang))
                : `#${loan.profile}`}
            </Row>
          </dl>
          {profile?.name === "DEMO" && (
            <p className="mt-3 flex items-center gap-2 text-xs text-muted">
              <MockBadge title={t.demoScaleTitle} /> {t.demoScale}
            </p>
          )}

          <div className="mt-5 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-ink">{t.onRamp}</p>
              <MockBadge title={t.onRampTitle} />
              <span className="text-xs text-muted">{t.onRampHint}</span>
            </div>
            <div className="mt-3">
              {!address && <p className="mb-3 text-xs text-muted">
                {t.noWallet} <Link href="/" className="underline underline-offset-2 hover:text-ink">{t.storyPage}</Link> {t.noWalletRest}
              </p>}
              <RequireWallet action={t.payAction}>
                <div className="flex flex-wrap items-center gap-3">
                  <Button disabled={!canPay} onClick={pay}>
                    {data.amountDue === 0n ? t.nothingDue : t.pay(formatUsdc(data.amountDue))}
                  </Button>
                  <span className="text-xs text-muted">{t.payHint}</span>
                </div>
              </RequireWallet>
              <TxStatus state={tx.state} />
              {unlock && (
                <div className="mt-4 flex items-center gap-4 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3" role="status">
                  <Stamp text={t.stamp} center={`${seconds(unlock.unlockMs)}s`} className="stamp-slam size-16 shrink-0" />
                  <p className="text-sm text-ink">
                    {t.unlockLevel(unlock.from)}{" "}
                    {t.unlockTimed(seconds(unlock.confirmMs), seconds(unlock.unlockMs))}{" "}
                    {t.unlockRule}
                  </p>
                </div>
              )}
            </div>
          </div>
        </Panel>

        <Panel title={t.recorded} aside={<span className="text-xs text-muted">{t.newestFirst}</span>}>
          <LoanTimeline loanId={data.loanId} paidUntil={Number(loan.paidUntil)} now={now} open={!closed} />
        </Panel>

        <Panel title={t.failOpen} aside={<span className="text-xs text-muted">{t.failOpenAside}</span>}>
          <ul className="space-y-3 text-sm">
            <Signal ok={poolPaid} label={closed ? t.poolClosed : t.poolFuture} source={contracts.pool} detail={closed ? t.paidInFull : poolPaid ? t.saysPaid : t.lateBy(formatDuration(late, lang))} />
            <Signal ok={deviceSaysOpen} label={t.deviceLabel} source={contracts.lockRegistry} detail={t.levelDetail(device.level, levelNames[device.level] ?? "")} />
          </ul>
          <p className="mt-4 rounded-md bg-sunken px-3 py-2.5 text-sm text-ink-2">
            {t.result} <strong className="text-ink">{effectiveLevel === 0 ? t.unlockedResult : t.applyLevel(effectiveLevel)}</strong>{t.failOpenBody(device.leaseSeconds / 3600)}
            {device.disputed && t.dispute}
          </p>
        </Panel>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-32 lg:self-start">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-ink">
            {t.simulator}
          </p>
          <LevelPill level={shownLevel} />
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs" role="group" aria-label={t.simLevel}>
          <span className="mr-1 text-muted">{t.show}</span>
          <button
            type="button"
            onClick={() => setPreview(null)}
            aria-pressed={preview === null}
            className={`rounded px-2 py-1 ${preview === null ? "bg-ink text-paper" : "border border-line text-muted hover:text-ink"}`}
          >
            {t.live}
          </button>
          {[0, 1, 2, 3].map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setPreview(l)}
              aria-pressed={preview === l}
              className={`min-w-7 rounded px-2 py-1 ${preview === l ? "bg-ink text-paper" : "border border-line text-muted hover:text-ink"}`}
            >
              <span className="sr-only">{t.preview}</span>
              {l}
            </button>
          ))}
        </div>
        <PhoneSimulator level={shownLevel} now={now} amountDue={data.amountDue} nextStepIn={preview === null ? nextStepIn : null} onPay={pay} payDisabled={!canPay} />
        <p className="text-xs leading-relaxed text-muted">
          {preview === null ? t.liveHint : t.previewHint(preview, effectiveLevel)}{t.simBody}{" "}
          <ExtLink href={explorerFor(contracts.lockRegistry).address(contracts.lockRegistry)}>LockRegistry</ExtLink>{t.forRule}
        </p>
        <p className="text-xs text-muted">{t.chainTime(formatUtc(now), formatInt(data.blockNumber))}</p>
      </aside>
    </div>
  );
}

function Signal({ ok, label, detail, source }: { ok: boolean; label: string; detail: string; source: string }) {
  const t = useCopy(COPY);
  return (
    <li className="flex items-start gap-3">
      <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${ok ? "bg-accent-soft text-accent-ink" : "bg-sunken text-muted"}`} aria-hidden>
        {ok ? (
          <svg viewBox="0 0 16 16" className="size-3"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        ) : (
          <svg viewBox="0 0 16 16" className="size-3"><path d="M4 8h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        )}
      </span>
      <span>
        <span className="text-ink">{label}</span>
        <span className="block text-xs text-muted">
          {detail}{t.readFrom} <ExtLink href={explorerFor(source).address(source)}>{source.slice(0, 8)}…</ExtLink>
        </span>
      </span>
    </li>
  );
}
