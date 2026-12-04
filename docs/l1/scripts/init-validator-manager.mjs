// Finish the L1 bring-up after ConvertSubnetToL1Tx, using our own key (no browser wallet):
//   1. ProxyAdmin(0xdad0...).upgradeAndCall: point the genesis proxy 0xfacade... at a fresh
//      ValidatorManager (PoA: the admin EOA owns it) and run initialize(settings).
//   2. initializeValidatorSet(conversionData, 0): aggregate BLS signatures over the P-Chain
//      SubnetToL1ConversionMessage and register the bootstrap validator in the contract.
//
// READ-ONLY BY DEFAULT. Without CONFIRM=1 it only reads state and test-aggregates the signatures
// (no transaction). With CONFIRM=1 it sends up to 4 L1 transactions paid in STEP.
//
// Uses @avalanche-sdk/interchain 0.2.0-alpha.3 (same helpers as ava-labs/interchain-kit's
// examples/validator-manager-setup.ts). Written against its type definitions; NOT executed by us.
//
// Env:
//   PRIVATE_KEY        admin EOA key (= ADMIN_EOA in genesis; owner of ProxyAdmin 0xdad0...)
//   L1_RPC             e.g. http://127.0.0.1:9650/ext/bc/<L1_BLOCKCHAIN_ID>/rpc
//   L1_SUBNET_ID       cb58
//   L1_BLOCKCHAIN_ID   cb58
//   CONVERT_TX_ID      cb58 P-Chain tx ID of ConvertSubnetToL1Tx
//   AGGREGATOR         "glacier" (default, https://data-api.avax.network) or a local
//                      signature-aggregator base URL, e.g. http://127.0.0.1:8090
//   CONFIRM=1          actually send transactions
//
// Run: cd docs/l1/scripts && npm install && node init-validator-manager.mjs

import { createPublicClient, createWalletClient, defineChain, http, getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createHash } from "node:crypto";
import {
  upgradeProxyToValidatorManager,
  initializeValidatorSet,
  extractSubnetToL1ConversionDataFromPChainTx,
  ValidatorManagerAbi,
  VALIDATOR_MANAGER_PROXY_ADDRESS,
} from "@avalanche-sdk/interchain/validator-manager";

const env = (k, d) => {
  const v = process.env[k] ?? d;
  if (v === undefined || v === "") throw new Error(`missing env ${k}`);
  return v;
};
const L1_RPC = env("L1_RPC");
const SUBNET_ID = env("L1_SUBNET_ID");
const BLOCKCHAIN_ID = env("L1_BLOCKCHAIN_ID");
const CONVERT_TX_ID = env("CONVERT_TX_ID");
const AGGREGATOR = env("AGGREGATOR", "glacier");
const CONFIRM = process.env.CONFIRM === "1";
const P_CHAIN_RPC = "https://api.avax-test.network/ext/bc/P";
const FUJI_NETWORK_ID = 5;
const PROXY = getAddress(VALIDATOR_MANAGER_PROXY_ADDRESS);
const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const PLACEHOLDER_IMPL = "0x1212121212121212121212121212121212121212";

// cb58 (base58 + 4-byte sha256 checksum) -> 0x 32-byte hex
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function cb58ToHex(s) {
  let n = 0n;
  for (const c of s) {
    const i = B58.indexOf(c);
    if (i < 0) throw new Error(`bad cb58: ${s}`);
    n = n * 58n + BigInt(i);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const lead = s.length - s.replace(/^1+/, "").length;
  const raw = Buffer.concat([Buffer.alloc(lead), Buffer.from(hex, "hex")]);
  const payload = raw.subarray(0, raw.length - 4);
  const sum = createHash("sha256").update(payload).digest().subarray(-4);
  if (!sum.equals(raw.subarray(-4))) throw new Error(`bad cb58 checksum: ${s}`);
  return "0x" + payload.toString("hex").padStart(64, "0");
}

// Signature aggregation. Glacier (Builder Console's default) or a self-hosted signature-aggregator.
async function aggregate({ unsignedMessageHex, signingSubnetId, justificationHex }) {
  const glacier = AGGREGATOR === "glacier";
  const url = glacier
    ? "https://data-api.avax.network/v1/signatureAggregator/fuji/aggregateSignatures"
    : `${AGGREGATOR.replace(/\/$/, "")}/aggregate-signatures`;
  const body = glacier
    ? { message: unsignedMessageHex, justification: justificationHex, signingSubnetId, quorumPercentage: 67 }
    : { message: unsignedMessageHex, justification: justificationHex, "signing-subnet-id": signingSubnetId, "quorum-percentage": 67 };
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const text = await res.text();
    if (res.ok) {
      const j = JSON.parse(text);
      const signed = j.signedMessage ?? j["signed-message"];
      if (signed) return signed.startsWith("0x") ? signed : `0x${signed}`;
    }
    console.log(`  aggregation attempt ${attempt} failed (${res.status}): ${text.slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 5000)); // P-Chain views of fresh validators lag a few seconds
  }
  throw new Error("signature aggregation failed: is the node reachable on 9651 and bootstrapped?");
}

const publicClient = createPublicClient({ transport: http(L1_RPC) });
const chainId = await publicClient.getChainId();
const chain = defineChain({
  id: chainId,
  name: "LOCKSTEP Device Chain",
  nativeCurrency: { name: "STEP", symbol: "STEP", decimals: 18 },
  rpcUrls: { default: { http: [L1_RPC] } },
});
const account = privateKeyToAccount(env("PRIVATE_KEY"));
const walletClient = createWalletClient({ account, chain, transport: http(L1_RPC) });

console.log(`L1 chainId ${chainId}, admin ${account.address}, proxy ${PROXY}, mode ${CONFIRM ? "SEND" : "read-only"}`);

// 0. Read state
const conv = await extractSubnetToL1ConversionDataFromPChainTx({
  txId: CONVERT_TX_ID,
  pChainRpcUrl: P_CHAIN_RPC,
  networkId: FUJI_NETWORK_ID,
});
if (conv.subnetId !== SUBNET_ID || conv.blockchainId !== BLOCKCHAIN_ID) {
  throw new Error(`conversion tx is for subnet ${conv.subnetId} / chain ${conv.blockchainId}, not the env IDs`);
}
if (getAddress(conv.managerAddress) !== PROXY) {
  throw new Error(`conversion tx manager is ${conv.managerAddress}, expected ${PROXY}`);
}
console.log(`conversion tx OK: ${conv.validators.length} validator(s), conversionID ${conv.conversionIdHex}`);
for (const v of conv.validators) console.log(`  ${v.nodeID} weight ${v.weight} bls ${v.signer.publicKey.slice(0, 18)}...`);

const implWord = await publicClient.getStorageAt({ address: PROXY, slot: IMPL_SLOT });
const impl = getAddress("0x" + implWord.slice(-40));
const upgraded = impl.toLowerCase() !== PLACEHOLDER_IMPL;
console.log(`proxy implementation: ${impl} (${upgraded ? "upgraded" : "placeholder, not upgraded"})`);

let initialized = false;
if (upgraded) {
  initialized = await publicClient.readContract({ address: PROXY, abi: ValidatorManagerAbi, functionName: "isValidatorSetInitialized" });
  console.log(`isValidatorSetInitialized: ${initialized}`);
}

if (!CONFIRM) {
  console.log("read-only: test-aggregating the SubnetToL1ConversionMessage (no transaction)...");
  const signed = await aggregate({
    unsignedMessageHex: conv.unsignedMessageHex,
    signingSubnetId: SUBNET_ID,
    justificationHex: conv.justificationHex,
  });
  console.log(`aggregation OK (${(signed.length - 2) / 2} bytes). Re-run with CONFIRM=1 to send.`);
  process.exit(0);
}

// 1. Upgrade the genesis proxy and initialize (PoA: admin = our EOA)
if (!upgraded) {
  console.log("deploying ValidatorMessages + ValidatorManager, upgrading proxy...");
  const up = await upgradeProxyToValidatorManager(walletClient, publicClient, {
    initSettings: {
      admin: account.address,
      subnetID: cb58ToHex(SUBNET_ID),
      churnPeriodSeconds: 0n,      // single-validator demo L1: churn limit off
      maximumChurnPercentage: 20,  // contract maximum
    },
  });
  console.log(`  implementation ${up.implementationAddress}  library ${up.libraryAddress}`);
  console.log(`  deploy tx ${up.deployTxHash}  upgradeAndCall tx ${up.upgradeTxHash}`);
}

// 2. Register the bootstrap validator(s) from the conversion tx
if (!initialized) {
  console.log("initializeValidatorSet...");
  const res = await initializeValidatorSet(walletClient, publicClient, {
    contractAddress: PROXY,
    networkId: FUJI_NETWORK_ID,
    subnetId: SUBNET_ID,
    blockchainId: BLOCKCHAIN_ID,
    validators: conv.validators.map((v) => ({
      nodeId: v.nodeID,
      weight: BigInt(v.weight),
      blsPublicKey: v.signer.publicKey,
    })),
    aggregateSignatures: aggregate,
    onProgress: (m) => console.log(`  ${m}`),
  });
  console.log(`  initializeValidatorSet tx ${res.txHash} status ${res.receipt.status}`);
}

const done = await publicClient.readContract({ address: PROXY, abi: ValidatorManagerAbi, functionName: "isValidatorSetInitialized" });
const total = await publicClient.readContract({ address: PROXY, abi: ValidatorManagerAbi, functionName: "l1TotalWeight" });
console.log(`DONE isValidatorSetInitialized=${done} l1TotalWeight=${total}`);
