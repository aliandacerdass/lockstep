# LOCKSTEP

**Hardware-signed phone heartbeats on Avalanche turn pay-as-you-go phone loans into collateral investors can verify, funded by a senior/junior USDC pool.**

---

## 1. At a glance

| | |
|---|---|
| **Event** | DeFi Hackathon · 4Vision × Team1 Türkiye · 2–5 Dec 2026 · Arkhaus İstanbul |
| **Challenge / track** | Lending & Yield, Real-World Assets |
| **Short description** | Pay-as-you-go phone lenders in emerging markets use a remote device lock as their only collateral, but the investors funding them cannot see whether the phones exist or whether the lock rules are applied. LOCKSTEP verifies a daily hardware-signed heartbeat from every financed phone with Avalanche's P-256 precompile, computes the lock level from rules fixed in a contract, and funds the loans from a senior/junior USDC pool whose loss waterfall is onchain. |
| **Repository** | https://github.com/sayweer/lockstep |
| **Live demo** | https://lockstep-omega.vercel.app/ (Vercel: data room, demo console and the phone relayer API `/api/relay/*`; reads Fuji directly) |
| **Demo video** | TODO (team): public link, 2.5 minutes at most |
| **Pitch deck** | N/A |
| **Network** | Avalanche Fuji (43113). Own L1 "LOCKSTEP Device Chain" (chain ID 202612) in progress, see section 3.3 |
| **L1 bonus claimed** | No (not yet; claimed only if the L1 and ICM path run in the demo) |
| **Tech stack** | Solidity 0.8.28, Foundry, OpenZeppelin 5.7 (ERC-4626, P256), Avalanche P-256 precompile, Teleporter/ICM, Next.js, viem, wagmi |
| **Team** | Seyit Ali Değirmen, Ali Andaç Erdaş, Barış, see [Team](#14-team) |
| **Status** | Working end to end on Fuji C-Chain: tranche deposits, device enrollment, loan origination, P-256 heartbeat, lock ladder and repayment unlock are live and verified. Mobile money and KYC are mocked (section 13) |

## 2. Event partner technologies

**Partner(s) of this event:** Avalanche (main). DT Cloud and Boundless (supporters).

**Did you use the partner's products?** Yes: Avalanche C-Chain, the P-256 precompile (ACP-204), Teleporter/ICM and the Avalanche MCP server. DT Cloud and Boundless were not needed.

**What Avalanche does in this product:**
- **Device heartbeats are verified natively.** Android Keystore only signs with the P-256 curve. Avalanche's precompile at `0x0100` verifies those signatures inside the contract for about 31k gas per call (measured on Fuji), so the phone's secure hardware signs directly into the loan book.
- **Money and device traffic are separated.** Money lives on C-Chain, where USDC and investors are. Device traffic (millions of small writes at scale) is designed for an own Avalanche L1 with an allowlist, an operator-minted gas token and fixed fees. Payments on C-Chain unlock devices on the L1 through Teleporter (ICM).

**What you would lose on another EVM chain:**
- The P-256 precompile also exists on some other chains, so that part alone is portable.
- What is Avalanche-specific is the planned split into a permissioned device L1 that pays gas in its own token with a fixed fee model, talks to C-Chain liquidity over native ICM with no third-party bridge, and costs about 1.33 AVAX per validator per month.

| Partner | Product | What it does in your project | How central is it? |
|---|---|---|---|
| Avalanche | C-Chain (Fuji) | Hosts the pool, tranches, loan NFT and (fallback mode) the device contracts | Core |
| Avalanche | P-256 precompile (ACP-204, `0x0100`) | Verifies hardware-signed phone heartbeats onchain | Core |
| Avalanche | Teleporter / ICM | `TeleporterNotifier` and `LockRegistry.receiveTeleporterMessage` carry "paid" messages from C-Chain to the device L1 | Core for the L1 version (built and tested, not yet live) |
| Avalanche | Own L1 (Subnet-EVM precompiles) | Planned device chain: TxAllowList, NativeMinter, FeeManager, RewardManager, Warp | Supporting (in progress) |
| Avalanche | Avalanche MCP server | Docs, CLI and RPC lookups while building | Minor |

**Bonus tasks attempted:** L1 bonus in progress (section 3.3). Claimed only if L1 transactions run in the demo.

## 3. Onchain deployments

All contracts are deployed after kickoff, verified on Routescan/Snowtrace, and listed in [`deployments/fuji.json`](deployments/fuji.json) and `hackathon.json`.

### 3.1 Contracts

| Network | Contract / purpose | Address | Explorer link | Verified source |
|---|---|---|---|---|
| Avalanche Fuji | LockstepPool: loan book, NAV, loss waterfall, notifications | `0xeB30C9Cbf7d76388da5f58527ca18B965E0352a7` | https://testnet.snowtrace.io/address/0xeB30C9Cbf7d76388da5f58527ca18B965E0352a7 | Yes |
| Avalanche Fuji | SeniorVault: ERC-4626 senior tranche (KYC tier 1) | `0x60268000638206471b80666D7a524081261CD64E` | https://testnet.snowtrace.io/address/0x60268000638206471b80666D7a524081261CD64E | Yes |
| Avalanche Fuji | JuniorVault: ERC-4626 first-loss tranche (KYC tier 2) | `0xb39Ac887Ab93c6090D6C1b3e2Ddab62665055C12` | https://testnet.snowtrace.io/address/0xb39Ac887Ab93c6090D6C1b3e2Ddab62665055C12 | Yes |
| Avalanche Fuji | LoanNFT: ERC-721 per loan, restricted transfers | `0x9c7838944135Cf7AafB675CA56b68Df4cf2E866E` | https://testnet.snowtrace.io/address/0x9c7838944135Cf7AafB675CA56b68Df4cf2E866E | Yes |
| Avalanche Fuji | InvestorRegistry: KYC tiers and expiry | `0x478bf71f21144A770808C3af2015912e27Ac0FC5` | https://testnet.snowtrace.io/address/0x478bf71f21144A770808C3af2015912e27Ac0FC5 | Yes |
| Avalanche Fuji | OriginatorRegistry: lenders, distributors, limits, price caps | `0xFF2470E38823234048CCC0C93984BD5e7DFA03B5` | https://testnet.snowtrace.io/address/0xFF2470E38823234048CCC0C93984BD5e7DFA03B5 | Yes |
| Avalanche Fuji | LocalNotifier: pool → LockRegistry on the same chain (L1 fallback) | `0x539e240EC3a94eD18CFC0970346d520cD09e7E0B` | https://testnet.snowtrace.io/address/0x539e240EC3a94eD18CFC0970346d520cD09e7E0B | Yes |
| Avalanche Fuji | DeviceRegistry: hardware P-256 keys, no double financing | `0xe20aBe447C02137725F66D1aDDe7f3C57636a507` | https://testnet.snowtrace.io/address/0xe20aBe447C02137725F66D1aDDe7f3C57636a507 | Yes |
| Avalanche Fuji | HeartbeatHub: P-256-verified heartbeats and lock receipts | `0x7148D7a9116e1a7A177df20B47078dd872a42216` | https://testnet.snowtrace.io/address/0x7148D7a9116e1a7A177df20B47078dd872a42216 | Yes |
| Avalanche Fuji | LockRegistry: lock levels, disputes, late unlocks, emergency unlock | `0xCC1F6eA1e183Bd91c7a5DE7006820f6075072F91` | https://testnet.snowtrace.io/address/0xCC1F6eA1e183Bd91c7a5DE7006820f6075072F91 | Yes |

`LoanNFT` is created by the `LockstepPool` constructor, so its deploy transaction is the pool's deploy transaction.

The pool uses the organizers' Fuji test USDC `0x4B0a3494DfE605bEDD545c5c16e6282Ad79e562a` (6 decimals), claimable from the hackathon faucet `0x68Eb26CF201262cAd4cdE1749783027CD0b8b539`.

### 3.2 Transactions the demo shows

| What happens | Network | Explorer link |
|---|---|---|
| Investor deposits 200 USDC into the junior (first-loss) tranche | Avalanche Fuji | https://testnet.snowtrace.io/tx/0x3c398eadc878159527ac3093d4e8db4eddd5e3498415ea59bb9b45f2711f9d00 |
| Investor deposits 600 USDC into the senior tranche | Avalanche Fuji | https://testnet.snowtrace.io/tx/0xd0ec5e51503327e6cf5aa266888b17fcf5dd4e0cb413159412b60f8994bb566f |
| Device P-256 public key is enrolled (software stand-in key, no attestation) | Avalanche Fuji | https://testnet.snowtrace.io/tx/0xb707d8dffb0646e3526ff04cdc44cc7eb5dbee6daa5741f0130fe2770556e2dc |
| Loan 1 is originated: 120 USDC phone price paid straight to the distributor, DEMO lock profile | Avalanche Fuji | https://testnet.snowtrace.io/tx/0xb47ada024f579b1fe40051c044bad1c5da033fd7bbe122df223bdfb031cf12a3 |
| Device heartbeat is verified onchain by the P-256 precompile | Avalanche Fuji | https://testnet.snowtrace.io/tx/0x0e54615343cae8de594dbaf5449f11b907c3e981930ae162e4195d53de0986b1 |
| Borrower pays the amount due; lock level goes from 3 to 0 (`Unlocked`) | Avalanche Fuji | https://testnet.snowtrace.io/tx/0xafa2ec83d66d5d34198462777954c13724f0a5e3149f14d056c5a6e6f8b5d6ca |
| Relayer enrolls a second device key through /api/relay/enroll | Avalanche Fuji | https://testnet.snowtrace.io/tx/0x6092341c0ebe0504141203cbf1c8cba24acdafd223ace7fd2c497048e0674bdc |
| Originate loan 2 on the KE-PAYGO profile (daily instalments, partial lock after 3 days, full after 7) | Avalanche Fuji | https://testnet.snowtrace.io/tx/0xad430f7ff68fc196a678cbac7755f952d2866274d8556dc500f9a0f951f0016f |
| Device-signed P-256 heartbeat relayed through /api/relay/heartbeat | Avalanche Fuji | https://testnet.snowtrace.io/tx/0xec2987397b9b93c73930c165a4dde9c7fe47fcfc87582d0a901d2db2b7b8c715 |
| Anyone re-sends loan 2's state to the device chain (resync, repairs a lost notification) | Avalanche Fuji | https://testnet.snowtrace.io/tx/0xab760742c86f8fbe193b9341b5fc2ec768d84cced8005bed71abc54b36101480 |

Between the heartbeat and the repayment, `LockRegistry.lockLevel(1)` moved 0 → 1 → 2 → 3 as the DEMO profile's time steps passed (1 day = 30 seconds). The full run log comes from [`contracts/script/demo/e2e.sh`](contracts/script/demo/e2e.sh).

### 3.3 Own Avalanche L1

N/A for now: the device contracts currently run on Fuji C-Chain (fallback mode). The L1 is being set up from [`docs/l1/`](docs/l1/), with the go/no-go on 4 Dec at 18:00. This section and the L1 bonus are filled in only if L1 transactions run in the demo.

| | |
|---|---|
| **Name / chain ID** | LOCKSTEP Device Chain / 202612 (planned) |
| **RPC URL** | N/A until the validator is live |
| **Explorer** | N/A until the validator is live |
| **Gas token, validators, allowlists** | STEP (operator-minted via NativeMinter); validator on a team VPS; TxAllowList for relayers and lenders, ContractDeployerAllowList for the operator multisig |
| **Why not C-Chain** | Device heartbeats are high-frequency writes from enrolled phones. Our L1 allowlists who can transact (TxAllowList), pays gas in an operator-minted token instead of AVAX (NativeMinter + RewardManager), fixes fees (FeeManager) and keeps device telemetry off the public C-Chain. Money stays on C-Chain; payments unlock devices via ICM. |

## 4. Built at the event

- **First commit of the project:** 2026-12-04 02:42 (UTC+3), after kickoff (2026-12-02 19:00 UTC+3). No code from before kickoff; earlier work was research and planning only.
- **Open-source libraries / starter kits:** [OpenZeppelin Contracts v5.7.0](https://github.com/OpenZeppelin/openzeppelin-contracts) (ERC-4626, ERC-721, AccessControl, P256, SafeERC20), [forge-std v1.17.0](https://github.com/foundry-rs/forge-std) (`forge init`), Python `cryptography` for P-256 test vectors, Next.js, viem and wagmi for the frontend.
- **How you used AI:** Claude Code (with the Avalanche MCP server) for research, contract and test implementation, deployment scripts, the frontend and documentation. The team reviewed and directed the design; every deployed address and transaction above was produced and checked on chain.

---

## 5. Problem

Pay-as-you-go phone financing works: M-KOPA has 10 million customers and PayJoy 20 million, and handset cost is the main reason 3.1 billion people in mobile coverage stay offline (GSMA, 2026).

The weak point is funding:
- **Lenders pay a lot for money.** A typical PAYGo lender's blended cost of debt, including FX hedging, is often 18% or more (Persistent Energy, 2023).
- **Only the largest lenders get structured funding.** Mid-sized distributors cannot.
- **Investors cannot see the collateral.** The remote device lock is the only collateral, and investors rely on the lender's monthly report to know whether the phones exist and whether the lock is enforced. Onchain credit pools put loans onchain but not the collateral. In 2023–24, Goldfinch backers learned months later that about $2M had been moved out of one borrower's pool and that another pool would repay only about 42% of principal.

**Scenario.** Amina sells vegetables in Kisumu and wants a smartphone to take orders and get paid by M-Pesa. A shop offers it for a small deposit and a daily instalment. The shop's lender needs funding, and an investor abroad asks: "Do these phones exist, and do people actually pay?" Today the only answer is the lender's own report.

## 6. Solution

LOCKSTEP is a funding and evidence rail beneath a licensed lender. It does not lend itself.

1. **Investors fund the pool.** They deposit USDC into the senior tranche (lower risk, KYC tier 1) or the junior first-loss tranche (KYC tier 2). The lender keeps at least 10% of the pool in the junior tranche.
2. **The phone is enrolled.** A P-256 key is generated in the phone's secure hardware (Android Keystore, StrongBox/TEE). Key attestation is checked off-chain and the key is registered in `DeviceRegistry`. One device can back only one loan.
3. **The loan is originated.** `LockstepPool.originate` checks the lender's limit, the model price cap and the cost caps, then pays the phone price straight to an allowlisted distributor. A loan NFT is minted and the lock profile is fixed for the life of the loan.
4. **The phone checks in every day.** It signs a heartbeat with its hardware key. `HeartbeatHub` rebuilds the digest itself (chain ID, contract, device, loan, sequence number, recent block hash) and verifies the signature with the P-256 precompile.
5. **The contract decides the lock level, not the lender.** `LockRegistry.lockLevel` is computed from time and payments: notice, then partial restriction (apps only), then full restriction. Calls, SMS, the emergency dialer and the payment app always stay available.
6. **Paying unlocks the phone.** `repay` on C-Chain notifies the device chain, `lockLevel` returns 0, and the phone unlocks within seconds. When the loan is paid off it closes permanently.

**What makes it different:**
- **Collateral, not just credit, is verifiable.** Every financed phone proves it is alive with a hardware signature checked onchain, and investors read standard repayment metrics computed from onchain payments.
- **Consumer protection is enforced in code.** The lender cannot lock early, skip a step, or change a loan's profile; a dispute freezes the lock; an emergency role can only unlock. The rules follow the Reserve Bank of India's 2026 device-lock guidelines.

**Business model:**
- 10% of the interest paid to the senior tranche.
- An origination fee of at most 0.5%.
- A verification service at about $1–2 per device per year for phones financed outside the pool.

The rule we design to: our total fee must be smaller than the lender's funding saving. In the example in our design notes, the saving is about 4.8 points on a $6.6M senior pool, and our fee is about 44% of it.

## 7. Demo

| Overview (data room) | Borrower + phone simulator |
|---|---|
| ![Overview](docs/assets/overview.png) | ![Borrower](docs/assets/borrower.png) |
| **Devices** | **How it works** |
| ![Devices](docs/assets/devices.png) | ![How it works](docs/assets/how-it-works.png) |

**How to try it (under 2 minutes):**
1. Open the live demo and connect MetaMask or Core on Avalanche Fuji. Get test AVAX from https://build.avax.network/console/primary-network/faucet if needed.
2. **Overview:** see live pool value, senior and junior values, NAV, the junior buffer, "fresh collateral" (devices with a heartbeat in the last 24h) and the stress-test slider. At a 40% default rate the junior tranche absorbs the loss and the senior tranche stays whole.
3. **Devices:** see the enrolled device and its P-256-verified heartbeat, linked to Snowtrace.
4. **Borrower:** enter loan `1` to see `paidUntil`, the live lock level and the phone simulator. If the loan is overdue, "Pay amount due" sends test USDC. This stands in for mobile money and is marked as a mock. The lock level drops to 0.
5. **Invest:** "Get test USDC" claims from the hackathon faucet. Depositing needs a KYC tier; in the demo an admin sets tiers, which is mocked.

To replay the full onchain flow from a terminal, see `contracts/script/demo/e2e.sh` (section 11).

## 8. Architecture

```mermaid
flowchart LR
    Phone([Android phone<br/>Keystore P-256]) -- signed heartbeat --> Relayer[Relayer]
    Relayer --> Hub[HeartbeatHub<br/>P-256 precompile 0x0100]
    Phone -- polls lockLevel + paidUntil --> Locks
    subgraph DeviceChain[Device chain: own L1 planned, Fuji C-Chain today]
      DevReg[DeviceRegistry]
      Hub
      Locks[LockRegistry]
    end
    subgraph CChain[Avalanche C-Chain: money]
      Pool[LockstepPool] --> NFT[LoanNFT]
      Senior[SeniorVault ERC-4626] --> Pool
      Junior[JuniorVault ERC-4626] --> Pool
      Inv[InvestorRegistry] -.KYC tier.- Senior
      Inv -.KYC tier.- Junior
      Orig[OriginatorRegistry] -.limits, caps.- Pool
    end
    Investor([Investor]) --> Frontend[Next.js data room]
    Frontend --> Senior
    Frontend --> Junior
    Borrower([Borrower / mobile money]) -- repay USDC --> Pool
    Pool -- LocalNotifier today, TeleporterNotifier over ICM on the L1 --> Locks
    Locks --> DevReg
    Hub --> Locks
```

**Components**

| Component | Responsibility | Tech |
|---|---|---|
| LockstepPool | Loan book, interest-first repayment, `paidUntil`, NAV with delinquency provisioning, loss and recovery waterfall, fees, disputes, notifications | Solidity, OpenZeppelin |
| SeniorVault / JuniorVault | ERC-4626 tranches over USDC, tier-gated transfers, subordination rule, withdrawals limited by pool cash | OpenZeppelin ERC-4626 |
| LoanNFT | One ERC-721 per loan, transferable only to the pool or the recovery address | OpenZeppelin ERC-721 |
| InvestorRegistry / OriginatorRegistry | KYC tiers and expiry; lenders, distributors, limits, model price caps, first-loss minimum | Solidity |
| DeviceRegistry | Enroll, rotate and revoke device keys; one active loan per device | Solidity |
| HeartbeatHub | Verifies heartbeats and lock receipts with OpenZeppelin `P256.verify` (precompile with Solidity fallback) | Solidity |
| LockRegistry | Receives pool messages (Teleporter or local), computes lock levels, disputes, `LateUnlock`, unlock-only emergency role | Solidity |
| Notifiers | `LocalNotifier` (same chain) and `TeleporterNotifier` (ICM to the device L1) | Solidity, Teleporter v1 |
| Frontend | Data room, invest, devices, borrower and phone simulator | Next.js, viem, wagmi |
| Android app | Device Owner kiosk, Keystore key, heartbeat service, fail-open lock policy | Kotlin (`android/`) |
| Relayer | Wraps the phone's P-256-signed heartbeat and enrollment into Fuji transactions; cannot forge a heartbeat | Next.js route handlers, viem |

**Key flows:**
- **Repay → unlock.** `LockstepPool.repay(loanId, amount)` applies interest first, then principal, advances `paidUntil` by whole instalments, closes the loan when principal reaches zero, then calls the notifier with a `LockstepMessages` payment message carrying a per-loan sequence number.
- **Receiving side.** `LockRegistry` accepts only messages from Teleporter with the right source chain and sender, or from an allowlisted local notifier. It rejects stale sequence numbers, never moves `paidUntil` backwards, and emits `Unlocked`. `lockLevel` then returns 0, and the phone, polling every 1–2 seconds, leaves kiosk mode.

**Design decisions:**
1. **Lock level is computed, never stored**, from time, `paidUntil` and an immutable per-loan profile. No admin action can lock a paid-up device or skip a step.
2. **One wire format for two transports.** The pool talks to the device chain through a notifier adapter, so the same contracts run on Fuji C-Chain today and on our L1 over ICM by switching the notifier.
3. **No price oracle.** Values are USDC-denominated and computed from onchain payments. Delinquency is measured with the money chain's `block.timestamp`, never the phone's clock.

### 8.1 Security and risks

| Risk | Applies? | How it is handled | Test |
|---|---|---|---|
| Reentrancy | Yes | Checks-effects-interactions plus `nonReentrant` on every fund-moving function; state is updated before USDC transfers and notifier calls; `LockRegistry` binds the device after its state writes | `testFuzz_RepayNoReentrancy` |
| Oracle manipulation / stale prices | Partly | No price oracle: USDC is assumed $1, the phone is not priced as collateral, and delinquency uses money-chain `block.timestamp` only. Heartbeats must reference a block hash from the last 200 blocks | `test_RevertWhen_StaleAnchor` |
| Liquidation / insolvency / bad debt | Yes | Losses hit the junior tranche first; recoveries refill senior first; new senior deposits and junior withdrawals stop when the junior buffer is below 20%; withdrawals are limited by pool cash; default only after 90+ days overdue | `test_defaultJuniorAbsorbs`, `test_lossExceedsJunior`, `test_recoverySeniorFirst`, `test_subordinationBlocks`, `test_withdrawLimitedByCash`, `invariant_valuesSumToPool`, `invariant_balanceCoversCash` |
| Access control (admin, upgrade, pause) | Yes | No upgradeability; `AccessControlDefaultAdminRules`; no admin path to take funds; pause stops only new originations, never repay, withdraw or unlock; the emergency role can only unlock; per-loan lock profiles are immutable | `test_PauseKeepsRepayAndUnlock`, `test_EmergencyUnlockerCannotLock`, `test_ProfileImmutableAfterOrigination`, `test_forcedTransfer_onlyEnforcer` |
| Decimals and rounding | Yes | USDC has 6 decimals; vaults use `_decimalsOffset = 6`; `Math.mulDiv` with rounding in the vault's favour; senior plus junior value always equals pool value | `testFuzz_roundTrip`, `invariant_valuesSumToPool` |
| Front-running / MEV | Low | Heartbeats and receipts are bound to chain ID, contract, device, loan and sequence, so a relayed copy changes nothing; origination needs the ORIGINATOR role | `test_RevertWhen_SigFromOtherDomain`, `test_RevertWhen_HeartbeatSeqReused` |
| First-depositor / share inflation (vaults) | Yes | OpenZeppelin virtual shares, decimals offset 6, dead-shares seed at setup, cash tracked by an internal counter instead of `balanceOf` | `test_inflationAttack_unprofitable` |
| Signature malleability / precompile behaviour | Yes | OpenZeppelin `P256.verify` rejects high-s and falls back to Solidity if the precompile returns empty (the precompile returns empty instead of reverting on bad input) | `test_RevertWhen_HighS`, `test_FailWhen_PrecompileReturnsEmpty` |
| Double financing / forged ICM | Yes | `pubKeyHash ⇒ device` and `device ⇒ active loan` checks; Teleporter sender, 32-byte source chain ID and origin are all checked; replayed sequence numbers rejected | `test_RevertWhen_DeviceDoubleFinanced`, `test_RevertWhen_ICMUnauthorised`, `test_ICMReplay_paySeq` |
| Rooted phone / emulator | Yes (off-chain) | Android Keystore prevents key extraction, not misuse on a compromised OS. Enrollment relies on Google key attestation checked off-chain (verified boot, locked bootloader, TEE/StrongBox, app identity). The demo uses a software stand-in key without attestation, declared in section 13 | N/A (off-chain) |
| Impaired pool / tranche fairness | Yes | A tranche marked to zero takes no deposits (no free capture of a later recovery); a zero-amount redeem cannot change the senior claim; protocol fees are not paid while the senior tranche is impaired; a cured default is valued as performing again | `test_juniorDepositsCloseWhileJuniorValueIsZero`, `test_zeroRedeemCannotWipeSeniorClaim`, `test_RevertWhen_CollectFeesWhileSeniorImpaired` |
| Lender exits its first loss | Yes | A lender with loans outstanding cannot transfer or redeem junior shares below the minimum first-loss share of pool value | `test_RevertWhen_LenderTransfersFirstLossAway`, `test_RevertWhen_LenderRedeemsBelowFirstLoss` |
| Lost, late or out-of-order pool → device messages | Yes | Every message carries the loan's full snapshot and the newest sequence wins; anyone can call `resync(loanId)` to re-send the current state; a written-off loan stays repayable, so a lock can always be lifted by paying; a dispute freezes the lock for at least 24 hours | `test_resyncDeliversALostCloseNotification`, `test_newerPaymentMessageCarriesTheDispute`, `test_writtenOffLoanCanStillBePaidAndUnlocks` |
| Known limits (not fixed) | Yes | (1) The `LockRegistry` admin can re-point the notifier, so the admin (a multisig in production) is trusted not to forge loan state; the emergency role stays unlock-only. (2) In Teleporter mode origination is not atomic with the device bind: funds leave C-Chain before the device chain accepts the device (atomic in local mode). (3) Heartbeats are evidence for investors; they do not feed NAV or the lock, and on a chain that produces blocks only on demand several pre-signed heartbeats could share one anchor block. (4) The relayer is gated by a shared token, not per-device authentication. | n/a |

**Static analysis:** Slither 0.11 on `src/` (excluding libraries, tests and scripts). The reentrancy-ordering finding in `LockRegistry` was fixed. The 5 remaining medium findings are strict-equality checks on loan state (for example `principal == 0` to close a loan), which are intended. Foundry: 108 tests pass, including fuzz and invariant tests.

## 9. Tech stack

| Layer | Technology | Why this choice |
|---|---|---|
| Contracts | Solidity 0.8.28, Foundry, OpenZeppelin 5.7 | Audited building blocks (ERC-4626, ERC-721, AccessControl, P256) and fast fuzz/invariant testing |
| Frontend | Next.js, TypeScript, Tailwind, viem, wagmi | Reads directly from chain, no backend needed, deploys to Vercel |
| Backend / indexing | None (frontend reads events with `getLogs`) | Fewer moving parts for a live demo |
| Oracles / data | None | USDC-denominated, payment-based metrics; no price feed needed |
| AI / ML | N/A | The product has no AI component |
| Blockchain | Avalanche Fuji C-Chain, P-256 precompile, Teleporter/ICM, Subnet-EVM L1 (planned) | Native hardware-signature verification and a cheap permissioned device chain bridged to C-Chain liquidity |

## 10. AI and agents

N/A: the product has no AI component. AI was used only to build it (section 4).

## 11. Getting started

**Prerequisites:**
- Foundry (forge 1.x).
- Node.js 22+ for the frontend.
- Python 3 with `cryptography` for the P-256 signer.
- A wallet with Fuji test AVAX from https://build.avax.network/console/primary-network/faucet.

```bash
git clone --recursive https://github.com/sayweer/lockstep.git lockstep
cd lockstep
cp .env.example .env            # add your own Fuji-only key
cd contracts && forge build && forge test
# deploy (Fuji): device contracts first, then money contracts pointing at LockRegistry
forge script script/DeployDevice.s.sol:DeployDevice --rpc-url fuji --broadcast --verify
LOCK_REGISTRY=<LockRegistry address> forge script script/DeployMoney.s.sol:DeployMoney --rpc-url fuji --broadcast --verify
# frontend
cd ../frontend && npm install && npm run dev
```

**Environment variables:**

| Variable | Required | What it is for |
|---|---|---|
| `FUJI_RPC_URL` | Yes | Fuji RPC endpoint |
| `PRIVATE_KEY` | Only to deploy | Fuji-only deployer key |
| `DEPLOYER_ADDRESS` | No | Address of the deployer key (convenience) |
| `LOCK_REGISTRY` | Only for `DeployMoney` | LockRegistry address the LocalNotifier targets |
| `USDC` | No | Override the test USDC (default: organizers' Fuji USDC) |
| `TELEPORTER`, `MONEY_CHAIN_BLOCKCHAIN_ID`, `LOCAL_NOTIFIER` | No | Device deploy options for the L1/ICM setup |
| `DEMO_DEVICE_P256_KEY` | Only for `e2e.sh` | Software P-256 key standing in for the phone in the scripted demo |

**Tests:** run `cd contracts && forge test`. 108 tests cover every fund-moving path and its failure path:
- deposits, withdrawals and subordination
- originate, repay and waterfall, default, write-off and recovery
- KYC transfer rules and the loan NFT
- notifier messages, P-256 heartbeats with real signatures (`vm.signP256`)
- lock ladder, disputes, ICM authorization and replay
- emergency unlock
- invariants: senior plus junior equals pool value; the balance covers cash

**Scripted end-to-end demo on Fuji:** `contracts/script/demo/e2e.sh` deposits, enrolls a device, originates a loan, sends a signed heartbeat, waits for the lock ladder and repays.

## 12. Project structure

```text
.
├── contracts/
│   ├── src/money/        LockstepPool, Senior/JuniorVault, LoanNFT, registries, notifiers
│   ├── src/device/       DeviceRegistry, HeartbeatHub, LockRegistry
│   ├── src/libraries/    LockstepMessages (pool → device-chain wire format)
│   ├── src/interfaces/   notifier, local receiver, Teleporter v1, pool view
│   ├── test/             money/ and device/ test suites (108 tests)
│   └── script/           deploy scripts, P-256 signer (p256/), demo e2e (demo/)
├── frontend/             Next.js data room, demo console and relayer API
├── android/              Kotlin Device Owner app
├── deployments/fuji.json addresses, deploy and demo transactions
├── docs/l1/              own L1 setup kit (genesis, relayer, runbook)
├── hackathon.json        facts for the jury and the judge tool
└── CLAUDE.md, AGENTS.md  instructions for AI coding agents
```

## 13. What works, what does not

| Feature | Status | Notes |
|---|---|---|
| Senior/junior ERC-4626 tranches, KYC-gated, subordination | ✅ Working | Live on Fuji |
| Loan origination paid to the distributor, cost caps, one loan per device | ✅ Working | Live on Fuji |
| P-256 heartbeat verified onchain | ✅ Working | Live on Fuji via precompile `0x0100` |
| Lock ladder from immutable per-loan profiles, repay → unlock | ✅ Working | Live on Fuji (DEMO profile: 1 day = 30 s) |
| Disputes, late-unlock record, unlock-only emergency role | ✅ Working | Tested; available on Fuji |
| NAV, loss waterfall, default and recovery | ✅ Working | Tested; default needs 90+ real days, so it is not shown live |
| Data room, demo console and relayer API | ✅ Working | Live at https://lockstep-omega.vercel.app/; the relayer (`/api/relay/enroll`, `/api/relay/heartbeat`) is tested on Fuji: a signed heartbeat was relayed (tx `0xec2987397b9b93c73930c165a4dde9c7fe47fcfc87582d0a901d2db2b7b8c715`); a tampered signature, a device without a loan, a missing relay token and a repeat within 10 s were rejected |
| Own L1 + Teleporter (ICM) path | 🟡 Partial | Contracts built and tested; L1 setup kit in `docs/l1/`; not live yet |
| Android Device Owner app | 🟡 Partial | Built (`android/`, 22 unit tests, heartbeat bytes match the contract digest); kiosk and emergency-call behaviour still to be tested on the real phone |
| Phone relayer (`/api/relay/enroll`, `/api/relay/heartbeat`) | ✅ Working | Tested against Fuji: enrollment and a P-256 heartbeat relayed, bad signature rejected; needs a server deploy for the phone |
| Mobile money → USDC | 🧪 Mocked | The borrower pays test USDC directly; production would use Kotani Pay or Fonbnk |
| KYC provider | 🧪 Mocked | An admin sets investor tiers manually |
| Time scale | 🧪 Mocked | DEMO profile uses 1 day = 30 s; same contract logic as real profiles (KE-PAYGO, IN-RBI) |
| Repossessed device resale value | 🧪 Mocked | Stress-test parameter in the data room |
| Device key attestation | 🧪 Mocked | The demo device is a software P-256 key enrolled without attestation |

**Known limitations:**
- The contracts are not audited.
- The lock receipt proves our app reports the lock; it does not prove the screen is unusable. In production the lock is applied by Google Device Lock Controller or Samsung Knox Guard.
- Attestation proves the device is real, not that the borrower is.
- FX risk stays with the lender.
- The NAV loop is capped at 100 active loans.

**Next steps (3 months):**
1. A testnet pilot with anonymised data from one mid-sized Kenyan PAYGo distributor.
2. A Device Lock Controller or Knox Guard integration partner.
3. An audit through the Avalanche audit programme.
4. An ERC-7540 withdrawal queue.
5. A Team1 Mini Grant, then the Accelerator.

## 14. Team

| Name | Role in this project | GitHub | Contact (X / LinkedIn) |
|---|---|---|---|
| Seyit Ali Değirmen | Lead: contracts, Avalanche L1 and ICM, deployment | [sayweer](https://github.com/sayweer) | N/A |
| Ali Andaç Erdaş | Contracts, Android app, data room, README | TODO (team): GitHub handle | TODO (team) |
| Barış | Phone setup, demo video, pitch and Q&A | TODO (team): GitHub handle | TODO (team) |

**After the hackathon:** yes. We plan to run a testnet pilot with a Kenyan PAYGo distributor and apply for Team1 grants.

## 15. Anything else

**Answers to the questions judges usually ask:**
- **What is real, what is mocked?** Real: pool, tranches, loan NFT, device registry, P-256 heartbeat verification on Fuji, lock ladder and repay-unlock. Mocked: mobile money, KYC provider, demo time scale, resale value and device attestation (section 13).
- **Why a blockchain instead of a database?** The database belongs to the lender. Here the collateral's liveness is proven by hardware signatures, and the lock rules and loss order are code that the lender cannot change, so an investor anywhere can check them without trusting the lender.
- **Is locking a phone ethical or legal?** Regulators allow it with limits. The Reserve Bank of India's 2026 guidelines allow locking financed phones from 2027 with strict safeguards, and Kenya licenses asset financing. We encode those safeguards:
  - only the financed device
  - gradual restriction
  - calls, SMS, the emergency dialer and the payment app always available
  - unlock within an hour, with late unlocks recorded
  - no personal data
  - dispute freezes the lock
  - closed is final
- **Fail-open.** The phone unlocks if either the pool or the device chain says the loan is paid, and a 72-hour lease lifts the lock if the phone cannot reach the chain.
- **Who takes the first loss?** The junior tranche, where the lender keeps at least 10% of the pool. At a 40% default rate in our stress example the senior tranche is untouched.
- **Isn't this PayJoy plus a blockchain?** PayJoy-style lenders lock phones from a server you must trust, and onchain credit pools put the loan onchain but not the collateral. LOCKSTEP makes the collateral itself verifiable. Large lenders are potential customers, not rivals.
- **Why Turkey is not the first market:** consumer phone credit there is capped at 12 months, and paying with crypto is prohibited. Kenya licenses PAYGo asset financing and has M-Pesa-to-USDC ramps on Avalanche.

## 16. License

MIT, see [LICENSE](LICENSE).

---

<sub>Built at the DeFi Hackathon by 4Vision × Team1 Türkiye. Started from the DeFi Hackathon template, based on the <a href="https://github.com/Team1-Turkiye/hackathon-template">Team1 Türkiye hackathon template</a>.</sub>
