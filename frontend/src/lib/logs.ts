import { decodeEventLog, type Abi, type Address, type Hash, type Hex } from "viem";
import { chains, type ChainKey } from "@/config/chain";
import { LOG_CHUNK } from "@/config/contracts";
import { logClients } from "./client";

/**
 * Event indexing without a backend.
 *
 * 1. Primary: the chain's Etherscan-compatible log API if it has one (Routescan on Fuji, CORS-enabled),
 *    one paged request per contract.
 * 2. Fallback: eth_getLogs on the RPC in LOG_CHUNK-sized ranges (the public Fuji RPC allows 100 blocks).
 *
 * Results are cached per contract in memory and localStorage and extended incrementally, so a reload
 * only fetches the newest blocks. Each fetch rescans the last RESCAN_BLOCKS blocks: the log API's
 * index lags the chain, so a block queried too early would otherwise never be queried again.
 */

export interface RawLog {
  address: Address;
  topics: Hex[];
  data: Hex;
  blockNumber: bigint;
  transactionHash: Hash;
  logIndex: number;
  /** Block timestamp (unix seconds), 0 if unknown. */
  timestamp: number;
}

export type LogSource = "log-api" | "rpc";

interface CacheEntry {
  toBlock: bigint;
  logs: RawLog[];
  source: LogSource;
}

const CACHE_VERSION = "v2";
const RESCAN_BLOCKS = 128n;
const memory = new Map<string, CacheEntry>();
const cacheKey = (chain: ChainKey, address: Address) =>
  `lockstep:logs:${CACHE_VERSION}:${chains[chain].chain.id}:${chains[chain].deployBlock}:${address.toLowerCase()}`;

function loadCache(chain: ChainKey, address: Address): CacheEntry | undefined {
  const key = cacheKey(chain, address);
  const hit = memory.get(key);
  if (hit) return hit;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { toBlock: string; source: LogSource; logs: (Omit<RawLog, "blockNumber"> & { blockNumber: string })[] };
    const entry: CacheEntry = {
      toBlock: BigInt(parsed.toBlock),
      source: parsed.source,
      logs: parsed.logs.map((l) => ({ ...l, blockNumber: BigInt(l.blockNumber) })),
    };
    memory.set(key, entry);
    return entry;
  } catch {
    return undefined;
  }
}

function saveCache(chain: ChainKey, address: Address, entry: CacheEntry) {
  const key = cacheKey(chain, address);
  memory.set(key, entry);
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        toBlock: entry.toBlock.toString(),
        source: entry.source,
        logs: entry.logs.map((l) => ({ ...l, blockNumber: l.blockNumber.toString() })),
      }),
    );
  } catch {
    // Storage full or blocked: the in-memory cache still works for this session.
  }
}

const hexToNumber = (h: string | undefined) => (h && h !== "0x" ? Number.parseInt(h, 16) : 0);

interface ApiLog {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  timeStamp: string;
  logIndex: string;
  transactionHash: string;
}

async function fromLogApi(chain: ChainKey, address: Address, fromBlock: bigint, toBlock: bigint): Promise<RawLog[]> {
  const LOGS_API = chains[chain].logsApi;
  if (!LOGS_API) throw new Error("no log API for this chain");
  const out: RawLog[] = [];
  const pageSize = 1000;
  for (let page = 1; page <= 50; page++) {
    const url =
      `${LOGS_API}?module=logs&action=getLogs&address=${address}` +
      `&fromBlock=${fromBlock}&toBlock=${toBlock}&page=${page}&offset=${pageSize}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`log API HTTP ${res.status}`);
    const body = (await res.json()) as { status: string; message: string; result: ApiLog[] | string };
    if (body.status !== "1") {
      if (/no records/i.test(body.message)) break;
      throw new Error(`log API: ${body.message}`);
    }
    const rows = Array.isArray(body.result) ? body.result : [];
    for (const r of rows) {
      out.push({
        address: r.address as Address,
        topics: r.topics.filter(Boolean) as Hex[],
        data: r.data as Hex,
        blockNumber: BigInt(r.blockNumber),
        transactionHash: r.transactionHash as Hash,
        logIndex: hexToNumber(r.logIndex),
        timestamp: hexToNumber(r.timeStamp),
      });
    }
    if (rows.length < pageSize) break;
  }
  return out;
}

async function fromRpc(chain: ChainKey, address: Address, fromBlock: bigint, toBlock: bigint): Promise<RawLog[]> {
  const client = logClients[chain];
  const ranges: [bigint, bigint][] = [];
  for (let start = fromBlock; start <= toBlock; start += LOG_CHUNK) {
    const end = start + LOG_CHUNK - 1n < toBlock ? start + LOG_CHUNK - 1n : toBlock;
    ranges.push([start, end]);
  }
  const out: RawLog[] = [];
  const concurrency = 3;
  let next = 0;
  async function worker() {
    while (next < ranges.length) {
      const range = ranges[next++];
      if (!range) return;
      const logs = await client.getLogs({ address, fromBlock: range[0], toBlock: range[1] });
      for (const l of logs) {
        out.push({
          address: l.address,
          topics: [...l.topics] as Hex[],
          data: l.data,
          blockNumber: l.blockNumber,
          transactionHash: l.transactionHash,
          logIndex: l.logIndex,
          timestamp: 0,
        });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, ranges.length) }, worker));

  // eth_getLogs has no timestamps: fetch each distinct block once.
  const blocks = [...new Set(out.map((l) => l.blockNumber))];
  const times = new Map<bigint, number>();
  await Promise.all(
    blocks.map(async (n) => {
      const b = await client.getBlock({ blockNumber: n });
      times.set(n, Number(b.timestamp));
    }),
  );
  for (const l of out) l.timestamp = times.get(l.blockNumber) ?? 0;
  return out;
}

const byPosition = (a: RawLog, b: RawLog) =>
  a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1;

/** All logs of `address` on `chain` from the chain's deploy block to `toBlock`, sorted by position, using the cache. */
export async function getContractLogs(chain: ChainKey, address: Address, toBlock: bigint): Promise<{ logs: RawLog[]; source: LogSource }> {
  const DEPLOY_BLOCK = chains[chain].deployBlock;
  const cached = loadCache(chain, address);
  if (cached && cached.toBlock >= toBlock) return { logs: cached.logs, source: cached.source };
  const rescanFrom = cached ? cached.toBlock + 1n - RESCAN_BLOCKS : DEPLOY_BLOCK;
  const fromBlock = rescanFrom > DEPLOY_BLOCK ? rescanFrom : DEPLOY_BLOCK;

  let fresh: RawLog[];
  let source: LogSource;
  try {
    fresh = await fromLogApi(chain, address, fromBlock, toBlock);
    source = "log-api";
  } catch {
    fresh = await fromRpc(chain, address, fromBlock, toBlock);
    source = "rpc";
  }

  const seen = new Set((cached?.logs ?? []).map((l) => `${l.transactionHash}:${l.logIndex}`));
  const merged = [...(cached?.logs ?? []), ...fresh.filter((l) => !seen.has(`${l.transactionHash}:${l.logIndex}`))];
  merged.sort(byPosition);
  const entry: CacheEntry = { toBlock, logs: merged, source };
  saveCache(chain, address, entry);
  return { logs: merged, source };
}

export interface DecodedEvent<Args = Record<string, unknown>> {
  eventName: string;
  args: Args;
  blockNumber: bigint;
  transactionHash: Hash;
  logIndex: number;
  timestamp: number;
}

/** Decode logs against an ABI; logs of unknown events (e.g. role grants) are skipped. */
export function decodeLogs(abi: Abi, logs: RawLog[]): DecodedEvent[] {
  const out: DecodedEvent[] = [];
  for (const l of logs) {
    if (l.topics.length === 0) continue;
    try {
      const d = decodeEventLog({ abi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
      out.push({
        eventName: d.eventName ?? "",
        args: (d.args ?? {}) as Record<string, unknown>,
        blockNumber: l.blockNumber,
        transactionHash: l.transactionHash,
        logIndex: l.logIndex,
        timestamp: l.timestamp,
      });
    } catch {
      // Not an event of this ABI.
    }
  }
  return out;
}
