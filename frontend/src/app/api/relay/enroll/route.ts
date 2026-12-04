import { concat, keccak256, toHex } from "viem";
import { deviceRegistryAbi } from "@/abi/DeviceRegistry";
import { contracts } from "@/config/contracts";
import { authorised, failure, isBytes32, json, readBody, relayerClients, withNonceRetry } from "@/lib/server/relayer";

export const runtime = "nodejs";

/**
 * POST /api/relay/enroll {deviceId, pubX, pubY, attestationChain: string[]} -> {txHash}
 * deviceId must equal keccak256(pubX || pubY), so a caller cannot claim someone else's id.
 */
export async function POST(req: Request) {
  if (!authorised(req)) return json({ error: "missing or wrong relay token" }, 401);
  const body = await readBody(req);
  if (!body) return json({ error: "expected a JSON object" }, 400);
  const { deviceId, pubX, pubY, attestationChain } = body;
  if (!isBytes32(deviceId) || !isBytes32(pubX) || !isBytes32(pubY)) {
    return json({ error: "deviceId, pubX and pubY must be 0x-prefixed 32-byte hex" }, 400);
  }
  if (keccak256(concat([pubX, pubY])).toLowerCase() !== deviceId.toLowerCase()) {
    return json({ error: "deviceId must equal keccak256(pubX || pubY)" }, 400);
  }
  const chain = Array.isArray(attestationChain) ? attestationChain.filter((c) => typeof c === "string") : [];
  // MOCK: the attestation chain is hashed and recorded, not validated against Google's root.
  const attestationHash = keccak256(toHex(chain.join(".") || "no-attestation"));
  try {
    const { account, publicClient, walletClient } = relayerClients();
    const { request } = await publicClient.simulateContract({
      account,
      address: contracts.deviceRegistry,
      abi: deviceRegistryAbi,
      functionName: "enroll",
      args: [deviceId, pubX, pubY, attestationHash],
    });
    const txHash = await withNonceRetry(() => walletClient.writeContract(request));
    return json({ txHash, attestationHash, attestationValidated: false });
  } catch (e) {
    return failure(e);
  }
}
