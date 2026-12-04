import { heartbeatHubAbi } from "@/abi/HeartbeatHub";
import { contracts } from "@/config/contracts";
import { errorMessage, isBytes32, json, relayerClients } from "@/lib/server/relayer";

export const runtime = "nodejs";

export function OPTIONS() {
  return json({});
}

const toUint = (v: unknown): bigint | null => {
  try {
    if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
    if (typeof v === "string" && /^(0x[0-9a-fA-F]+|[0-9]+)$/.test(v)) return BigInt(v);
  } catch {}
  return null;
};

/**
 * POST /api/relay/heartbeat {deviceId, loanId, seq, anchor, state, r, s} -> {txHash}
 * The transaction is simulated first, so an invalid P-256 signature, a reused seq or a stale
 * anchor is rejected without spending gas. `loanId` is accepted for logging; the contract
 * reads the device's loan itself.
 */
export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const seq = toUint(b.seq);
  const anchor = toUint(b.anchor);
  const state = toUint(b.state);
  if (!isBytes32(b.deviceId) || !isBytes32(b.r) || !isBytes32(b.s) || seq === null || anchor === null || state === null || state > 255n) {
    return json({ error: "expected deviceId, r, s (bytes32 hex) and numeric seq, anchor, state" }, 400);
  }
  try {
    const { account, publicClient, walletClient } = relayerClients();
    const { request } = await publicClient.simulateContract({
      account,
      address: contracts.heartbeatHub,
      abi: heartbeatHubAbi,
      functionName: "heartbeat",
      args: [b.deviceId, seq, anchor, Number(state), b.r, b.s],
    });
    const txHash = await walletClient.writeContract(request);
    return json({ txHash });
  } catch (e) {
    return json({ error: errorMessage(e) }, 422);
  }
}
