import type { Hex } from "viem";
import { heartbeatHubAbi } from "@/abi/HeartbeatHub";
import { lockRegistryAbi } from "@/abi/LockRegistry";
import { lockstepPoolAbi } from "@/abi/LockstepPool";
import { contracts } from "@/config/contracts";
import { deviceClient, publicClient, readPoint } from "./client";

export const LOAN_STATUS = ["None", "Active", "Defaulted", "Closed", "Written off"] as const;
export const STATUS_ACTIVE = 1;
export const STATUS_DEFAULTED = 2;
export const STATUS_CLOSED = 3;

export interface PoolLoan {
  id: bigint;
  borrower: Hex;
  start: number;
  profile: number;
  status: number;
  period: number;
  instalments: number;
  paidUntil: number;
  principal: bigint;
  totalInterest: bigint;
  interestPaid: bigint;
  instalment: bigint;
  paidTotal: bigint;
  deviceId: Hex;
  /** LockRegistry.lockLevel(id) at the snapshot block. */
  lockLevel: number;
  /** HeartbeatHub.status(deviceId) at the snapshot block. */
  heartbeat: { lastSeq: bigint; lastSeen: number; lastState: number; lastAppliedLevel: number };
}

export interface PoolSnapshot {
  /** Money-chain block every pool number is read at. */
  blockNumber: bigint;
  /** Device-chain block the lock levels and heartbeats are read at (the same block on one chain). */
  deviceBlock: bigint;
  /** Money-chain block time: every time-based metric and the lock rule use this, not the browser clock. */
  timestamp: number;
  cash: bigint;
  nav: bigint;
  poolValue: bigint;
  seniorValue: bigint;
  juniorValue: bigint;
  seniorClaim: bigint;
  feesOwed: bigint;
  maxSeniorDeposit: bigint;
  seniorAprBps: bigint;
  lgdBps: bigint;
  activeLoanIds: bigint[];
  loans: PoolLoan[];
}

const MAX_LOANS = 200n;
const pool = { address: contracts.pool, abi: lockstepPoolAbi } as const;

/**
 * Read the whole pool state at one block. Every read is pinned to the same block number, so the
 * "computed at block N" stamp is literally true for every metric derived from it.
 */
export async function fetchPoolSnapshot(): Promise<PoolSnapshot> {
  // Two blocks behind head: load-balanced public RPC nodes may not all have the newest block yet.
  const { blockNumber, timestamp, deviceBlock } = await readPoint();

  const [cash, nav, poolValue, seniorValue, juniorValue, seniorClaim, feesOwed, maxSeniorDeposit, seniorAprBps, lgdBps, activeLoanIds, nextLoanId] =
    await publicClient.multicall({
      allowFailure: false,
      blockNumber,
      contracts: [
        { ...pool, functionName: "cash" },
        { ...pool, functionName: "nav" },
        { ...pool, functionName: "poolValue" },
        { ...pool, functionName: "seniorValue" },
        { ...pool, functionName: "juniorValue" },
        { ...pool, functionName: "seniorClaim" },
        { ...pool, functionName: "feesOwed" },
        { ...pool, functionName: "maxSeniorDeposit" },
        { ...pool, functionName: "seniorAprBps" },
        { ...pool, functionName: "lgdBps" },
        { ...pool, functionName: "activeLoans" },
        { ...pool, functionName: "nextLoanId" },
      ],
    });

  const count = nextLoanId - 1n > MAX_LOANS ? MAX_LOANS : nextLoanId - 1n;
  const ids = Array.from({ length: Number(count) }, (_, i) => BigInt(i + 1));

  const loanRecords = await publicClient.multicall({
    allowFailure: false,
    blockNumber,
    contracts: ids.map((id) => ({ ...pool, functionName: "getLoan" as const, args: [id] as const })),
  });
  // The lock rule is evaluated at the money-chain block time: an idle L1 has no fresh block time.
  const levels = await deviceClient.multicall({
    allowFailure: false,
    blockNumber: deviceBlock,
    contracts: ids.map((id) => ({
      address: contracts.lockRegistry,
      abi: lockRegistryAbi,
      functionName: "lockLevelAt" as const,
      args: [id, timestamp] as const,
    })),
  });
  const statuses = await deviceClient.multicall({
    allowFailure: false,
    blockNumber: deviceBlock,
    contracts: loanRecords.map((l) => ({
      address: contracts.heartbeatHub,
      abi: heartbeatHubAbi,
      functionName: "status" as const,
      args: [l.deviceId] as const,
    })),
  });

  const loans: PoolLoan[] = loanRecords.map((l, i) => {
    const [lastSeq, lastSeen, , lastState, lastAppliedLevel] = statuses[i] ?? [0n, 0n, 0n, 0, 0];
    return {
      id: ids[i] ?? 0n,
      borrower: l.borrower,
      start: Number(l.start),
      profile: l.profile,
      status: l.status,
      period: Number(l.period),
      instalments: l.instalments,
      paidUntil: Number(l.paidUntil),
      principal: l.principal,
      totalInterest: l.totalInterest,
      interestPaid: l.interestPaid,
      instalment: l.instalment,
      paidTotal: l.paidTotal,
      deviceId: l.deviceId,
      lockLevel: levels[i] ?? 0,
      heartbeat: { lastSeq, lastSeen: Number(lastSeen), lastState, lastAppliedLevel },
    };
  });

  return {
    blockNumber,
    deviceBlock,
    timestamp: Number(timestamp),
    cash,
    nav,
    poolValue,
    seniorValue,
    juniorValue,
    seniorClaim,
    feesOwed,
    maxSeniorDeposit,
    seniorAprBps,
    lgdBps,
    activeLoanIds: [...activeLoanIds],
    loans,
  };
}
