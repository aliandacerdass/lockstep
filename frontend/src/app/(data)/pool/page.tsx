"use client";

import Link from "next/link";
import { BlockStamp, EmptyState, ExtLink, ErrorState, LEVEL_NAMES, MockBadge, Panel, Row, Skeleton } from "@/components/ui";
import { GoDark } from "@/components/GoDark";
import { StressTest } from "@/components/StressTest";
import { useTicker } from "@/hooks/useMotion";
import { contracts, explorerFor } from "@/config/contracts";
import { useEventIndex, usePoolSnapshot } from "@/hooks/useChainData";
import { formatInt, formatPct, formatUsdc } from "@/lib/format";
import {
  SUBORDINATION_FLOOR,
  collateralMetrics,
  isInNav,
  lastHeartbeats,
  repaymentMetrics,
  type CollateralMetrics,
  type RepaymentMetrics,
} from "@/lib/metrics";
import type { PoolSnapshot } from "@/lib/snapshot";

const toNum = (v: bigint) => Number(v) / 1e6;

/** Counts to a new value when the pool changes (2 decimals, like USDC amounts elsewhere). */
function Ticker({ value }: { value: number }) {
  const shown = useTicker(value) ?? value;
  return <>{shown.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>;
}
const LEVEL_COLORS = ["var(--color-lv0)", "var(--color-lv1)", "var(--color-lv2)", "var(--color-lv3)"];

export default function OverviewPage() {
  const snap = usePoolSnapshot();
  const events = useEventIndex();

  if (snap.isError && !snap.data) {
    return (
      <ErrorState
        title="Could not read the pool from Fuji."
        detail={`The public RPC did not answer (${snap.error.message}). Data refreshes automatically.`}
        onRetry={() => snap.refetch()}
      />
    );
  }

  const s = snap.data;
  const beats = s ? lastHeartbeats(s, events.data?.heartbeats ?? null) : null;
  const collateral = s && beats ? collateralMetrics(s, beats) : null;
  const repayment = s ? repaymentMetrics(s, events.data?.payments ?? null) : null;

  return (
    <div className="space-y-10">
      <Finding snapshot={s} collateral={collateral} />

      <div className="grid gap-6 lg:grid-cols-2">
        <CapitalPanel snapshot={s} collateral={collateral} />
        <CollateralPanel snapshot={s} collateral={collateral} eventsReady={!!events.data} eventsFailed={events.isError} />
      </div>

      {s && beats && s.loans.some(isInNav) && <GoDark snapshot={s} beats={beats} />}

      <RepaymentPanel snapshot={s} repayment={repayment} eventsLoading={events.isLoading} />

      <Panel
        title="Stress test"
        aside={<span className="text-xs text-muted">Starts from the live pool value and junior value</span>}
      >
        {s ? (
          <StressTest poolValue={toNum(s.poolValue)} juniorValue={toNum(s.juniorValue)} />
        ) : (
          <Skeleton className="h-40 w-full" />
        )}
      </Panel>
    </div>
  );
}

function Finding({ snapshot: s, collateral: c }: { snapshot?: PoolSnapshot; collateral: CollateralMetrics | null }) {
  if (!s || !c) {
    return (
      <section aria-busy className="max-w-3xl space-y-3">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-4/5" />
      </section>
    );
  }
  const buffer = s.poolValue === 0n ? null : toNum(s.juniorValue) / toNum(s.poolValue);
  return (
    <section className="max-w-3xl">
      <p className="flex items-center gap-2 text-xs text-muted">
        <span className="live-dot size-1.5 rounded-full bg-accent" aria-hidden />
        Live from Avalanche Fuji, block {formatInt(s.blockNumber)}
      </p>
      <h1 className="mt-3 font-serif text-[clamp(1.9rem,4.2vw,3rem)] font-normal leading-[1.08] tracking-[-0.01em] text-ink text-balance">
        {c.activeCount === 0
          ? `No active loans right now. The pool holds ${formatUsdc(s.poolValue)} USDC, waiting to fund phones.`
          : `${formatPct(c.freshRatio, 0)} of active loan principal sits on phones that signed a heartbeat on chain in the last 24 hours.`}
      </h1>
      <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-2">
        {c.activeCount === 1 ? "One active loan" : `${c.activeCount} active loans`} with {formatUsdc(c.outstanding)} USDC
        outstanding. Junior first-loss capital is {formatPct(buffer)} of the pool, against a {SUBORDINATION_FLOOR * 100}% floor
        the contract enforces. Every figure on this page is read from the contracts at one block; none is reported by the lender.
      </p>
    </section>
  );
}

function CapitalPanel({ snapshot: s, collateral: c }: { snapshot?: PoolSnapshot; collateral: CollateralMetrics | null }) {
  const buffer = s && s.poolValue > 0n ? toNum(s.juniorValue) / toNum(s.poolValue) : 0;
  return (
    <Panel title="Capital structure" aside={<BlockStamp block={s?.blockNumber} contract={contracts.pool} contractLabel="LockstepPool" />}>
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted">Pool value</span>
        <span className="font-serif text-3xl text-ink">{s ? <Ticker value={toNum(s.poolValue)} /> : <Skeleton className="w-32" />}<span className="ml-1.5 font-sans text-sm text-muted">USDC</span></span>
      </div>

      <div className="mt-4">
        <div className="relative h-9 overflow-hidden rounded bg-sunken" role="img" aria-label={`Junior ${formatPct(buffer)} of pool, floor 20%`}>
          {s && (
            <>
              <div className="bar-grow absolute inset-y-0 left-0 bg-junior transition-[width] duration-700" style={{ width: `${buffer * 100}%` }} />
              <div className="bar-grow-right absolute inset-y-0 right-0 bg-senior transition-[width] duration-700" style={{ width: `${(1 - buffer) * 100}%` }} />
            </>
          )}
          <div className="absolute inset-y-0 border-l-2 border-dashed border-white" style={{ left: `${SUBORDINATION_FLOOR * 100}%` }} />
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-muted">
          <span className="absolute -translate-x-1/2" style={{ left: `${SUBORDINATION_FLOOR * 100}%` }}>
            20% floor
          </span>
        </div>
        <div className="mt-1 flex justify-between text-xs">
          <span className="font-semibold text-junior-ink">Junior buffer {formatPct(s ? buffer : null)}</span>
          <span className="font-semibold text-senior">Senior {formatPct(s ? 1 - buffer : null)}</span>
        </div>
      </div>

      <dl className="mt-4">
        <Row label="Senior value" hint="min(senior claim, pool value)">{s ? `${formatUsdc(s.seniorValue)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label="Junior value" hint="pool value − senior value; takes losses first">{s ? `${formatUsdc(s.juniorValue)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label="Cash" hint="internal counter, not balanceOf">{s ? `${formatUsdc(s.cash)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label="NAV" hint="Σ outstanding × (1 − provision by days late)">{s ? `${formatUsdc(s.nav)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label="Outstanding principal">{c ? `${formatUsdc(c.outstanding)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label="Active loans">{s ? formatInt(s.activeLoanIds.length) : <Skeleton className="w-8" />}</Row>
        <Row label="Room for new senior deposits" hint="keeps junior ≥ 20%">{s ? `${formatUsdc(s.maxSeniorDeposit)} USDC` : <Skeleton className="w-24" />}</Row>
      </dl>
    </Panel>
  );
}

function CollateralPanel({
  snapshot: s,
  collateral: c,
  eventsReady,
  eventsFailed,
}: {
  snapshot?: PoolSnapshot;
  collateral: CollateralMetrics | null;
  eventsReady: boolean;
  eventsFailed: boolean;
}) {
  return (
    <Panel title="Collateral integrity" aside={<BlockStamp block={s?.deviceBlock} contract={contracts.heartbeatHub} contractLabel="HeartbeatHub" />}>
      {!c ? (
        <Skeleton className="h-48 w-full" />
      ) : c.activeCount === 0 ? (
        <EmptyState title="No active loans to check.">Collateral metrics appear once a loan is originated against an enrolled phone.</EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-5">
            <div>
              <p className="text-sm text-muted">Fresh collateral</p>
              <p className="mt-1 font-serif text-4xl text-accent-ink">{formatPct(c.freshRatio, 0)}</p>
              <p className="mt-1 text-xs leading-snug text-muted">
                {formatUsdc(c.freshPrincipal)} of {formatUsdc(c.outstanding)} USDC principal; device heartbeat ≤ 24 h old
              </p>
            </div>
            <div>
              <p className="text-sm text-muted">Dark receivables</p>
              <p className={`mt-1 font-serif text-4xl ${c.darkPrincipal > 0n ? "text-danger" : "text-ink"}`}>{formatPct(c.darkRatio, 0)}</p>
              <p className="mt-1 text-xs leading-snug text-muted">No heartbeat for 24 h and payment late; {formatUsdc(c.darkPrincipal)} USDC</p>
            </div>
          </div>

          <div className="mt-6">
            <p className="text-sm font-medium text-ink">Lock level by principal</p>
            <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-sunken">
              {c.levels.map((l) =>
                l.principal > 0n ? (
                  <div
                    key={l.level}
                    className="bar-grow transition-[width] duration-700"
                    style={{ width: `${(toNum(l.principal) / toNum(c.outstanding)) * 100}%`, background: LEVEL_COLORS[l.level] }}
                    title={`${LEVEL_NAMES[l.level]}: ${formatUsdc(l.principal)} USDC`}
                  />
                ) : null,
              )}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {c.levels.map((l) => (
                <li key={l.level} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-ink-2">
                    <span className="size-2 rounded-full" style={{ background: LEVEL_COLORS[l.level] }} aria-hidden />
                    {l.level} {LEVEL_NAMES[l.level]}
                  </span>
                  <span className="text-muted">{l.count}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      <p className="mt-5 border-t border-line pt-3 text-xs leading-relaxed text-muted">
        Heartbeats are P-256 signatures from the phone&apos;s secure hardware, verified on chain by the Avalanche precompile at 0x0100.
        Lock levels come from{" "}
        <ExtLink href={explorerFor(contracts.lockRegistry).address(contracts.lockRegistry)}>LockRegistry.lockLevel</ExtLink>.{" "}
        {eventsReady
          ? "Last heartbeat per device joined from Heartbeat events."
          : eventsFailed
            ? "Event index unavailable; last heartbeat read from HeartbeatHub.status, which only a verified heartbeat writes."
            : "Indexing Heartbeat events…"}{" "}
        Device data is kept apart from repayment metrics, as PERFORM 2026 requires.
      </p>
      <Link href="/devices" className="mt-3 inline-block text-sm font-semibold text-accent underline-offset-2 hover:underline">
        See every device and its heartbeat transactions
      </Link>
    </Panel>
  );
}

function RepaymentPanel({ snapshot: s, repayment: r, eventsLoading }: { snapshot?: PoolSnapshot; repayment: RepaymentMetrics | null; eventsLoading: boolean }) {
  return (
    <Panel
      title="Repayment, from payment events only"
      aside={<BlockStamp block={s?.blockNumber} contract={contracts.pool} contractLabel="LockstepPool" />}
    >
      {!r || !s ? (
        <Skeleton className="h-24 w-full" />
      ) : s.loans.length === 0 ? (
        <EmptyState title="No loans originated yet.">Repayment rates need at least one loan with an instalment due.</EmptyState>
      ) : (
        <>
          <p className="mb-5 flex flex-wrap items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-ink-2">
            <MockBadge title="Demo time scale: 1 day = 30 s, a contract parameter of the DEMO lock profile." />
            Demo loans run on a 30-second instalment clock, so an unpaid demo loan is late within minutes. These rates describe the demo
            book, not a forecast.
          </p>
          <dl className="grid grid-cols-2 gap-6 md:grid-cols-4">
            <Metric label="Repayment rate, plan vs paid" value={formatPct(r.rrPlanVsPaid)} note={r.planned === 0n ? "No instalment due yet" : `${formatUsdc(r.paid)} paid of ${formatUsdc(r.planned)} USDC due`} />
            <Metric label="RAR30" value={formatPct(r.rar30)} note={`${formatUsdc(r.rar30Principal)} USDC more than 30 days past paidUntil`} />
            <Metric label="Late at all (PAR>0)" value={formatPct(r.parAny)} note={`${formatUsdc(r.parAnyPrincipal)} USDC past paidUntil`} />
            <Metric
              label="Payments recorded"
              value={r.paymentCount !== null ? formatInt(r.paymentCount) : "–"}
              note={r.paymentCount !== null ? "InstallmentPaid events" : eventsLoading ? "Indexing events…" : "Event index unavailable"}
            />
          </dl>
          <p className="mt-5 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            Metrics follow the GOGLA PAYGo PERFORM 2026 definitions and never use lock data. Paid ={" "}
            the pool&apos;s paidTotal per loan; due = instalments
            whose date has passed at the block time. Demo loans use 30-second instalments; RAR30 counts real days, so a demo loan
            that is minutes late shows in PAR&gt;0 but not in RAR30. <MockBadge title="Demo time scale: 1 day = 30 s, a contract parameter of the DEMO lock profile." />
          </p>
        </>
      )}
    </Panel>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-serif text-3xl text-ink">{value}</dd>
      <dd className="mt-1 text-xs leading-snug text-muted">{note}</dd>
    </div>
  );
}
