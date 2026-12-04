import { getAddress, type Address, type Hash } from "viem";
import { chains, type ChainKey } from "./chain";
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
  /** Which chain the contract lives on. */
  chain: ChainKey;
  role: string;
  address: Address;
  deployTx: Hash;
}

const byName = new Map<string, DeployedContract>(
  deployment.contracts.map((c) => [
    c.name,
    { name: c.name as ContractName, chain: c.chain as ChainKey, role: c.role, address: getAddress(c.address), deployTx: c.deployTx as Hash },
  ]),
);

function addressOf(name: ContractName): Address {
  const c = byName.get(name);
  if (!c) throw new Error(`fuji.json is missing ${name}`);
  return c.address;
}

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
export const wiring = deployment.wiring as { what: string; chain: ChainKey; txHash: Hash }[];
export const demoTransactions = deployment.demoTransactions as { what: string; chain: ChainKey; txHash: Hash }[];

const chainByAddress = new Map<string, ChainKey>(deployedContracts.map((c) => [c.address.toLowerCase(), c.chain]));

/** Chain of a LOCKSTEP contract address; anything else (wallets, USDC, the faucet) is on the money chain. */
export const chainOf = (address: string): ChainKey => chainByAddress.get(address.toLowerCase()) ?? "money";

/** Explorer link builders for the chain a LOCKSTEP address lives on. */
export const explorerFor = (address: string) => chains[chainOf(address)].explorer;

/** Max block span per eth_getLogs call on the RPC fallback (the public Fuji RPC allows 100). */
const logChunk = Number(process.env.NEXT_PUBLIC_LOG_CHUNK);
export const LOG_CHUNK = BigInt(Number.isInteger(logChunk) && logChunk > 0 ? logChunk : 100);
