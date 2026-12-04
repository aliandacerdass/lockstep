"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { erc20Abi, hexToString, isHex, type Hex } from "viem";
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
  LEVEL_NAMES,
  LevelPill,
  MockBadge,
  Panel,
  Row,
  Skeleton,
  TxStatus,
} from "@/components/ui";
import { moneyChain } from "@/config/chain";
import { contracts, explorerFor } from "@/config/contracts";
import deployment from "@/config/fuji.json";
import { useTx } from "@/hooks/useTx";
import { deviceClient, publicClient } from "@/lib/client";
import { formatDuration, formatInt, formatUsdc, formatUtc } from "@/lib/format";
import { LOAN_STATUS, STATUS_CLOSED } from "@/lib/snapshot";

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
          <h1 className="font-serif text-4xl tracking-[-0.01em] text-ink sm:text-5xl">Borrower</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
            One loan as the borrower&apos;s phone sees it: the pool record on C-Chain and the lock level on the device chain, polled every
            2 seconds.
          </p>
        </div>
        <form onSubmit={lookup} className="flex w-full max-w-md gap-2">
          <label className="flex-1">
            <span className="sr-only">Loan id or device id</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Loan id (1) or device id (0x…)"
              className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm outline-none focus:border-accent"
            />
          </label>
          <Button type="submit" variant="secondary">
            Look up
          </Button>
        </form>
      </header>

      {!query ? (
        <ErrorState title="Enter a loan id (a whole number) or a 32-byte device id starting with 0x." />
      ) : q.isError && !q.data ? (
        <ErrorState title="Could not read this loan from Fuji." detail={q.error.message} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-96 w-full" />
      ) : !q.data.found ? (
        <EmptyState title={`No loan found for ${active}.`}>Loans are numbered from 1. A device id only resolves once a loan is bound to it.</EmptyState>
      ) : (
        <LoanView data={q.data} />
      )}
    </div>
  );
}

type Found = Extract<Awaited<ReturnType<typeof readBorrower>>, { found: true }>;

function LoanView({ data }: { data: Found }) {
  const { loan, device, profile, now } = data;
  const [preview, setPreview] = useState<number | null>(null);
  const [paying, setPaying] = useState(false);
  /** Seconds from payment confirmation until the device chain showed level 0 (null: not measured yet). */
  const [unlock, setUnlock] = useState<{ seconds: number; from: number } | null>(null);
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
        const ok = await tx.run("Approve USDC", () =>
          write.mutateAsync({ address: contracts.usdc, abi: erc20Abi, functionName: "approve", args: [contracts.pool, data.payoff], chainId: moneyChain.id }),
        );
        if (!ok) return;
      }
      // Re-read the amount due right before paying: it may have grown since the button was drawn.
      const amount = await publicClient.readContract({ ...pool, functionName: "amountDue", args: [data.loanId] });
      if (amount === 0n) return;
      const fromLevel = device.level;
      const ok = await tx.run("Pay amount due", () =>
        write.mutateAsync({ ...pool, functionName: "repay", args: [data.loanId, amount], chainId: moneyChain.id }),
      );
      if (ok && fromLevel > 0) setUnlock(await measureUnlock(data.loanId, fromLevel));
    } finally {
      setPaying(false);
    }
  }

  async function measureUnlock(loanId: bigint, from: number) {
    // The payment is confirmed; now watch the device chain (on an L1 the message arrives over ICM).
    const t0 = Date.now();
    for (let i = 0; i < 60; i++) {
      const at = (await publicClient.getBlock()).timestamp;
      const lv = await deviceClient.readContract({ ...locks, functionName: "lockLevelAt", args: [loanId, at] });
      if (lv === 0) return { seconds: Math.round((Date.now() - t0) / 1000), from };
      await new Promise((r) => setTimeout(r, 1000));
    }
    return null;
  }

  const canPay = !!address && !wrongNetwork && data.amountDue > 0n && !tx.busy && !paying;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        <Panel title={`Loan #${data.loanId.toString()}`} aside={<BlockStamp block={data.blockNumber} contract={contracts.pool} contractLabel="LockstepPool" />}>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted">Amount due now</p>
              <p className="mt-1 font-serif text-4xl text-ink">{formatUsdc(data.amountDue)}</p>
              <p className="text-xs text-muted">USDC to be current again (amountDue)</p>
            </div>
            <div>
              <p className="text-sm text-muted">Paid until</p>
              <p className={`mt-1 font-serif text-2xl ${poolPaid ? "text-accent-ink" : "text-danger"}`}>
                {closed ? "Closed" : poolPaid ? `${formatDuration(-late)} ahead` : `${formatDuration(late)} late`}
              </p>
              <p className="text-xs text-muted">{closed ? "Paid in full; the lock is removed permanently" : formatUtc(Number(loan.paidUntil))}</p>
            </div>
          </div>
          <dl className="mt-5">
            <Row label="Status">{LOAN_STATUS[loan.status] ?? loan.status}</Row>
            <Row label="Outstanding principal">{formatUsdc(loan.principal)} USDC</Row>
            <Row label="Payoff now" hint="accrued interest + principal">{formatUsdc(data.payoff)} USDC</Row>
            <Row label="Instalment" hint={`${loan.instalments} instalments, every ${formatDuration(Number(loan.period))}`}>{formatUsdc(loan.instalment)} USDC</Row>
            <Row label="Paid so far">{formatUsdc(loan.paidTotal)} USDC</Row>
            <Row label="Borrower"><AddressLink address={loan.borrower} /></Row>
            <Row label="Device id"><HexText value={loan.deviceId} head={10} tail={6} /></Row>
            <Row label="Lock profile" hint="fixed at origination">
              {profile
                ? `${profile.name}: notice +${formatDuration(profile.noticeAfter)}, partial +${formatDuration(profile.partialAfter)}, full +${formatDuration(profile.fullAfter)}`
                : `#${loan.profile}`}
            </Row>
          </dl>
          {profile?.name === "DEMO" && (
            <p className="mt-3 flex items-center gap-2 text-xs text-muted">
              <MockBadge title="Demo time scale: 1 day = 30 s. Same contract logic; the DEMO profile sets shorter timings." /> Demo time scale: one day is 30 seconds.
            </p>
          )}

          <div className="mt-5 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-ink">Mobile money → USDC</p>
              <MockBadge title="Mobile money on-ramp is mocked: this pays test USDC directly. Production: Kotani Pay / Fonbnk." />
              <span className="text-xs text-muted">pays test USDC directly; anyone can repay a loan</span>
            </div>
            <div className="mt-3">
              {!address && <p className="mb-3 text-xs text-muted">
                No wallet? <Link href="/" className="underline underline-offset-2 hover:text-ink">The story page</Link> replays a recorded payment and unlock step by step, with each Fuji transaction.
              </p>}
              <RequireWallet action="pay the amount due">
                <div className="flex flex-wrap items-center gap-3">
                  <Button disabled={!canPay} onClick={pay}>
                    {data.amountDue === 0n ? "Nothing due" : `Pay ${formatUsdc(data.amountDue)} USDC`}
                  </Button>
                  <span className="text-xs text-muted">approve, then repay(loanId, amountDue)</span>
                </div>
              </RequireWallet>
              <TxStatus state={tx.state} />
              {unlock && (
                <div className="mt-4 flex items-center gap-4 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3" role="status">
                  <Stamp text="UNLOCKED · ON CHAIN · " center={unlock.seconds <= 1 ? "✓" : `${unlock.seconds}s`} className="stamp-slam size-16 shrink-0" />
                  <p className="text-sm text-ink">
                    Level {unlock.from} → 0.{" "}
                    {unlock.seconds <= 1
                      ? "The device chain showed the unlock as soon as the payment confirmed."
                      : `The device chain showed the unlock ${unlock.seconds} seconds after the payment confirmed.`}{" "}
                    The rule allows at most one hour before a LateUnlock is recorded.
                  </p>
                </div>
              )}
            </div>
          </div>
        </Panel>

        <Panel title="What the chains recorded" aside={<span className="text-xs text-muted">newest first</span>}>
          <LoanTimeline loanId={data.loanId} />
        </Panel>

        <Panel title="Fail-open check" aside={<span className="text-xs text-muted">what the phone evaluates</span>}>
          <ul className="space-y-3 text-sm">
            <Signal ok={poolPaid} label={closed ? "C-Chain pool: the loan is closed" : "C-Chain pool: paidUntil is in the future"} source={contracts.pool} detail={closed ? "paid in full" : poolPaid ? "says paid" : `late by ${formatDuration(late)}`} />
            <Signal ok={deviceSaysOpen} label="Device chain: LockRegistry lock level is 0" source={contracts.lockRegistry} detail={`level ${device.level}, ${LEVEL_NAMES[device.level] ?? ""}`} />
          </ul>
          <p className="mt-4 rounded-md bg-sunken px-3 py-2.5 text-sm text-ink-2">
            Result: <strong className="text-ink">{effectiveLevel === 0 ? "phone unlocked" : `apply level ${effectiveLevel}`}</strong>. The phone unlocks if
            either chain says paid. The lock is a {device.leaseSeconds / 3600}-hour lease: with no chain contact for that long it lifts by itself,
            so a short airplane-mode trick does nothing and an outage affects a borrower for at most {device.leaseSeconds / 3600} hours.
            {device.disputed && " A dispute is open, which freezes the lock at level 0."}
          </p>
        </Panel>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-32 lg:self-start">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-ink">
            Phone simulator <span className="font-normal text-muted">of the Android app</span>
          </p>
          <LevelPill level={shownLevel} />
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs" role="group" aria-label="Simulator level">
          <span className="mr-1 text-muted">Show</span>
          <button
            type="button"
            onClick={() => setPreview(null)}
            aria-pressed={preview === null}
            className={`rounded px-2 py-1 ${preview === null ? "bg-ink text-white" : "border border-line text-muted hover:text-ink"}`}
          >
            Live
          </button>
          {[0, 1, 2, 3].map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setPreview(l)}
              aria-pressed={preview === l}
              className={`min-w-7 rounded px-2 py-1 ${preview === l ? "bg-ink text-white" : "border border-line text-muted hover:text-ink"}`}
            >
              <span className="sr-only">Preview level </span>
              {l}
            </button>
          ))}
        </div>
        <PhoneSimulator level={shownLevel} now={now} amountDue={data.amountDue} nextStepIn={preview === null ? nextStepIn : null} onPay={pay} payDisabled={!canPay} />
        <p className="text-xs leading-relaxed text-muted">
          {preview === null ? "Live: shows the level the phone would apply now." : `Preview of level ${preview}; the live level is ${effectiveLevel}.`} This is a
          simulator of the LOCKSTEP Android app, not the phone. The real app is a Device Owner kiosk; in production the lock is applied by
          Google Device Lock Controller or Samsung Knox Guard. See{" "}
          <ExtLink href={explorerFor(contracts.lockRegistry).address(contracts.lockRegistry)}>LockRegistry</ExtLink> for the rule.
        </p>
        <p className="text-xs text-muted">Chain time {formatUtc(now)}, block {formatInt(data.blockNumber)}.</p>
      </aside>
    </div>
  );
}

function Signal({ ok, label, detail, source }: { ok: boolean; label: string; detail: string; source: string }) {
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
          {detail}, read from <ExtLink href={explorerFor(source).address(source)}>{source.slice(0, 8)}…</ExtLink>
        </span>
      </span>
    </li>
  );
}
