import { defineChain, type Chain } from "viem";
import deployment from "./fuji.json";

/**
 * LOCKSTEP runs on two chains:
 *  - money:  Avalanche C-Chain (pool, vaults, registries, USDC). Wallet transactions happen here.
 *  - device: the device chain (DeviceRegistry, HeartbeatHub, LockRegistry): our own Avalanche L1,
 *            or the C-Chain itself while the L1 is not used (both entries are then identical).
 * Everything chain-specific (RPC, explorer, log API, deploy block) comes from `fuji.json`.
 */
export type ChainKey = "money" | "device";

export interface ChainInfo {
  key: ChainKey;
  chain: Chain;
  rpcUrl: string;
  /** Etherscan-compatible log API (CORS-enabled); `null` = read logs from the RPC only. */
  logsApi: string | null;
  /** First block with LOCKSTEP contracts on this chain; event indexing starts here. */
  deployBlock: bigint;
  explorer: { address: (a: string) => string; tx: (h: string) => string; block: (n: bigint | number) => string };
}

function envBigInt(value: string | undefined, fallback: bigint): bigint {
  if (!value) return fallback;
  try {
    return BigInt(value);
  } catch {
    return fallback;
  }
}

function build(key: ChainKey, env: { rpcUrl?: string; logsApi?: string; deployBlock?: string }): ChainInfo {
  const c = deployment.chains[key] as { chainId: number; name: string; rpcUrl: string; explorer: string; logsApi?: string | null; multicall3?: string; deploymentBlock: number };
  const rpcUrl = env.rpcUrl || c.rpcUrl;
  const logsApi = env.logsApi === "off" ? null : env.logsApi || c.logsApi || null;
  return {
    key,
    rpcUrl,
    logsApi,
    deployBlock: envBigInt(env.deployBlock, BigInt(c.deploymentBlock)),
    chain: defineChain({
      id: c.chainId,
      name: c.name,
      nativeCurrency: { name: "Gas token", symbol: c.chainId === 43113 ? "AVAX" : "STEP", decimals: 18 },
      rpcUrls: { default: { http: [rpcUrl] } },
      blockExplorers: { default: { name: "Explorer", url: c.explorer } },
      contracts: c.multicall3 ? { multicall3: { address: c.multicall3 as `0x${string}` } } : undefined,
      testnet: true,
    }),
    explorer: {
      address: (a) => `${c.explorer}/address/${a}`,
      tx: (h) => `${c.explorer}/tx/${h}`,
      block: (n) => `${c.explorer}/block/${n.toString()}`,
    },
  };
}

export const chains: Record<ChainKey, ChainInfo> = {
  money: build("money", {
    rpcUrl: process.env.NEXT_PUBLIC_RPC_URL,
    logsApi: process.env.NEXT_PUBLIC_LOGS_API,
    deployBlock: process.env.NEXT_PUBLIC_DEPLOY_BLOCK,
  }),
  device: build("device", {
    rpcUrl: process.env.NEXT_PUBLIC_DEVICE_RPC_URL,
    logsApi: process.env.NEXT_PUBLIC_DEVICE_LOGS_API,
    deployBlock: process.env.NEXT_PUBLIC_DEVICE_DEPLOY_BLOCK,
  }),
};

/** True while the device contracts live on the money chain (no L1): reads can share one block. */
export const SINGLE_CHAIN = chains.money.chain.id === chains.device.chain.id && chains.money.rpcUrl === chains.device.rpcUrl;

/** The chain the wallet transacts on. */
export const moneyChain = chains.money.chain;
/** Explorer of the money chain (see `explorerFor` in config/contracts for any LOCKSTEP address). */
export const explorer = chains.money.explorer;
