# LOCKSTEP frontend

Data room and demo console for LOCKSTEP on Avalanche Fuji. No backend: every number is read from the
contracts, and every event comes from chain logs.

## Pages

| Route | What it shows |
|---|---|
| `/` | Overview (data room): capital structure, collateral integrity, repayment metrics, stress test |
| `/invest` | KYC tier, test USDC faucet, deposit and withdraw in the senior or junior vault |
| `/devices` | Enrolled devices, last heartbeat, lock level, heartbeat and lock-receipt log |
| `/borrower` | One loan polled every 2 s, pay amount due, fail-open check, phone simulator |
| `/how-it-works` | Architecture, the 8 consumer rules, mocks, verified contracts, demo transactions |

## Stack

Next.js 16 (App Router, TypeScript strict), Tailwind CSS 4, viem 2, wagmi 3 with the injected
connector (MetaMask, Core), TanStack Query 5. Versions are pinned exactly in `package.json`.

## Run

```bash
cd frontend
npm ci
npm run dev        # http://localhost:3000
npm run build      # production build, includes type check
npm run lint       # eslint (next core-web-vitals + typescript)
npm run typecheck  # tsc --noEmit
```

Node 20.9 or newer.

## Configuration

- Addresses: `src/config/fuji.json` is a copy of `/deployments/fuji.json`. After a redeploy, copy the
  file again (`cp ../deployments/fuji.json src/config/fuji.json`). `src/config/contracts.ts` reads it;
  event indexing starts at its `deploymentBlock`.
- ABIs: `src/abi/*.ts` are generated from `contracts/out/<File>.sol/<Name>.json` after `forge build`.
  Regenerate them when a contract interface changes.
- Optional env overrides (all `NEXT_PUBLIC_*`, see `.env.example`): RPC URL, log API URL (or `off`),
  start block, RPC log chunk size. Nothing is required.

## How the metrics are computed

- **Pool numbers** (pool value, senior, junior, cash, NAV, active loans): one multicall pinned to a
  single block, shown as "computed at block N" with a Snowtrace link.
- **Fresh collateral**: principal of active loans whose device sent an accepted heartbeat in the last
  24 h (block time), divided by outstanding principal. Last heartbeat per device comes from
  `HeartbeatHub.Heartbeat` events, joined to `LockstepPool.getLoan(id).deviceId`; if the event index
  is unavailable it falls back to `HeartbeatHub.status(deviceId).lastSeen`, which only a verified
  heartbeat writes.
- **Dark receivables**: principal with no heartbeat for 24 h and past `paidUntil`, over outstanding.
- **Lock distribution**: `LockRegistry.lockLevel(loanId)` per active loan.
- **Repayment** (GOGLA PAYGo PERFORM 2026 style, payment data only): RR plan vs paid = sum of
  `InstallmentPaid` amounts / instalments due by block time; RAR30 = principal more than 30 days past
  `paidUntil` / outstanding; PAR>0 = principal past `paidUntil` at all.
- **Stress test**: loss = pool × default rate × 50% outstanding at default × (1 − recovery). Junior
  absorbs first. The recovery rate (default 30%) is a declared mock.

## Event indexing

`src/lib/logs.ts` reads logs from the Routescan Etherscan-compatible API (CORS-enabled, paged). If it
fails, it falls back to `eth_getLogs` on the RPC in 100-block chunks (the public Fuji RPC rejects
larger ranges). Results are cached per contract in memory and `localStorage` and extended
incrementally. Pool metrics never wait for logs.

## Deploy (Vercel)

- Root directory: `frontend`. Framework preset: Next.js. Build command `npm run build`.
- No environment variables are required. Set `NEXT_PUBLIC_RPC_URL` only if the public RPC is
  rate-limited during judging.

## Mocks shown in the UI

Every mocked part carries a `MOCK` badge (`src/components/ui.tsx`): mobile money → USDC, the KYC
provider, the demo time scale (1 day = 30 s) and the device resale value in the stress test.
