import { createPublicClient, http, type PublicClient } from "viem";
import { chains, SINGLE_CHAIN, type ChainKey } from "@/config/chain";

const reader = (key: ChainKey): PublicClient =>
  createPublicClient({
    chain: chains[key].chain,
    transport: http(chains[key].rpcUrl, { batch: { wait: 16 }, retryCount: 2, timeout: 20_000 }),
    batch: { multicall: true },
  });

/**
 * eth_getLogs clients without JSON-RPC batching: the public Fuji RPC caps the block range per
 * batch (not per call) at 100 blocks, so batched log queries always fail.
 */
const logReader = (key: ChainKey): PublicClient =>
  createPublicClient({ chain: chains[key].chain, transport: http(chains[key].rpcUrl, { retryCount: 2, timeout: 20_000 }) });

/** Read-only client of the money chain. Reads never depend on the connected wallet's network. */
export const publicClient = reader("money");
/** Read-only client of the device chain (the same client while the device contracts are on the money chain). */
export const deviceClient = SINGLE_CHAIN ? publicClient : reader("device");

export const clients: Record<ChainKey, PublicClient> = { money: publicClient, device: deviceClient };

const moneyLogs = logReader("money");
export const logClients: Record<ChainKey, PublicClient> = { money: moneyLogs, device: SINGLE_CHAIN ? moneyLogs : logReader("device") };

/**
 * Latest money-chain block and, for device-chain reads, the block to pin to. On one chain both
 * are the same block, so every number on a page is computed at one block. On two chains the device
 * chain is read at its head; time-based rules still use the money-chain block time (`timestamp`).
 */
export async function readPoint(lag = 2n) {
  const blockNumber = (await publicClient.getBlockNumber()) - lag;
  const block = await publicClient.getBlock({ blockNumber });
  const deviceBlock = SINGLE_CHAIN ? blockNumber : await deviceClient.getBlockNumber();
  return { blockNumber, timestamp: block.timestamp, deviceBlock };
}
