import type { Hash, Hex } from "viem";
import type { HeartbeatEvent, PaymentEvent } from "./events";
import { STATUS_ACTIVE, STATUS_DEFAULTED, type PoolLoan, type PoolSnapshot } from "./snapshot";

export const DAY = 86_400;
/** A device is "fresh" if it sent an accepted heartbeat within this window. */
export const FRESH_WINDOW = DAY;
export const SUBORDINATION_FLOOR = 0.2;

const ratio = (num: bigint, den: bigint): number | null => (den === 0n ? null : Number((num * 1_000_000n) / den) / 1_000_000);

export const isInNav = (l: PoolLoan) => l.status === STATUS_ACTIVE || l.status === STATUS_DEFAULTED;

export interface LastHeartbeat {
  timestamp: number;
  seq: bigint;
  tx?: Hash;
}

/**
 * Latest accepted heartbeat per device at the snapshot block.
 * From `Heartbeat` events when the event index is available; otherwise from `HeartbeatHub.status`,
 * whose `lastSeen` is written only by the same P-256-verified heartbeat call.
 */
export function lastHeartbeats(snapshot: PoolSnapshot, events: HeartbeatEvent[] | null): Map<string, LastHeartbeat> {
  const out = new Map<string, LastHeartbeat>();
  if (events) {
    for (const e of events) {
      if (e.blockNumber > snapshot.blockNumber) continue;
      out.set(e.deviceId.toLowerCase(), { timestamp: e.timestamp, seq: e.seq, tx: e.transactionHash });
    }
    return out;
  }
  for (const l of snapshot.loans) {
    if (l.heartbeat.lastSeen) out.set(l.deviceId.toLowerCase(), { timestamp: l.heartbeat.lastSeen, seq: l.heartbeat.lastSeq });
  }
  return out;
}

export interface CollateralMetrics {
  outstanding: bigint;
  activeCount: number;
  freshPrincipal: bigint;
  freshRatio: number | null;
  darkPrincipal: bigint;
  darkRatio: number | null;
  levels: { level: number; count: number; principal: bigint }[];
}

/**
 * Fresh collateral = principal of in-NAV loans whose device heartbeat is ≤ 24 h old ÷ outstanding principal.
 * Dark receivables (DaR-1d) = principal of loans with no heartbeat for > 24 h AND past paidUntil ÷ outstanding.
 */
export function collateralMetrics(snapshot: PoolSnapshot, beats: Map<string, LastHeartbeat>): CollateralMetrics {
  const t = snapshot.timestamp;
  const active = snapshot.loans.filter(isInNav);
  let outstanding = 0n;
  let freshPrincipal = 0n;
  let darkPrincipal = 0n;
  const levels = [0, 1, 2, 3].map((level) => ({ level, count: 0, principal: 0n }));
  for (const l of active) {
    outstanding += l.principal;
    const hb = beats.get(l.deviceId.toLowerCase());
    const fresh = !!hb && t - hb.timestamp <= FRESH_WINDOW;
    if (fresh) freshPrincipal += l.principal;
    if (!fresh && t > l.paidUntil) darkPrincipal += l.principal;
    const bucket = levels[l.lockLevel];
    if (bucket) {
      bucket.count += 1;
      bucket.principal += l.principal;
    }
  }
  return {
    outstanding,
    activeCount: active.length,
    freshPrincipal,
    freshRatio: ratio(freshPrincipal, outstanding),
    darkPrincipal,
    darkRatio: ratio(darkPrincipal, outstanding),
    levels,
  };
}

/** Instalments contractually due by time t (first instalment is due one period after start). */
export function plannedDue(l: PoolLoan, t: number): bigint {
  if (l.period === 0 || t <= l.start) return 0n;
  const n = Math.min(Math.floor((t - l.start) / l.period), l.instalments);
  return l.instalment * BigInt(n);
}

export interface RepaymentMetrics {
  source: "payment-events" | "paidTotal";
  paymentCount: number;
  paid: bigint;
  planned: bigint;
  /** GOGLA-style repayment rate, plan vs paid (cumulative paid ÷ cumulative due). */
  rrPlanVsPaid: number | null;
  /** Share of outstanding principal more than 30 days past paidUntil. */
  rar30: number | null;
  rar30Principal: bigint;
  /** Share of outstanding principal past paidUntil at all. */
  parAny: number | null;
  parAnyPrincipal: bigint;
}

/**
 * Repayment metrics use payment data only (PERFORM 2026 forbids substituting lock data).
 * Paid amounts come from `InstallmentPaid` events; if the event index is unavailable they fall back
 * to the pool's `paidTotal`, which the same repay() call increments, and the source says so.
 */
export function repaymentMetrics(snapshot: PoolSnapshot, payments: PaymentEvent[] | null): RepaymentMetrics {
  const t = snapshot.timestamp;
  const paidByLoan = new Map<bigint, bigint>();
  let paymentCount = 0;
  if (payments) {
    for (const p of payments) {
      if (p.blockNumber > snapshot.blockNumber) continue;
      paymentCount += 1;
      paidByLoan.set(p.loanId, (paidByLoan.get(p.loanId) ?? 0n) + p.interest + p.principal);
    }
  }
  let paid = 0n;
  let planned = 0n;
  let outstanding = 0n;
  let rar30Principal = 0n;
  let parAnyPrincipal = 0n;
  for (const l of snapshot.loans) {
    planned += plannedDue(l, t);
    paid += payments ? (paidByLoan.get(l.id) ?? 0n) : l.paidTotal;
    if (!isInNav(l)) continue;
    outstanding += l.principal;
    const late = t - l.paidUntil;
    if (late > 0) parAnyPrincipal += l.principal;
    if (late > 30 * DAY) rar30Principal += l.principal;
  }
  return {
    source: payments ? "payment-events" : "paidTotal",
    paymentCount,
    paid,
    planned,
    rrPlanVsPaid: ratio(paid, planned),
    rar30: ratio(rar30Principal, outstanding),
    rar30Principal,
    parAny: ratio(parAnyPrincipal, outstanding),
    parAnyPrincipal,
  };
}

export interface StressInput {
  poolValue: number;
  juniorValue: number;
  defaultRate: number;
  /** Share of a defaulted loan's principal still outstanding at default (brief: 50%). */
  outstandingAtDefault: number;
  /** Recovery from repossessed device resale (brief: 30%; a mocked assumption). */
  recovery: number;
}

export interface StressResult {
  loss: number;
  juniorLoss: number;
  seniorLoss: number;
  juniorLossPct: number;
  seniorLossPct: number;
  /** Default rate at which the senior tranche starts losing money. */
  seniorBreakeven: number | null;
}

/** loss = pool × default × outstandingAtDefault × (1 − recovery); junior absorbs first. */
export function stressTest(i: StressInput): StressResult {
  const senior = Math.max(0, i.poolValue - i.juniorValue);
  const severity = i.outstandingAtDefault * (1 - i.recovery);
  const loss = i.poolValue * i.defaultRate * severity;
  const juniorLoss = Math.min(loss, i.juniorValue);
  const seniorLoss = Math.min(Math.max(0, loss - i.juniorValue), senior);
  const breakeven = i.poolValue > 0 && severity > 0 ? i.juniorValue / (i.poolValue * severity) : null;
  return {
    loss,
    juniorLoss,
    seniorLoss,
    juniorLossPct: i.juniorValue > 0 ? juniorLoss / i.juniorValue : 0,
    seniorLossPct: senior > 0 ? seniorLoss / senior : 0,
    seniorBreakeven: breakeven,
  };
}

export const shortDevice = (id: Hex) => `${id.slice(0, 8)}…${id.slice(-4)}`;
