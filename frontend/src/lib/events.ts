import type { Abi, Address, Hash, Hex } from "viem";
import { deviceRegistryAbi } from "@/abi/DeviceRegistry";
import { heartbeatHubAbi } from "@/abi/HeartbeatHub";
import { lockRegistryAbi } from "@/abi/LockRegistry";
import { lockstepPoolAbi } from "@/abi/LockstepPool";
import type { ChainKey } from "@/config/chain";
import { chainOf, contracts } from "@/config/contracts";
import { decodeLogs, getContractLogs, type DecodedEvent, type LogSource } from "./logs";

interface EventMeta {
  blockNumber: bigint;
  transactionHash: Hash;
  timestamp: number;
}

export interface PaymentEvent extends EventMeta {
  loanId: bigint;
  payer: Address;
  interest: bigint;
  principal: bigint;
  paidUntil: number;
}
export interface OriginationEvent extends EventMeta {
  loanId: bigint;
  deviceId: Hex;
  principal: bigint;
  profile: number;
}
export interface HeartbeatEvent extends EventMeta {
  deviceId: Hex;
  loanId: bigint;
  seq: bigint;
  state: number;
}
export interface LockReceiptEvent extends EventMeta {
  deviceId: Hex;
  loanId: bigint;
  seq: bigint;
  appliedLevel: number;
}
export interface EnrollmentEvent extends EventMeta {
  deviceId: Hex;
}
export interface UnlockEvent extends EventMeta {
  loanId: bigint;
  paidUntil: number;
}
export interface LateUnlockEvent extends EventMeta {
  loanId: bigint;
  delay: bigint;
}

export interface EventIndex {
  /** Last indexed block per chain. */
  toBlock: Record<ChainKey, bigint>;
  source: LogSource;
  payments: PaymentEvent[];
  originations: OriginationEvent[];
  heartbeats: HeartbeatEvent[];
  receipts: LockReceiptEvent[];
  enrollments: EnrollmentEvent[];
  unlocks: UnlockEvent[];
  lateUnlocks: LateUnlockEvent[];
}

const meta = (e: DecodedEvent): EventMeta => ({
  blockNumber: e.blockNumber,
  transactionHash: e.transactionHash,
  timestamp: e.timestamp,
});

async function decoded(address: Address, abi: Abi, toBlock: Record<ChainKey, bigint>) {
  const chain = chainOf(address);
  const { logs, source } = await getContractLogs(chain, address, toBlock[chain]);
  return { events: decodeLogs(abi, logs), source };
}

/** Index every LOCKSTEP event the UI uses, from each chain's deploy block to `toBlock`. */
export async function fetchEventIndex(toBlock: Record<ChainKey, bigint>): Promise<EventIndex> {
  const [pool, hub, locks, devices] = await Promise.all([
    decoded(contracts.pool, lockstepPoolAbi as Abi, toBlock),
    decoded(contracts.heartbeatHub, heartbeatHubAbi as Abi, toBlock),
    decoded(contracts.lockRegistry, lockRegistryAbi as Abi, toBlock),
    decoded(contracts.deviceRegistry, deviceRegistryAbi as Abi, toBlock),
  ]);
  const of = (list: DecodedEvent[], name: string) => list.filter((e) => e.eventName === name);

  return {
    toBlock,
    source: [pool, hub, locks, devices].some((x) => x.source === "rpc") ? "rpc" : "log-api",
    payments: of(pool.events, "InstallmentPaid").map((e) => ({
      ...meta(e),
      loanId: e.args.loanId as bigint,
      payer: e.args.payer as Address,
      interest: e.args.interest as bigint,
      principal: e.args.principal as bigint,
      paidUntil: Number(e.args.paidUntil as bigint),
    })),
    originations: of(pool.events, "LoanOriginated").map((e) => ({
      ...meta(e),
      loanId: e.args.loanId as bigint,
      deviceId: e.args.deviceId as Hex,
      principal: e.args.principal as bigint,
      profile: Number(e.args.profile),
    })),
    heartbeats: of(hub.events, "Heartbeat").map((e) => ({
      ...meta(e),
      deviceId: e.args.deviceId as Hex,
      loanId: e.args.loanId as bigint,
      seq: e.args.seq as bigint,
      state: Number(e.args.state),
    })),
    receipts: of(hub.events, "LockReceipt").map((e) => ({
      ...meta(e),
      deviceId: e.args.deviceId as Hex,
      loanId: e.args.loanId as bigint,
      seq: e.args.seq as bigint,
      appliedLevel: Number(e.args.appliedLevel),
    })),
    enrollments: of(devices.events, "DeviceEnrolled").map((e) => ({ ...meta(e), deviceId: e.args.deviceId as Hex })),
    unlocks: of(locks.events, "Unlocked").map((e) => ({
      ...meta(e),
      loanId: e.args.loanId as bigint,
      paidUntil: Number(e.args.paidUntil as bigint),
    })),
    lateUnlocks: of(locks.events, "LateUnlock").map((e) => ({
      ...meta(e),
      loanId: e.args.loanId as bigint,
      delay: e.args.delay as bigint,
    })),
  };
}
