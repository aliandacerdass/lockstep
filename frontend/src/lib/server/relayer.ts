import "server-only";
import { createPublicClient, createWalletClient, http, isHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { fuji, RPC_URL } from "@/config/chain";

/**
 * Relayer for the phone. Android Keystore can only sign P-256, not secp256k1, so the phone
 * signs heartbeats with its hardware key and this route wraps them into transactions.
 * The relayer cannot forge a heartbeat: HeartbeatHub verifies the device's P-256 signature
 * onchain. Enrollment needs the relayer's ENROLLER_ROLE (key attestation is checked
 * off-chain in production; in this demo the attestation chain is hashed, not validated: MOCK).
 */
export function relayerClients() {
  const pk = process.env.RELAYER_PRIVATE_KEY;
  if (!pk || !isHex(pk) || pk.length !== 66) throw new Error("RELAYER_PRIVATE_KEY is not configured");
  const account = privateKeyToAccount(pk as Hex);
  const transport = http(process.env.RELAYER_RPC_URL || RPC_URL);
  return {
    account,
    publicClient: createPublicClient({ chain: fuji, transport }),
    walletClient: createWalletClient({ account, chain: fuji, transport }),
  };
}

export const isBytes32 = (v: unknown): v is Hex => typeof v === "string" && isHex(v) && v.length === 66;

export function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type" },
  });
}

export function errorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return (m.split("\n")[0] ?? m).slice(0, 300);
}
