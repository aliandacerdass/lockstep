import { createPublicClient, http } from "viem";
import { fuji, RPC_URL } from "@/config/chain";

/** Read-only client pinned to Fuji. Reads never depend on the connected wallet's network. */
export const publicClient = createPublicClient({
  chain: fuji,
  transport: http(RPC_URL, { batch: { wait: 16 }, retryCount: 2, timeout: 20_000 }),
  batch: { multicall: true },
});

/**
 * eth_getLogs client without JSON-RPC batching: the public Fuji RPC caps the block range per
 * batch (not per call) at 100 blocks, so batched log queries always fail.
 */
export const logsClient = createPublicClient({
  chain: fuji,
  transport: http(RPC_URL, { retryCount: 2, timeout: 20_000 }),
});
