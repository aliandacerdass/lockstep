import { concat, decodeFunctionData, sha256, type Hash, type Hex } from "viem";
import { deviceRegistryAbi } from "@/abi/DeviceRegistry";
import { heartbeatHubAbi } from "@/abi/HeartbeatHub";
import { contracts } from "@/config/contracts";
import { deviceClient } from "./client";

/** Avalanche's P-256 signature precompile (ACP-204). */
export const P256_PRECOMPILE = "0x0000000000000000000000000000000000000100" as const;

export interface HeartbeatCheck {
  tx: Hash;
  digest: Hex;
  r: Hex;
  s: Hex;
  pubX: Hex;
  pubY: Hex;
  /** Raw return data of the precompile: 32 bytes ending in 01 when the signature is valid. */
  result: Hex;
  valid: boolean;
  gas: bigint;
}

/**
 * Re-checks a recorded heartbeat in the browser, without trusting LOCKSTEP's contracts: rebuild the
 * exact signed bytes from the transaction's calldata, hash them with SHA-256 as Android's
 * SHA256withECDSA does, and ask the precompile directly whether the device key signed them.
 */
export async function verifyHeartbeat(tx: Hash, loanId: bigint): Promise<HeartbeatCheck> {
  const t = await deviceClient.getTransaction({ hash: tx });
  const { args } = decodeFunctionData({ abi: heartbeatHubAbi, data: t.input });
  const [deviceId, seq, anchor, state, r, s] = args as readonly [Hex, bigint, bigint, number, Hex, Hex];

  const [typehash, key, anchorBlock] = await Promise.all([
    deviceClient.readContract({ address: contracts.heartbeatHub, abi: heartbeatHubAbi, functionName: "HB_TYPEHASH" }),
    deviceClient.readContract({ address: contracts.deviceRegistry, abi: deviceRegistryAbi, functionName: "keyOf", args: [deviceId] }),
    deviceClient.getBlock({ blockNumber: anchor }),
  ]);
  const [pubX, pubY] = key;
  const payload = await deviceClient.readContract({
    address: contracts.heartbeatHub,
    abi: heartbeatHubAbi,
    functionName: "payload",
    args: [typehash, deviceId, loanId, seq, anchorBlock.hash as Hex, state],
  });
  const digest = sha256(payload);
  const data = concat([digest, r, s, pubX, pubY]);
  const [{ data: result = "0x" }, gas] = await Promise.all([
    deviceClient.call({ to: P256_PRECOMPILE, data }),
    deviceClient.estimateGas({ to: P256_PRECOMPILE, data }),
  ]);
  return { tx, digest, r, s, pubX, pubY, result, valid: BigInt(result === "0x" ? 0 : result) === 1n, gas };
}
