// Sends a fresh signed heartbeat for the two demo devices (software stand-ins for phone keys)
// through the relayer, so "fresh collateral" stays truthful while the demo runs. Heartbeats only
// count as fresh for 24 hours, so run this before a demo or judging session.
//
//   cd frontend && set -a && . ../.env && set +a
//   node scripts/heartbeat.mjs https://lockstep-omega.vercel.app
//
// Env: DEMO_DEVICE_P256_KEY, RELAY_TOKEN (if the relayer requires it).
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const require = createRequire(process.cwd() + "/package.json");
const { p256 } = require("@noble/curves/p256");
const { createPublicClient, http, keccak256, concat, encodeAbiParameters, toHex, parseAbi } = require("viem");

const BASE = process.argv[2];
if (!BASE) throw new Error("usage: node scripts/heartbeat.mjs <relayer base url>");
const dep = JSON.parse(readFileSync("src/config/fuji.json", "utf8"));
const A = Object.fromEntries(dep.contracts.map((c) => [c.name, c.address]));
const dev = createPublicClient({ transport: http(dep.chains.device.rpcUrl) });
const abi = parseAbi([
  "function deviceOfKey(bytes32) view returns (bytes32)",
  "function loanOf(bytes32) view returns (uint256)",
  "function status(bytes32) view returns (uint64 lastSeq, uint64 lastSeen, uint64 lastReceiptAt, uint8 lastState, uint8 lastAppliedLevel)",
  "function HB_TYPEHASH() view returns (bytes32)",
]);
const hex32 = (n) => "0x" + n.toString(16).padStart(64, "0");

const key1 = process.env.DEMO_DEVICE_P256_KEY.replace(/^0x/, "");
const keys = [key1, createHash("sha256").update(key1 + "|lockstep-demo-device-2").digest("hex")];
const typehash = await dev.readContract({ address: A.HeartbeatHub, abi, functionName: "HB_TYPEHASH" });

for (const priv of keys) {
  const pub = p256.getPublicKey(priv, false);
  const x = toHex(pub.slice(1, 33));
  const y = toHex(pub.slice(33, 65));
  const id = await dev.readContract({ address: A.DeviceRegistry, abi, functionName: "deviceOfKey", args: [keccak256(concat([x, y]))] });
  const loanId = await dev.readContract({ address: A.DeviceRegistry, abi, functionName: "loanOf", args: [id] });
  if (loanId === 0n) {
    console.log(`${id.slice(0, 10)}…: no open loan, skipped`);
    continue;
  }
  const st = await dev.readContract({ address: A.HeartbeatHub, abi, functionName: "status", args: [id] });
  const seq = st[0] + 1n;
  const anchor = (await dev.getBlockNumber()) - 2n;
  const anchorHash = (await dev.getBlock({ blockNumber: anchor })).hash;
  const state = 0;
  const payload = encodeAbiParameters(
    [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }, { type: "uint256" }, { type: "uint64" }, { type: "bytes32" }, { type: "uint8" }],
    [typehash, BigInt(dep.chains.device.chainId), A.HeartbeatHub, id, loanId, seq, anchorHash, state],
  );
  const sig = p256.sign(createHash("sha256").update(Buffer.from(payload.slice(2), "hex")).digest(), priv, { lowS: true, prehash: false });
  const res = await fetch(BASE + "/api/relay/heartbeat", {
    method: "POST",
    headers: { "content-type": "application/json", ...(process.env.RELAY_TOKEN ? { authorization: `Bearer ${process.env.RELAY_TOKEN}` } : {}) },
    body: JSON.stringify({ deviceId: id, loanId: loanId.toString(), seq: seq.toString(), anchor: anchor.toString(), state, r: hex32(sig.r), s: hex32(sig.s) }),
  });
  console.log(`${id.slice(0, 10)}… loan ${loanId} seq ${seq}:`, res.status, await res.json());
}
