// Builds the LOCKSTEP demo state on a fresh deployment and records the demo transactions in
// deployments/fuji.json (and its copy in src/config). Works with the device contracts on the money
// chain or on the L1: chains and addresses come from src/config/fuji.json.
//
//   cd frontend && set -a && . ../.env && set +a
//   npx next dev -p 3457 &                      # local relayer (needs RELAYER_PRIVATE_KEY, RELAY_TOKEN)
//   node scripts/demo-flow.mjs http://localhost:3457
//
// Env: PRIVATE_KEY (deployer: admin, originator, enroller; needs gas on both chains and ~800 test
// USDC), DEMO_DEVICE_P256_KEY (software stand-in for the phone's Keystore key), RELAY_TOKEN.
// Steps: deposits -> enroll -> loan 1 (DEMO profile) -> heartbeat -> lock 0..3 -> pay -> unlock ->
// second device through the relayer -> loan 2 -> relayed heartbeat -> resync.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const require = createRequire(process.cwd() + "/package.json");
const { p256 } = require("@noble/curves/p256");
const { createPublicClient, createWalletClient, defineChain, http, keccak256, concat, encodeAbiParameters, toHex, parseAbi, erc20Abi } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");

const [BASE] = process.argv.slice(2);
if (!BASE) throw new Error("usage: node scripts/demo-flow.mjs <relayer base url>");
const dep = JSON.parse(readFileSync("src/config/fuji.json", "utf8"));
const A = Object.fromEntries(dep.contracts.map((c) => [c.name, c.address]));
const USDC = dep.usdc;
const HB_TYPEHASH = "0x7f00352be5248f9b5c482750798131d57a8de0309adfeff10c801fe39fba4a02";

const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const me = account.address;
const CHAIN_OF = Object.fromEntries(dep.contracts.map((c) => [c.address, c.chain]));
CHAIN_OF[USDC] = "money";
const net = Object.fromEntries(
  ["money", "device"].map((k) => {
    const c = dep.chains[k];
    const chain = defineChain({ id: c.chainId, name: c.name, nativeCurrency: { name: "gas", symbol: "GAS", decimals: 18 }, rpcUrls: { default: { http: [c.rpcUrl] } } });
    const transport = http(c.rpcUrl);
    return [k, { pub: createPublicClient({ chain, transport }), wallet: createWalletClient({ account, chain, transport }) }];
  }),
);
const pub = net.money.pub; // money chain: pool, vaults, USDC and the clock
const dev = net.device.pub; // device chain: registry, hub, lock registry

const abi = parseAbi([
  "function deposit(uint256 assets, address receiver) returns (uint256)",
  "function enroll(bytes32 deviceId, bytes32 pubX, bytes32 pubY, bytes32 attestationHash)",
  "function originate((address borrower, address distributor, bytes32 deviceId, bytes32 modelId, uint256 price, uint16 aprBps, uint64 period, uint32 instalments, uint8 profile) p) returns (uint256)",
  "function repay(uint256 loanId, uint256 amount)",
  "function resync(uint256 loanId)",
  "function amountDue(uint256 loanId) view returns (uint256)",
  "function payoffAmount(uint256 loanId) view returns (uint256)",
  "function lockLevelAt(uint256 loanId, uint256 at) view returns (uint8)",
  "function loan(uint256 loanId) view returns ((bytes32 deviceId, uint64 paidUntil, uint64 lastSeq, uint8 profile, bool exists, bool closed, bool disputed, bool emergencyOpen))",
  "function loanOf(bytes32 deviceId) view returns (uint256)",
  "function status(bytes32) view returns (uint64 lastSeq, uint64 lastSeen, uint64 lastReceiptAt, uint8 lastState, uint8 lastAppliedLevel)",
  "function heartbeat(bytes32 id, uint64 seq, uint256 anchor, uint8 state, bytes32 r, bytes32 s)",
]);

const record = [];
async function send(what, address, functionName, args, abiOverride) {
  const chain = CHAIN_OF[address];
  const hash = await net[chain].wallet.writeContract({ address, abi: abiOverride ?? abi, functionName, args });
  const rc = await net[chain].pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`${what}: reverted (${hash})`);
  console.log(`${what}: ${hash}`);
  if (what) record.push({ what, chain, txHash: hash });
  return hash;
}
/** Waits until the device chain knows the loan (instant on one chain, an ICM delivery on two). */
async function waitForLoanOnDeviceChain(loanId) {
  for (let i = 0; i < 60; i++) {
    const l = await dev.readContract({ address: A.LockRegistry, abi, functionName: "loan", args: [loanId] });
    if (l.exists) return;
    await sleep(2000);
  }
  throw new Error(`loan ${loanId} never reached the device chain (is the ICM relayer running?)`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex32 = (n) => "0x" + n.toString(16).padStart(64, "0");

function device(priv) {
  const p = p256.getPublicKey(priv, false);
  const x = toHex(p.slice(1, 33));
  const y = toHex(p.slice(33, 65));
  return { priv, x, y, id: keccak256(concat([x, y])) };
}
async function signHeartbeat(d, state) {
  const loanId = await dev.readContract({ address: A.DeviceRegistry, abi, functionName: "loanOf", args: [d.id] });
  const st = await dev.readContract({ address: A.HeartbeatHub, abi, functionName: "status", args: [d.id] });
  const seq = st[0] + 1n;
  // Two blocks behind the head, so `anchor < block.number` holds in simulation and at inclusion.
  const anchor = (await dev.getBlockNumber()) - 2n;
  const anchorHash = (await dev.getBlock({ blockNumber: anchor })).hash;
  const payload = encodeAbiParameters(
    [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }, { type: "uint256" }, { type: "uint64" }, { type: "bytes32" }, { type: "uint8" }],
    [HB_TYPEHASH, BigInt(dep.chains.device.chainId), A.HeartbeatHub, d.id, loanId, seq, anchorHash, state],
  );
  const digest = createHash("sha256").update(Buffer.from(payload.slice(2), "hex")).digest();
  const sig = p256.sign(digest, d.priv, { lowS: true, prehash: false });
  return { deviceId: d.id, loanId: loanId.toString(), seq: seq.toString(), anchor: anchor.toString(), state, r: hex32(sig.r), s: hex32(sig.s) };
}
async function relay(path, body, token = process.env.RELAY_TOKEN) {
  const r = await fetch(BASE + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return [r.status, await r.json().catch(() => null)];
}
// Lock level at money-chain time (the clock the phone and the dashboard use).
const level = async (id) =>
  dev.readContract({ address: A.LockRegistry, abi, functionName: "lockLevelAt", args: [id, (await pub.getBlock()).timestamp] });
const model = keccak256(toHex("DEMO-PHONE"));

const key1 = process.env.DEMO_DEVICE_P256_KEY.replace(/^0x/, "");
const key2 = createHash("sha256").update(key1 + "|lockstep-demo-device-2").digest("hex");
const d1 = device(key1);
const d2 = device(key2);

// ---- 1. tranche deposits
await send("", USDC, "approve", [A.JuniorVault, 200_000000n], erc20Abi);
await send("Junior (first-loss) tranche deposit, 200 USDC", A.JuniorVault, "deposit", [200_000000n, me]);
await send("", USDC, "approve", [A.SeniorVault, 600_000000n], erc20Abi);
await send("Senior tranche deposit, 600 USDC", A.SeniorVault, "deposit", [600_000000n, me]);

// ---- 2. device 1: enroll, loan 1 on the DEMO profile, heartbeat sent directly
await send("Enroll device P-256 public key (software stand-in, no attestation)", A.DeviceRegistry, "enroll", [d1.id, d1.x, d1.y, keccak256(toHex("demo-software-key-no-attestation"))]);
await send("Originate loan 1: 120 USDC phone paid straight to the distributor, DEMO lock profile", A.LockstepPool, "originate", [
  { borrower: me, distributor: me, deviceId: d1.id, modelId: model, price: 120_000000n, aprBps: 3000, period: 30n, instalments: 12, profile: 0 },
]);
await waitForLoanOnDeviceChain(1n);
const hb1 = await signHeartbeat(d1, 0);
await send("Device heartbeat verified onchain by the P-256 precompile", A.HeartbeatHub, "heartbeat", [hb1.deviceId, BigInt(hb1.seq), BigInt(hb1.anchor), 0, hb1.r, hb1.s]);

// ---- 3. loan 1 becomes overdue: 0 -> 1 -> 2 -> 3, then the borrower pays and it unlocks
const seen = [];
for (let i = 0; i < 40; i++) {
  const lv = await level(1n);
  if (seen[seen.length - 1] !== lv) seen.push(lv);
  if (lv === 3) break;
  await sleep(5000);
}
console.log("lock levels seen:", seen.join(" -> "));
await send("", USDC, "approve", [A.LockstepPool, await pub.readContract({ address: A.LockstepPool, abi, functionName: "payoffAmount", args: [1n] })], erc20Abi);
const due = await pub.readContract({ address: A.LockstepPool, abi, functionName: "amountDue", args: [1n] });
await send("Borrower pays the amount due; lock level 3 -> 0 (Unlocked)", A.LockstepPool, "repay", [1n, due]);
for (let i = 0; i < 60 && (await level(1n)) !== 0; i++) await sleep(2000); // ICM delivery on two chains
console.log("level after repay:", await level(1n), "amount paid:", due.toString());
if ((await level(1n)) !== 0) throw new Error("the payment did not unlock the device chain");

// ---- 4. device 2 through the relayer: enroll, loan 2 on KE-PAYGO, relayed heartbeat
console.log("no token:", await relay("/api/relay/enroll", { deviceId: d2.id, pubX: d2.x, pubY: d2.y }, ""));
const [ec, eb] = await relay("/api/relay/enroll", { deviceId: d2.id, pubX: d2.x, pubY: d2.y, attestationChain: [] });
console.log("relay enroll:", ec, eb);
if (!eb?.txHash) throw new Error("relayer enroll failed");
await dev.waitForTransactionReceipt({ hash: eb.txHash });
record.push({ what: "Relayer enrolls a second device key through /api/relay/enroll", chain: "device", txHash: eb.txHash });

console.log("heartbeat before a loan (expect 409):", await relay("/api/relay/heartbeat", await signHeartbeat(d2, 0)));
await send("Originate loan 2 on the KE-PAYGO profile (daily instalments, partial lock after 3 days, full after 7)", A.LockstepPool, "originate", [
  { borrower: me, distributor: me, deviceId: d2.id, modelId: model, price: 150_000000n, aprBps: 3000, period: 86400n, instalments: 90, profile: 1 },
]);
await waitForLoanOnDeviceChain(2n);
const good = await signHeartbeat(d2, 0);
console.log("tampered signature (expect 422 BadSignature):", await relay("/api/relay/heartbeat", { ...good, s: hex32(BigInt(good.s) ^ 1n) }));
const [hc, hb] = await relay("/api/relay/heartbeat", good);
console.log("relay heartbeat:", hc, hb);
if (!hb?.txHash) throw new Error("relayer heartbeat failed");
await dev.waitForTransactionReceipt({ hash: hb.txHash });
record.push({ what: "Device-signed P-256 heartbeat relayed through /api/relay/heartbeat", chain: "device", txHash: hb.txHash });
console.log("second heartbeat right away (expect 429):", await relay("/api/relay/heartbeat", await signHeartbeat(d2, 0)));

// ---- 5. resync: anyone can re-send a loan's state to the device chain
await send("Anyone re-sends loan 2's state to the device chain (resync, repairs a lost notification)", A.LockstepPool, "resync", [2n]);

dep.demoDevice = { deviceIdNote: "software P-256 stand-in key for the phone, enrolled without attestation", deviceId: d1.id, loanId: 1 };
dep.demoTransactions = record;
const out = JSON.stringify(dep, null, 2) + "\n";
writeFileSync("src/config/fuji.json", out);
writeFileSync("../deployments/fuji.json", out);
console.log("lock levels seen:", seen.join(" -> "), "| recorded", record.length, "demo transactions in deployments/fuji.json");
