import "server-only";
import { BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, http, isHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { chains } from "@/config/chain";

/**
 * Relayer for the phone, on the device chain. Android Keystore can only sign P-256, not secp256k1,
 * so the phone signs heartbeats with its hardware key and this route wraps them into transactions.
 * The relayer cannot forge a heartbeat: HeartbeatHub verifies the device's P-256 signature
 * onchain. Enrollment needs the relayer's ENROLLER_ROLE (key attestation is checked
 * off-chain in production; in this demo the attestation chain is hashed, not validated: MOCK).
 */
export function relayerClients() {
  const pk = process.env.RELAYER_PRIVATE_KEY;
  if (!pk || !isHex(pk) || pk.length !== 66) throw new Error("RELAYER_PRIVATE_KEY is not configured");
  const account = privateKeyToAccount(pk as Hex);
  const { chain, rpcUrl } = chains.device;
  const transport = http(process.env.RELAYER_RPC_URL || rpcUrl);
  return {
    account,
    publicClient: createPublicClient({ chain, transport }),
    walletClient: createWalletClient({ account, chain, transport }),
  };
}

export const isBytes32 = (v: unknown): v is Hex => typeof v === "string" && isHex(v) && v.length === 66;

export const json = (body: unknown, status = 200) => Response.json(body, { status });

/**
 * Shared-secret gate. The contracts stop forged signatures, but not a stranger spending the
 * relayer's ENROLLER_ROLE and gas, so the phone app sends `Authorization: Bearer <RELAY_TOKEN>`.
 * Without RELAY_TOKEN the relayer is open (local development).
 */
export function authorised(req: Request): boolean {
  const token = process.env.RELAY_TOKEN;
  return !token || req.headers.get("authorization") === `Bearer ${token}`;
}

/** The request body as an object, or null when it is not a JSON object. */
export async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json();
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Runs `send`, once more if two requests raced for the same account nonce. */
export async function withNonceRetry<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (e) {
    if (e instanceof Error && /nonce|replacement transaction/i.test(e.message)) return send();
    throw e;
  }
}

/**
 * 422 with the contract's custom error name (BadSignature, SeqNotIncreasing, StaleAnchor, …) when
 * the call reverted, so the phone can tell them apart; 503 for configuration and RPC failures.
 */
export function failure(e: unknown): Response {
  if (e instanceof BaseError) {
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName ?? revert.reason ?? "unknown reason";
      return json({ error: `contract reverted: ${name}`, revert: name }, 422);
    }
  }
  const m = e instanceof Error ? e.message : String(e);
  return json({ error: (m.split("\n")[0] ?? m).slice(0, 300) }, 503);
}
