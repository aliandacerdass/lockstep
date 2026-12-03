# CLAUDE.md

Read [AGENTS.md](./AGENTS.md) first: it holds the instructions for every AI coding agent working in this repo (README structure, deployments, mocks, secrets). Read the hackathon rules at the start of every session: https://hackathon.4visiontalks.com/HACKATHON.md

This file adds the LOCKSTEP project context.

## Working rules

- Reply in the user's language (Turkish when they write Turkish). Code, commands and identifiers stay in English.
- **No AI attribution, ever.** Never add `Co-Authored-By: Claude…`, `Claude-Session: …`, "Generated with Claude Code" or similar to commits, PRs, tags or releases. AI use is disclosed only in README section 4 and `hackathon.json` → `aiTools`.
- Commits use the repository owner's git identity, conventional commit messages, one logical change per commit. Never rewrite history or force-push.
- Secrets live only in `.env` (gitignored). Use the Fuji-only deployer key from `.env`. Never print private keys.
- Fuji testnet only. No mainnet deploys, no submissions, no social posts. The humans submit.
- Write only what is true: no invented addresses, hashes, metrics or test results. Every mock is declared (README section 13, `hackathon.json` → `mocked`, the UI).
- Every function that moves funds has a test, including the failure path.

## Project: LOCKSTEP

**One-liner:** Hardware-signed phone heartbeats on Avalanche turn pay-as-you-go phone loans into collateral investors can verify, funded by a senior/junior USDC pool.

**Problem:** Pay-as-you-go phone lenders (M-KOPA, PayJoy-style; first market Kenya) use a remote device lock as their only collateral. Their investors cannot see whether the phones exist or whether the lock is enforced, so funding is expensive (often 18%+ including FX hedging) and slow. Onchain credit pools (e.g. Goldfinch) put the loan onchain but not the collateral.

**Solution:** LOCKSTEP is a funding and evidence rail beneath a licensed lender. It does not lend itself.
1. Investors deposit USDC into a senior tranche (KYC tier 1) or a junior first-loss tranche (tier 2). The lender puts at least 10% of the pool into the junior tranche.
2. A phone is enrolled with a hardware-backed P-256 key (Android Keystore, StrongBox/TEE). Key attestation is checked off-chain; the key is registered onchain. One device can back only one loan.
3. A loan is originated; principal goes straight to an allowlisted distributor, never to the lender.
4. The phone signs a daily heartbeat. The contract verifies it with Avalanche's P-256 precompile (`0x0100`, ACP-204). A sequence number and a recent block hash prevent replay and pre-signing.
5. If a payment is late, the contract computes the lock level from time and payments: notice → partial restriction → full restriction. The lender cannot lock early.
6. The borrower repays in USDC on C-Chain. A Teleporter (ICM) message tells the device chain, the lock lifts and the phone unlocks within seconds. When the loan closes, the lock is removed permanently.

## Architecture

- **C-Chain (Fuji, money):**
  - `InvestorRegistry`: KYC tier + expiry, ERC-7943-style `canTransfer`.
  - `SeniorVault` / `JuniorVault`: ERC-4626 vaults, `_decimalsOffset = 6`, value read from the pool.
  - `LockstepPool`: loan book, internal cash counter, NAV, loss waterfall, sends notifications.
  - `LoanNFT`: ERC-721 per loan, transferable only to the pool or the recovery address.
  - `OriginatorRegistry`: lenders, distributors, per-lender limits, model price caps.
- **Device chain (own Avalanche L1, gas token STEP; falls back to Fuji C-Chain if the L1 is not ready):**
  - `DeviceRegistry`: enroll, rotate key, revoke; no double financing.
  - `HeartbeatHub`: P-256-verified heartbeats and lock receipts.
  - `LockRegistry`: Teleporter receiver; computes `lockLevel`; disputes; `LateUnlock` events; unlock-only emergency role.
- **Pool → device chain:** a notifier adapter. Either a Teleporter notifier (cross-chain ICM) or a local notifier (same chain, used when the L1 is not available).
- **Phone:** Android Device Owner kiosk app (demo). In production the lock is applied by Google Device Lock Controller or Samsung Knox Guard. LOCKSTEP is the decision and evidence layer.
- **Relayer:** the phone signs with P-256; a relayer wraps the signature into a transaction, because Android Keystore cannot sign secp256k1.

## Consumer protection rules (enforced in code)

1. Only the financed device, only for that device's loan.
2. Restriction is gradual (notice → partial → full). Timings are a profile fixed per loan at origination and cannot be changed afterwards.
3. Always available, even when locked: emergency dialer, incoming calls and SMS, government alerts, the mobile-money/payment app. Partial restriction limits apps only.
4. Unlock within 1 hour of payment; a late unlock is recorded onchain (`LateUnlock`).
5. No personal data: no contacts, media or location permissions. Onchain only salted hashes. A new key per loan.
6. Cost caps at origination: total interest ≤ principal, a rate cap, fees fixed at signing.
7. When the loan closes, `closed` is terminal: the lock is removed permanently.
8. A dispute freezes the lock (level 0), with a time limit and a per-loan dispute limit.

**Fail-open, without an airplane-mode bypass:**
- The phone reads both the L1 lock level and the C-Chain pool `paidUntil`; if either says paid, it unlocks.
- The lock is a 72-hour lease: no chain contact for 72 hours lifts it.
- An emergency role can unlock everything but can never lock anyone.

No data wipe, ever; a lock is fully reversible.

## Known facts (verified on Fuji, 3–4 Dec 2026)

- Fuji C-Chain RPC: `https://api.avax-test.network/ext/bc/C/rpc` (chainId 43113).
- P-256 precompile `0x0000000000000000000000000000000000000100`: a valid signature returns 32 bytes `…01`; an invalid one returns **empty data without reverting** (the same as a chain without the precompile). Always check the return length; use OpenZeppelin `P256.verify` (it rejects high-s and has a Solidity fallback). A call costs about 31k gas.
- Heartbeat digest: Android `SHA256withECDSA` hashes the message itself, so the contract computes `sha256` of the exact signed bytes. The phone normalises to low-s.
- Circle test USDC: `0x5425890298aed601595a70AB815c96711a31Bc65` (6 decimals).
- TeleporterMessenger v1: `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` (on Fuji C-Chain; the same address on L1s with ICM enabled at genesis).
- Teleporter source IDs are 32-byte blockchain IDs, not EVM chain IDs.
- Subnet-EVM precompiles: DeployerAllowList `0x0200…0000`, NativeMinter `…0001`, TxAllowList `…0002`, FeeManager `…0003`, RewardManager `…0004`, Warp `…0005`.
- EIP-7702 is not live on Avalanche; use ERC-4337 if a smart account is needed.
- Builder Console managed nodes and relayers expire after about 3 days. The L1 validator runs on our own VPS.
- Verify on Fuji: `forge verify-contract <addr> <path:Name> --verifier-url https://api.routescan.io/v2/network/testnet/evm/43113/etherscan --etherscan-api-key verifyContract --chain 43113`.

## Repo layout

- `contracts/`: Foundry (solc 0.8.28, cancun), OpenZeppelin v5.7.0 and forge-std as submodules. Run `cd contracts && forge test`.
- `frontend/`: data room and demo app (Next.js + viem), deployed to Vercel.
- `README.md` and `hackathon.json`: keep in sync with every deploy (AGENTS.md rules 3–8).

## Mocks (declared)

- Mobile money → USDC (a button sends test USDC; production: Kotani Pay / Fonbnk).
- KYC provider (an admin sets tiers manually).
- Time scale in the demo profile (1 day = 30 s; contract parameter, same logic).
- Repossessed device resale value (stress-test parameter).

## Deadlines

- Fri 4 Dec 12:00: core flow on Fuji.
- Fri 13:00: pre-hackathon form (human).
- Fri 18:00: L1 + ICM go/no-go.
- Fri evening: feature freeze, README 8.1 filled.
- Sat 5 Dec 13:00: demo must work.
- Sat 16:30 Istanbul: submission (human).
