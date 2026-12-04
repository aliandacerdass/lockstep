import { avalancheFuji } from "viem/chains";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://api.avax-test.network/ext/bc/C/rpc";
export const EXPLORER = "https://testnet.snowtrace.io";

const logsApiEnv = process.env.NEXT_PUBLIC_LOGS_API;
/** Etherscan-compatible log API (CORS-enabled). `null` = read logs from the RPC only. */
export const LOGS_API: string | null =
  logsApiEnv === "off" ? null : logsApiEnv || "https://api.routescan.io/v2/network/testnet/evm/43113/etherscan/api";

export const fuji = {
  ...avalancheFuji,
  rpcUrls: { default: { http: [RPC_URL] } },
} as const;

export const explorer = {
  address: (a: string) => `${EXPLORER}/address/${a}`,
  tx: (h: string) => `${EXPLORER}/tx/${h}`,
  block: (n: bigint | number) => `${EXPLORER}/block/${n.toString()}`,
};
