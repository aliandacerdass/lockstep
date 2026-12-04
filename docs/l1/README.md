# LOCKSTEP Device Chain: Fuji L1 runbook

Copy-paste kit to create the LOCKSTEP L1 (gas token STEP, chainId 202612) on Fuji with our own key and our
own VPS, connect it to Fuji C-Chain with ICM/Teleporter, and expose a TLS RPC and an explorer for judges.

**Target:** start 09:00, L1 + RPC + relayer working by ~11:00 (1 h 45 min of commands, plus waiting for
the P-Chain sync). Explorer optional. **ICM go/no-go: 18:00.**

Nothing in this folder contains a secret. Keys are exported in the shell only (`read -s`), never written to
a file in the repo. Every script is read-only unless you pass `CONFIRM=1`.

| File | What it is |
|---|---|
| `genesis.json` | Genesis template. Placeholders `__ADMIN_EOA__`, `__ADMIN_2__`, `__ICM_RELAYER__`, `__HEARTBEAT_RELAYER__`, `__GENESIS_TIMESTAMP_*__` only. Everything else is final, including the predeployed TeleporterMessenger v1 and the ValidatorManager proxy. |
| `relayer-config.json` | ICM relayer config, both directions C-Chain <-> L1. Placeholders `__L1_SUBNET_ID__`, `__L1_BLOCKCHAIN_ID__`. |
| `docker-compose.yml` | `avalanchego` (validator), `relayer` (profile `icm`), `caddy` (profile `public`), Blockscout (profile `explorer`). |
| `Caddyfile` | TLS reverse proxy: exposes only the L1 RPC/WS and the explorer. |
| `scripts/render-genesis.sh` | Fills genesis placeholders, validates (JSON, size < 1 MB, 4 distinct addresses). Local only. |
| `scripts/render-relayer-config.sh` | Fills the relayer config with the L1 IDs. Local only. |
| `scripts/cb58-to-hex.py` | cb58 <-> 32-byte hex for blockchain/subnet IDs. Local only. |
| `scripts/status.sh` | Read-only node / L1 / validator / fee status. |
| `scripts/init-validator-manager.mjs` | Upgrade the genesis proxy to a PoA ValidatorManager and `initializeValidatorSet`. Read-only + test aggregation unless `CONFIRM=1`. |
| `scripts/smoke-test.sh` | chainId, P-256 vector, Teleporter, warp; Teleporter C-Chain -> L1 (and back) only with `CONFIRM=1`. |
| `scripts/deploy-teleporter-registry.sh` | Optional TeleporterRegistry v1.0.0 deploy (`CONFIRM=1`). |

---

## Verified facts (4 Dec 2026, 02:00–04:00 Istanbul)

Sources: Avalanche MCP (`build.avax.network/api/mcp`), ava-labs GitHub repos and releases, Docker Hub/ghcr,
and read-only calls to Fuji (`eth_call`, `getCode`, P-Chain getters). No transaction was sent.

| Topic | Fact | How verified |
|---|---|---|
| Avalanche CLI | **Maintenance mode since Dec 2025** (security fixes only). Latest v1.9.7 (Oct 2026). Docs and MCP no longer show it. | avalanche-cli README, releases |
| Replacement | **Builder Console** (no-code, browser wallet) and **`platform-cli`** (scriptable P-Chain tool; v3.0.0, 23 Nov 2026, built on avalanchego v1.15.3). | MCP `cli_lookup_command`, platform-cli releases |
| platform-cli limits | Does P-Chain txs only (subnet create, chain create, convert-to-l1, l1 validator ops). It **cannot** initialize the ValidatorManager contract; that needs an EVM tx with a Warp message. We use `@avalanche-sdk/interchain` for that (script in this folder). | MCP `build_plan`, platform-cli `cmd/` |
| AvalancheGo | Latest stable **v1.15.3** (5 Nov 2026), plugin/RPC protocol 47. Fuji public nodes run 1.15.3. v1.15.4-rc.0 exists (rc, do not use). Next upgrade "Igloo" is unscheduled. | releases, `info.getNodeVersion` via MCP, `upgrade/upgrade.go` |
| Subnet-EVM | Merged into avalanchego (`graft/subnet-evm`); standalone repo archived. Docker image **`avaplatform/subnet-evm:v1.15.3`** = avalanchego + Subnet-EVM plugin under VM ID `srEXiWaHuhNyGwPUi444Tu47ZEDwxTWrbQiuD7FmgSAQ6X7Dy`. The Builder Console pins the same version. | Docker Hub, `graft/subnet-evm/Dockerfile`, builders-hub `scripts/versions.json` |
| Node flags | `partial-sync-primary-network: true` (P-Chain only; L1 validators allowed since Etna) + `track-subnets: <SubnetID>`; env form `AVAGO_PARTIAL_SYNC_PRIMARY_NETWORK`, `AVAGO_TRACK_SUBNETS`. Same as the Console's L1 node tool. | avalanchego `config/config.md`, builders-hub `nodeConfig.ts` |
| Hardware | L1 validator, low throughput, partial sync: 2 cores / 4 GB / 100 GB. With Blockscout + Postgres on the same box take **4 vCPU / 8 GB / 160 GB SSD**. Inbound **TCP 9651 must be public**; 9650 stays on localhost (Caddy fronts it). | docs `/docs/nodes/system-requirements` |
| Validator fee | Fuji L1 validator fee **512 nAVAX/s = 1.327 AVAX per 30 days** (price at minimum, excess 0). 1.0 AVAX lasts ~22 days. | `platform.getValidatorFeeConfig` / `getValidatorFeeState` |
| convert-to-l1 | `--chain-id` is the **cb58 blockchain ID** where the manager lives (`ids.FromString`), not the EVM chainId. Default validator weight 100. Owners default to our P-Chain address. **Note:** the MCP `build_plan` output wrongly shows `--chain-id 202612`. | platform-cli `cmd/subnet.go` |
| ValidatorManager | Genesis predeploy pattern: TransparentUpgradeableProxy at `0xfacade0000000000000000000000000000000000` (impl placeholder `0x1212…`), ProxyAdmin at `0xdad0000000000000000000000000000000000000` owned by our EOA. Bytecodes in `genesis.json` are identical in the SDK and the Builder Console artifacts. | SDK `proxyGenesis.js`, builders-hub `genGenesis.ts`, byte compare |
| Teleporter | TeleporterMessenger v1 `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf`. `genesis.json` predeploys the **exact runtime code from Fuji C-Chain** (identical to mainnet, = v1.0.0 release) with storage slots 0 and 1 = 1 (ReentrancyGuards), the same pattern as the Console's "ICM Messenger" preinstall. blockchainID self-initializes from the warp precompile. | `eth_getCode`, `getStorageAt` on Fuji, v1.0.0 release assets |
| Teleporter keyless tx | Official v1.0.0 deployer `0x618FEdD9A45a8C456812ecAAE70C671c6249DfaC`, pre-EIP-155 tx, gasPrice 2500 gwei x 4,000,000 gas = **10 STEP**. Not used (see fallbacks): it needs allowlist entries for the deployer and an RPC that accepts unprotected txs. | decoded release asset |
| P-256 | Subnet-EVM enables `0x0100` (P256Verify) when Granite is active. An omitted or 0 `graniteTimestamp` defaults to Fuji's Granite time (Oct 2025), so it is **active from genesis**; we do not set it. Test vector returns `…01` on Fuji C-Chain, broken vector returns `0x` (no revert). | `params/hooks_libevm.go`, `params/extras/network_upgrades.go`, `eth_call` |
| Warp | `warpConfig.requirePrimaryNetworkSigners: true` is **required** with partial sync: C-Chain messages are then verified against Primary Network signatures (our node does not run the C-Chain and could not sign them). `blockTimestamp` must be after Durango, so we use the genesis time, not 0. | `precompile/contracts/warp/config.go` |
| Precompile keys | `txAllowListConfig`, `contractDeployerAllowListConfig`, `contractNativeMinterConfig`, `feeManagerConfig`, `rewardManagerConfig`, `warpConfig`. Fee config rules checked against `commontype/fee_config.go`. | subnet-evm source |
| Cancun | Subnet-EVM activates Cancun with Etna, so our `evm_version = cancun` contracts deploy. | `params/config_extra.go` |
| Fuji C-Chain IDs | blockchain ID `yH8D7ThNJkxmtkuv2jgBa4P1Rn3Qpr4pPr7QYNfcdoS6k6HWp` = `0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5`; subnet = Primary Network `11111111111111111111111111111111LpoYY`. | `info.getBlockchainID`, warp `getBlockchainID()` on Fuji |
| chainId 202612 | Not in chainid.network (the chainlist.org data, 2,934 chains) and not in Glacier's Fuji chain list (58 chains). | read on 4 Dec 2026 |
| ICM relayer | **`avaplatform/icm-relayer:v1.8.4`** (6 Nov 2026). Config keys and env override (`ACCOUNT_PRIVATE_KEY` applies to every destination) checked in `relayer/config/viper.go`. Fuji public API serves the needed P-Chain/info methods and C-Chain WS (`wss://api.avax-test.network/ext/bc/C/ws` answered 101). | icm-services v1.8.4 source, curl |
| Signature aggregation | Glacier: `POST https://data-api.avax.network/v1/signatureAggregator/fuji/aggregateSignatures` `{message, justification, signingSubnetId, quorumPercentage}` -> `{signedMessage}`. Self-hosted fallback: `avaplatform/signature-aggregator:v0.6.1`, `POST /aggregate-signatures`. For the conversion message the justification is the 32-byte subnet ID and the signers are **our L1 validator** (needs 9651 public). | Glacier OpenAPI, SDK `initializeValidatorSet.js` |
| Blockscout | Pinned in ava-labs/avalanche-deploy: `ghcr.io/blockscout/blockscout:9.0.2`, `ghcr.io/blockscout/frontend:v2.3.5` (both tags exist). | avalanche-deploy role, ghcr manifests |
| sslip.io | **Not** on the Public Suffix List, so Let's Encrypt's 50-certs-per-domain-per-week limit is shared by every sslip.io user. Caddy falls back to ZeroSSL, but use a real domain or DuckDNS (on the PSL) if you can. | publicsuffix.org list |

### Not verified (decide on the spot)

- **Nothing here was executed end to end.** Genesis, compose, relayer config and the SDK script were checked
  statically (JSON/compose/bash/node syntax, source code, bytecode compares, read-only Fuji calls).
- `init-validator-manager.mjs`: written against `@avalanche-sdk/interchain@0.2.0-alpha.3` type definitions and
  the interchain-kit example; not run (the SDK is alpha). Fallback below.
- Fuji P-Chain partial-sync duration on a fresh VPS: estimate 15–45 min.
- Glacier aggregator reaching a brand-new L1 validator. Fallback: self-hosted signature-aggregator.
- Blockscout env for 9.0.2/v2.3.5 behind one TLS host. Fallback below.
- Exact `platform-cli` output wording (where it prints tx IDs); IDs can always be read back with `status.sh` / Glacier.

---

## Route

**Recommended: `platform-cli` (P-Chain) + `@avalanche-sdk/interchain` (EVM) with our own Fuji key, Docker on
our VPS.** No browser wallet, every step is a command, every ID lands in the shell for the record sheet.

**Fallback for the conversion/manager steps: Builder Console** (`https://build.avax.network/console/layer-1/create`)
with Core wallet holding the same Fuji key (import the private key into Core). Use our NodeID + BLS PoP from
`status.sh` so the validator is still our VPS (Console-managed nodes are deleted after ~3 days).

Important: the L1 produces blocks and relays ICM as soon as the P-Chain conversion is done and our node is up.
`initializeValidatorSet` only matters for adding/removing validators later, so **step 8 is not on the
go/no-go path**.

---

## Timeline

| Clock | Step | Duration |
|---|---|---|
| 09:00 | 0. Keys, addresses, l1.env | 10 min |
| 09:10 | 1. VPS: Docker, firewall, tools, copy kit | 15 min |
| 09:25 | 2. Start avalanchego (phase 1, P-Chain sync starts) | 5 min |
| 09:30 | 3. platform-cli, key import, C -> P 2 AVAX (parallel with the sync) | 10 min |
| 09:40 | 4. Render genesis | 5 min |
| 09:45 | 5. CreateSubnetTx + CreateChainTx | 10 min |
| 09:55 | 6. Node phase 2 (track the subnet, chain config) | 5 min |
| 10:00 | 7. ConvertSubnetToL1Tx, wait for P-Chain + L1 bootstrap | 5 min + wait (15–45) |
| 10:30 | 9. Caddy TLS RPC | 10 min |
| 10:40 | 10. ICM relayer | 15 min |
| 10:55 | 11. Smoke tests incl. Teleporter C-Chain -> L1 | 10 min |
| 11:05 | 8. ValidatorManager init (off the critical path) | 15 min |
| 11:20 | 12. Blockscout (optional) | 30 min |
| afternoon | 13. Deploy device contracts to the L1, wire Teleporter, rehearse | team |
| 18:00 | **Go/no-go** | |

---

## Step 0. Keys and addresses (laptop, 10 min)

You need four **different** EVM addresses (the genesis renderer refuses duplicates):

| Var | Who | Needs |
|---|---|---|
| `ADMIN_EOA` | Fuji deployer key from `.env` (`DEPLOYER_ADDRESS`) | ~2.5 test AVAX on C-Chain (2 go to the P-Chain). Admin of all precompiles, ProxyAdmin owner, 1,000,000 STEP. |
| `ADMIN_2` | Teammate's EOA (second admin; if all admins are lost the allowlists freeze forever) | 100,000 STEP |
| `ICM_RELAYER_ADDR` | **New** key, used only by the ICM relayer: `cast wallet new` | ~1 test AVAX on C-Chain; 10,000 STEP from genesis; txAllowList enabled |
| `HEARTBEAT_RELAYER_ADDR` | Key of our phone-heartbeat relayer service | 10,000 STEP; txAllowList enabled |

Faucet if needed: `https://build.avax.network/console/primary-network/faucet`.

Pick the public hostnames. Best: a domain you control (`A rpc.<domain>` and `A explorer.<domain>` -> VPS IP).
Free: DuckDNS. Last resort: sslip.io (`rpc.203-0-113-7.sslip.io`, see the rate-limit note above).

On the VPS later, create `~/lockstep-l1/l1.env` (non-secret values only):

```bash
VPS_PUBLIC_IP=203.0.113.7
RPC_HOST=rpc.203-0-113-7.sslip.io
EXPLORER_HOST=explorer.203-0-113-7.sslip.io
L1_SUBNET_ID=
L1_BLOCKCHAIN_ID=
```

## Step 1. VPS (15 min)

Ubuntu 24.04, 4 vCPU / 8 GB / 160 GB SSD, public IPv4 (DT Cloud, an event supporter, is an option; then list it
in README section 2).

```bash
ssh root@$VPS_IP
apt-get update && apt-get install -y curl jq python3 ufw git
curl -fsSL https://get.docker.com | sh
ufw default deny incoming && ufw default allow outgoing
ufw allow 22/tcp && ufw allow 9651/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
# 9650 is published on 127.0.0.1 only; relayer API 8080 / metrics 9090 stay closed by ufw.
curl -L https://foundry.paradigm.xyz | bash && ~/.foundry/bin/foundryup      # cast for smoke tests
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs   # step 8
```

From the laptop: `scp -r "docs/l1" root@$VPS_IP:~/lockstep-l1` and create `l1.env` there (step 0).

## Step 2. Start the node, phase 1 (5 min)

```bash
cd ~/lockstep-l1
docker compose --env-file l1.env up -d avalanchego
sleep 20 && ./scripts/status.sh
```

**Record:** `NodeID-…`, BLS `publicKey`, `proofOfPossession`.

Back up the node identity now (losing it = losing the validator), and keep the copy out of the repo:

```bash
tar czf ~/staking-backup.tgz -C data/avalanchego staking   # then scp it to a private place
```

## Step 3. platform-cli and P-Chain funds (10 min, parallel with the sync)

```bash
curl -sSfL https://raw.githubusercontent.com/ava-labs/platform-cli/main/install.sh | sh
platform-cli version                                  # expect v3.0.0 (add the install dir to PATH if needed)
read -s PRIVATE_KEY && export PRIVATE_KEY             # Fuji deployer key, 0x… hex; not echoed, not in history
read -s PLATFORM_CLI_KEY_PASSWORD && export PLATFORM_CLI_KEY_PASSWORD
AVALANCHE_PRIVATE_KEY="$PRIVATE_KEY" platform-cli keys import --name lockstep
platform-cli keys default --name lockstep
platform-cli wallet address --network fuji            # EVM address must equal ADMIN_EOA
platform-cli transfer c-to-p --amount 2 --network fuji
platform-cli wallet balance --network fuji            # expect ~2 AVAX on P
```

**Record:** `P-fuji1…` address.

## Step 4. Genesis (5 min)

```bash
curl -s https://chainid.network/chains.json | jq '[.[] | select(.chainId==202612)] | length'   # expect 0
ADMIN_EOA=0x… ADMIN_2=0x… ICM_RELAYER_ADDR=0x… HEARTBEAT_RELAYER_ADDR=0x… \
  ./scripts/render-genesis.sh                         # writes ./genesis.rendered.json
```

What the genesis sets (edit `genesis.json` before rendering if the team decides otherwise):

- `chainId` 202612; native token is display-named STEP (the symbol is wallet/explorer metadata, not a genesis field).
- Fixed low fees: `minBaseFee` 1 gwei, `targetGas` 400M per 10 s (far above our load, so the base fee stays at
  the 1 gwei floor; a simple tx costs ~0.000021 STEP), block gas cost 0, gas limit 15M (top-level `gasLimit`
  matches `feeConfig.gasLimit`). FeeManager admins can change this later without a hard fork.
- `txAllowList` (admins: both admins; enabled: both relayers), `contractDeployerAllowList`, `contractNativeMinter`,
  `feeManager`, `rewardManager` (admins: both admins). No reward config: fees are burned.
- `warpConfig` quorum 67, `requirePrimaryNetworkSigners: true` (ICM on from genesis; it cannot be added later).
- Predeploys: TeleporterMessenger v1, ValidatorManager proxy + ProxyAdmin.
- No `graniteTimestamp`: P-256 is active from block 0.

## Step 5. Subnet and chain (10 min)

```bash
platform-cli subnet create --key-name lockstep --network fuji
#   -> Subnet ID: …   (put it in l1.env as L1_SUBNET_ID)
platform-cli chain create --subnet-id "$L1_SUBNET_ID" --name lockstep \
  --genesis genesis.rendered.json --key-name lockstep --network fuji
#   -> blockchain ID … (put it in l1.env as L1_BLOCKCHAIN_ID)
set -a && . ./l1.env && set +a
python3 scripts/cb58-to-hex.py "$L1_BLOCKCHAIN_ID" "$L1_SUBNET_ID"
```

**Record:** `L1_SUBNET_ID`, `L1_BLOCKCHAIN_ID` (cb58 and hex), both tx IDs.

## Step 6. Node, phase 2 (5 min)

```bash
mkdir -p "data/avalanchego/configs/chains/$L1_BLOCKCHAIN_ID"
cat > "data/avalanchego/configs/chains/$L1_BLOCKCHAIN_ID/config.json" <<'EOF'
{ "pruning-enabled": false, "log-level": "info" }
EOF
docker compose --env-file l1.env up -d avalanchego    # recreated with AVAGO_TRACK_SUBNETS=$L1_SUBNET_ID
docker logs --tail 50 avago
```

`pruning-enabled: false` keeps historical state for Blockscout (cheap on a new chain).

## Step 7. Convert to L1 (5 min + bootstrap wait)

Irreversible. Check the manager address and the cb58 blockchain ID before pressing enter.

```bash
platform-cli subnet convert-to-l1 \
  --subnet-id "$L1_SUBNET_ID" \
  --chain-id "$L1_BLOCKCHAIN_ID" \
  --manager 0xfacade0000000000000000000000000000000000 \
  --validators 127.0.0.1:9650 \
  --validator-balance 1.0 \
  --key-name lockstep --network fuji
```

`--validators 127.0.0.1:9650` makes the CLI read NodeID + BLS key + PoP from our node (manual mode:
`--validator-node-ids/--validator-bls-public-keys/--validator-bls-pops`).

**Record:** `CONVERT_TX_ID` (if not printed: `curl -s "https://data-api.avax.network/v1/networks/fuji/blockchains/p-chain/transactions?addresses=P-fuji1…&txTypes=ConvertSubnetToL1Tx" | jq '.transactions[0].txHash'`).

Wait until both are bootstrapped and the chain answers:

```bash
watch -n 15 'L1_SUBNET_ID=$L1_SUBNET_ID L1_BLOCKCHAIN_ID=$L1_BLOCKCHAIN_ID ./scripts/status.sh'
# expect: P bootstrapped true, L1 bootstrapped true, eth_chainId 0x31774, validator balance ~1e9 nAVAX
```

**Record:** `validationID`.

## Step 9. Public TLS RPC (10 min)

```bash
docker compose --env-file l1.env --profile public up -d caddy
curl -s "https://$RPC_HOST/rpc" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}'    # {"result":"0x31774"}
```

Public endpoints: `https://$RPC_HOST/rpc`, `wss://$RPC_HOST/ws` (also `/ext/bc/<id>/rpc`). Admin/info/P-Chain
APIs are not exposed. If certificate issuance fails on sslip.io, switch `RPC_HOST`/`EXPLORER_HOST` to a real
domain or DuckDNS and recreate Caddy.

## Step 10. ICM relayer (15 min)

```bash
./scripts/render-relayer-config.sh                    # -> ./relayer/config.json (no key inside)
cast send "$ICM_RELAYER_ADDR" --value 1ether --private-key "$PRIVATE_KEY" \
  --rpc-url https://api.avax-test.network/ext/bc/C/rpc   # C-Chain gas for L1 -> C deliveries
read -s RELAYER_PRIVATE_KEY && export RELAYER_PRIVATE_KEY
docker compose --env-file l1.env --profile icm up -d relayer
docker logs -f icm-relayer                            # both sources subscribed, no "insufficient stake" loops
curl -s localhost:8080/health
```

The relayer listens to TeleporterMessenger on both chains and delivers in both directions. On the L1 its
address must be on the txAllowList (genesis does that) and hold STEP (genesis does that).

## Step 11. Smoke tests (10 min)

```bash
export L1_RPC="https://$RPC_HOST/rpc"
./scripts/smoke-test.sh                               # read-only: chainId, P-256 ...01 / empty, Teleporter, warp
CONFIRM=1 ./scripts/smoke-test.sh                     # + Teleporter C-Chain -> L1, waits for messageReceived
CONFIRM=1 REVERSE=1 ./scripts/smoke-test.sh           # + L1 -> C-Chain
```

**Record:** the send tx hashes, the messageIDs and delivery seconds (README 3.2 and the 3–6 s target in the brief).
The relayer's delivery tx on the L1 is a real L1 transaction for `demoTransactions`.

## Step 8. ValidatorManager (15 min, off the critical path)

```bash
cd ~/lockstep-l1/scripts && npm install
export L1_RPC="http://127.0.0.1:9650/ext/bc/$L1_BLOCKCHAIN_ID/rpc" CONVERT_TX_ID=…
node init-validator-manager.mjs                       # read-only: checks the conversion tx, test-aggregates signatures
CONFIRM=1 node init-validator-manager.mjs             # deploy impl + upgradeAndCall + initializeValidatorSet
```

**Record:** ValidatorManager implementation address and the 3–4 tx hashes; proxy `0xfacade…` is the manager
address. If Glacier aggregation fails, run a local aggregator and retry with `AGGREGATOR=http://127.0.0.1:8090`:

```bash
mkdir -p ~/sigagg && echo '{"log-level":"info","info-api":{"base-url":"https://api.avax-test.network"},"p-chain-api":{"base-url":"https://api.avax-test.network"},"api-port":8090}' > ~/sigagg/config.json
docker run -d --name sigagg --network host -v ~/sigagg:/cfg avaplatform/signature-aggregator:v0.6.1 --config-file /cfg/config.json
```

If the SDK script fails: Builder Console `https://build.avax.network/console/permissioned-l1s/validator-manager-setup`
with Core holding the admin key (it detects the genesis proxy).

## Step 12. Blockscout (30 min, optional)

```bash
# Generate once and keep in a root-only file on the VPS (NOT in the repo); the DB password must stay the same.
umask 077; printf 'BLOCKSCOUT_DB_PASSWORD=%s\nBLOCKSCOUT_SECRET_KEY_BASE=%s\n' "$(openssl rand -hex 16)" "$(openssl rand -hex 64)" > ~/.lockstep-secrets
set -a && . ~/.lockstep-secrets && set +a
docker compose --env-file l1.env --profile explorer up -d
docker logs -f blockscout-backend                     # migrations, then block import
```

Open `https://$EXPLORER_HOST`. If it is not up by 12:30, drop it and use `https://subnets-test.avax.network`
(Avalanche explorer, P-Chain view of the subnet/validators) as a stopgap; check that the page shows our subnet
before putting it in `hackathon.json` (not verified).

## Step 13. Wire LOCKSTEP to the L1 (team)

```bash
cd contracts
MONEY_CHAIN_BLOCKCHAIN_ID=0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5 \
  forge script script/DeployDevice.s.sol --rpc-url "https://$RPC_HOST/rpc" --broadcast
```

- On the L1, `LockRegistry` trusts source `0x7fc93d85…10d5` (Fuji C-Chain, 32-byte blockchain ID) and sender
  = the C-Chain pool's Teleporter notifier (`setRemote`).
- On C-Chain, the notifier sends to `destinationBlockchainID` = **`L1_BLOCKCHAIN_ID` in hex**, not 202612.
- Only `contractDeployerAllowList` admins can deploy and only allowlisted EOAs can transact on the L1.

---

## Record sheet

| Item | Value |
|---|---|
| Subnet ID (cb58) | |
| Blockchain ID (cb58 / hex) | |
| EVM chainId | 202612 (`0x31774`) |
| CreateSubnetTx / CreateChainTx / ConvertSubnetToL1Tx | |
| NodeID / BLS public key / validationID | |
| Validator balance at start | 1.0 AVAX (~22 days at 512 nAVAX/s) |
| ValidatorManager proxy / implementation | `0xfacade0000000000000000000000000000000000` / |
| TeleporterMessenger (L1, genesis) | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` |
| ICM relayer address | |
| RPC URL / WS URL | `https://<RPC_HOST>/rpc` / `wss://<RPC_HOST>/ws` |
| Explorer URL | `https://<EXPLORER_HOST>` |
| Teleporter C -> L1 test: tx, messageID, seconds | |

`hackathon.json` (fill real values only after they answer):

```json
"l1Bonus": true,
"l1": {
  "name": "LOCKSTEP Device Chain",
  "chainId": 202612,
  "rpcUrl": "https://<RPC_HOST>/rpc",
  "explorer": "https://<EXPLORER_HOST>",
  "gasToken": "STEP",
  "whyNotCChain": "Device heartbeats are high-frequency writes from enrolled phones. Our L1 allowlists who can transact (TxAllowList), pays gas in an operator-minted token instead of AVAX (NativeMinter + RewardManager), fixes fees (FeeManager) and keeps device telemetry off the public C-Chain. Money stays on C-Chain; payments unlock devices via ICM."
}
```

Also add the L1 contracts to `deployments` with `"chainId": 202612` and at least one L1 transaction to
`demoTransactions` (the checker fails `l1Bonus` without one). Keep `"network": "fuji"`.

README 3.3 rows: Name / chain ID `LOCKSTEP Device Chain / 202612`; RPC URL; Explorer; Gas token, validators,
allowlists: `STEP (operator-minted via NativeMinter); 1 PoA validator on our VPS (NodeID-…), ValidatorManager at
0xfacade…; TxAllowList + ContractDeployerAllowList (2 admins), FeeManager (1 gwei floor), RewardManager, Warp/ICM
with TeleporterMessenger v1`; Why not C-Chain: the `whyNotCChain` text.

---

## Go/no-go at 18:00

GO only if all hold:

1. `https://<RPC_HOST>/rpc` answers `0x31774` from outside the VPS (laptop and phone network).
2. `smoke-test.sh` read-only checks all PASS (P-256 `…01` on the L1).
3. Teleporter C-Chain -> L1 delivered by our relayer 3 times in a row, each under 60 s.
4. Validator balance > 0.5 AVAX (`status.sh`).
5. Device contracts deployed on the L1 and one LOCKSTEP repay -> unlock passes end to end.

NO-GO: keep everything on Fuji C-Chain with the local notifier (`0x100` exists there too), set `l1Bonus: false`,
and say so in the README.

## Fallbacks and gotchas

| Problem | Fix |
|---|---|
| P-Chain sync slow | It started at 09:25; do steps 3–7 meanwhile. Conversion does not need the node bootstrapped; only block production does. |
| L1 does not bootstrap after conversion | Port 9651 reachable? `nc -vz $VPS_IP 9651` from the laptop. `AVAGO_PUBLIC_IP` correct? `AVAGO_TRACK_SUBNETS` set (check `docker inspect avago`)? |
| `chain create` rejects genesis | Re-run `render-genesis.sh` (it validates JSON/size); compare with the Console's genesis builder output. Last resort: drop `feeManagerConfig`/`rewardManagerConfig`, keep warp and allowlists. |
| Teleporter missing on the L1 | Predeploy is in genesis; if somehow absent use the keyless v1.0.0 tx: needs 10 STEP at `0x618FEdD9…DfaC`, that address on txAllowList + deployerAllowList (via the precompile admin), and the node's chain config `"allow-unprotected-txs": true` (or the tx hash in `allow-unprotected-tx-hashes`). |
| Relayer cannot get signatures for L1 -> C | Our validator must be reachable on 9651; the relayer runs with host networking. |
| Relayer cannot get signatures for C -> L1 | Needs `requirePrimaryNetworkSigners: true` (set) and Fuji public P-Chain/info APIs. |
| Relayer tx rejected on the L1 | Relayer address not on txAllowList or no STEP: an admin calls `setEnabled` on `0x0200…0002` / mints STEP via `0x0200…0001`. |
| Validator balance running low | `platform-cli l1 increase-validator-balance --validation-id <id> --balance 1 --network fuji`. At 0 the validator is deactivated and the L1 halts. |
| Lost admin keys | Allowlists freeze. Two admins are in genesis for this reason. |
