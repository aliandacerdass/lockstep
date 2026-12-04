import { getAddress, type Address, type Hash } from "viem";
import deployment from "./fuji.json";

/**
 * Single source of contract addresses. `fuji.json` is a verbatim copy of
 * /deployments/fuji.json so the frontend builds standalone on Vercel.
 */
type ContractName =
  | "DeviceRegistry"
  | "HeartbeatHub"
  | "LockRegistry"
  | "InvestorRegistry"
  | "OriginatorRegistry"
  | "LockstepPool"
  | "LoanNFT"
  | "SeniorVault"
  | "JuniorVault"
  | "LocalNotifier";

export interface DeployedContract {
  name: ContractName;
  role: string;
  address: Address;
  deployTx: Hash;
}

const byName = new Map<string, DeployedContract>(
  deployment.contracts.map((c) => [
    c.name,
    { name: c.name as ContractName, role: c.role, address: getAddress(c.address), deployTx: c.deployTx as Hash },
  ]),
);

function addressOf(name: ContractName): Address {
  const c = byName.get(name);
  if (!c) throw new Error(`fuji.json is missing ${name}`);
  return c.address;
}

export const CHAIN_ID = deployment.chainId;

export const contracts = {
  usdc: getAddress(deployment.usdc),
  deviceRegistry: addressOf("DeviceRegistry"),
  heartbeatHub: addressOf("HeartbeatHub"),
  lockRegistry: addressOf("LockRegistry"),
  investorRegistry: addressOf("InvestorRegistry"),
  originatorRegistry: addressOf("OriginatorRegistry"),
  pool: addressOf("LockstepPool"),
  loanNft: addressOf("LoanNFT"),
  seniorVault: addressOf("SeniorVault"),
  juniorVault: addressOf("JuniorVault"),
  localNotifier: addressOf("LocalNotifier"),
} as const;

/** Organisers' test USDC faucet on Fuji: `claim()` sends test USDC once per 24 h. */
export const USDC_FAUCET: Address = getAddress(deployment.usdcFaucet);

export const deployedContracts: DeployedContract[] = [...byName.values()];
export const wiring = deployment.wiring as { what: string; txHash: Hash }[];
export const demoTransactions = deployment.demoTransactions as { what: string; txHash: Hash }[];

/** Block of the first LOCKSTEP deploy tx (`deploymentBlock` in fuji.json). Event indexing starts here. */
const DEFAULT_DEPLOY_BLOCK = BigInt(deployment.deploymentBlock);

function envBigInt(value: string | undefined, fallback: bigint): bigint {
  if (!value) return fallback;
  try {
    return BigInt(value);
  } catch {
    return fallback;
  }
}

export const DEPLOY_BLOCK = envBigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK, DEFAULT_DEPLOY_BLOCK);
export const LOG_CHUNK = envBigInt(process.env.NEXT_PUBLIC_LOG_CHUNK, 100n);
