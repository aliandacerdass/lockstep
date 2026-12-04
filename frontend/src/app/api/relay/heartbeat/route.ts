import { deviceRegistryAbi } from "@/abi/DeviceRegistry";
import { heartbeatHubAbi } from "@/abi/HeartbeatHub";
import { contracts } from "@/config/contracts";
import { authorised, failure, isBytes32, json, readBody, relayerClients, withNonceRetry } from "@/lib/server/relayer";

export const runtime = "nodejs";

/** One relayed heartbeat per device per this many seconds (the phone sends one every 30 s at most). */
const MIN_INTERVAL_SEC = 10;

const toUint = (v: unknown): bigint | null => {
  try {
    if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
    if (typeof v === "string" && /^(0x[0-9a-fA-F]+|[0-9]+)$/.test(v)) return BigInt(v);
  } catch {}
  return null;
};

/**
 * POST /api/relay/heartbeat {deviceId, loanId, seq, anchor, state, r, s} -> {txHash}
 * Only devices that back a loan are relayed, at most one heartbeat per MIN_INTERVAL_SEC (both read
 * from chain state, so no server-side storage is needed). The transaction is simulated first, so an
 * invalid P-256 signature, a reused seq or a stale anchor is rejected without spending gas.
 * `loanId` is accepted for logging; the contract reads the device's loan itself.
 */
export async function POST(req: Request) {
  if (!authorised(req)) return json({ error: "missing or wrong relay token" }, 401);
  const b = await readBody(req);
  if (!b) return json({ error: "expected a JSON object" }, 400);
  const seq = toUint(b.seq);
  const anchor = toUint(b.anchor);
  const state = toUint(b.state);
  const { deviceId, r, s } = b;
  if (!isBytes32(deviceId) || !isBytes32(r) || !isBytes32(s) || seq === null || anchor === null || state === null || state > 255n) {
    return json({ error: "expected deviceId, r, s (bytes32 hex) and numeric seq, anchor, state" }, 400);
  }
  try {
    const { account, publicClient, walletClient } = relayerClients();
    const [key, status] = await Promise.all([
      publicClient.readContract({ address: contracts.deviceRegistry, abi: deviceRegistryAbi, functionName: "keyOf", args: [deviceId] }),
      publicClient.readContract({ address: contracts.heartbeatHub, abi: heartbeatHubAbi, functionName: "status", args: [deviceId] }),
    ]);
    const [, , active, loanId] = key;
    if (!active || loanId === 0n) return json({ error: "device is not enrolled or backs no open loan" }, 409);
    const lastSeen = Number(status[1]);
    if (Date.now() / 1000 - lastSeen < MIN_INTERVAL_SEC) return json({ error: "heartbeat sent too soon after the last one" }, 429);

    const { request } = await publicClient.simulateContract({
      account,
      address: contracts.heartbeatHub,
      abi: heartbeatHubAbi,
      functionName: "heartbeat",
      args: [deviceId, seq, anchor, Number(state), r, s],
    });
    const txHash = await withNonceRetry(() => walletClient.writeContract(request));
    return json({ txHash });
  } catch (e) {
    return failure(e);
  }
}
