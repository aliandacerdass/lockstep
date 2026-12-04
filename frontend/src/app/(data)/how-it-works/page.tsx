import type { Metadata } from "next";
import { AddressLink, ExtLink, MockBadge, TxLink } from "@/components/ui";
import { demoTransactions, deployedContracts, explorerFor } from "@/config/contracts";

export const metadata: Metadata = { title: "How it works · LOCKSTEP" };

const RULES: { rule: string; code: string }[] = [
  { rule: "Only the financed device, only for that device's loan.", code: "One device binds to one loan (DeviceRegistry.bind); lockLevel reads only that loan." },
  { rule: "Restriction is gradual: notice, then partial, then full.", code: "Timings live in a lock profile fixed per loan at origination; profiles can never be edited." },
  { rule: "Emergency calls, incoming calls and SMS, government alerts and the payment app always work.", code: "Partial restriction limits apps only; the kiosk keeps the emergency dialer and Pay now." },
  { rule: "Unlock within 1 hour of payment.", code: "LockRegistry emits LateUnlock(loanId, delay) when a payment message lands after the 1-hour window." },
  { rule: "No personal data.", code: "No contacts, media or location permissions; only salted hashes on chain; a new key per loan." },
  { rule: "Cost caps at origination.", code: "originate reverts if total interest > principal or APR > the rate cap; the fee is fixed at deploy." },
  { rule: "When the loan closes, the lock is gone for good.", code: "closed is terminal; the device is released and lockLevel returns 0 forever." },
  { rule: "A dispute freezes the lock.", code: "openDispute sets level 0 for up to 7 days, at most 2 disputes per loan." },
];

const MOCKS: { what: string; why: string; production: string }[] = [
  { what: "Mobile money → USDC", why: "No live M-Pesa rail in the demo; the Pay button sends test USDC directly.", production: "Kotani Pay or Fonbnk on-ramp" },
  { what: "KYC provider", why: "The InvestorRegistry contract is real; an admin sets tiers by hand.", production: "Licensed KYC/KYB provider" },
  { what: "Time scale", why: "The DEMO lock profile treats 1 day as 30 seconds. Same contract logic.", production: "Real profile timings (e.g. KE-PAYGO: partial +3 days, full +7 days)" },
  { what: "Repossessed device resale value", why: "Entered as a parameter in the stress test (default 30%).", production: "Refurbished-phone marketplace data" },
];

export default function HowItWorksPage() {
  return (
    <div className="space-y-14">
      <header className="max-w-2xl">
        <h1 className="font-serif text-4xl text-ink">How it works</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Pay-as-you-go phone lenders already use a remote lock as their collateral. Their investors cannot see whether the phones exist or
          whether the lock is enforced. LOCKSTEP puts that evidence on Avalanche: each phone signs a daily heartbeat with a key in its secure
          hardware, the lock level is computed by contract, and investor money flows through a senior/junior pool. LOCKSTEP does not lend; it is
          the funding and evidence rail beneath a licensed lender.
        </p>
      </header>

      <section>
        <h2 className="text-lg font-semibold text-ink">Architecture</h2>
        <Architecture />
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
          Target: the device contracts run on LOCKSTEP&apos;s own Avalanche L1 and the pool sends payment messages over ICM (Teleporter). Today the
          device contracts are deployed on Fuji C-Chain and a LocalNotifier delivers the same messages on the same chain; LockRegistry handles
          both paths with one code path.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-ink">Consumer rules enforced in code</h2>
        <ol className="mt-4 grid gap-x-10 gap-y-5 md:grid-cols-2">
          {RULES.map((r, i) => (
            <li key={r.rule} className="grid grid-cols-[2rem_1fr] gap-x-2">
              <span className="font-serif text-2xl leading-none text-accent">{i + 1}</span>
              <div>
                <p className="text-[15px] font-medium text-ink">{r.rule}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{r.code}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-6 max-w-2xl rounded-md border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-ink-2">
          Fail-open: the phone reads both the device-chain lock level and the pool&apos;s <code className="font-mono text-[13px]">paidUntil</code>, and unlocks
          if either says paid. The lock is a 72-hour lease. An emergency role can unlock every loan but can never lock anyone. No data is ever wiped.
        </p>
      </section>

      <section>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
          What is mocked <MockBadge />
        </h2>
        <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-medium">Mock</th>
                <th className="px-4 py-2.5 font-medium">In the demo</th>
                <th className="px-4 py-2.5 font-medium">In production</th>
              </tr>
            </thead>
            <tbody>
              {MOCKS.map((m) => (
                <tr key={m.what} className="border-b border-line/70 align-top last:border-b-0">
                  <td className="px-4 py-3 font-medium text-ink">{m.what}</td>
                  <td className="px-4 py-3 text-ink-2">{m.why}</td>
                  <td className="px-4 py-3 text-muted">{m.production}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">
          Real on Fuji: the P-256 signature check, the pool, both tranches, the lock ladder and the payment-to-unlock message flow. The demo phone
          key is a software stand-in enrolled without hardware attestation.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-ink">Verified contracts on Fuji</h2>
        <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-medium">Contract</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Address</th>
                <th className="px-4 py-2.5 font-medium">Deploy tx</th>
              </tr>
            </thead>
            <tbody>
              {deployedContracts.map((c) => (
                <tr key={c.name} className="border-b border-line/70 align-top last:border-b-0">
                  <td className="px-4 py-3 font-medium text-ink">
                    <ExtLink href={`${explorerFor(c.address).address(c.address)}#code`}>{c.name}</ExtLink>
                  </td>
                  <td className="px-4 py-3 text-ink-2">{c.role}</td>
                  <td className="px-4 py-3"><AddressLink address={c.address} /></td>
                  <td className="px-4 py-3"><TxLink hash={c.deployTx} chain={c.chain} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-ink">Demo transactions</h2>
        <ol className="mt-4 space-y-2.5">
          {demoTransactions.map((t, i) => (
            <li key={t.txHash} className="grid grid-cols-[1.5rem_1fr] gap-x-2 text-sm sm:grid-cols-[1.5rem_1fr_auto]">
              <span className="text-muted">{i + 1}.</span>
              <span className="text-ink-2">{t.what}</span>
              <span className="col-start-2 sm:col-start-3"><TxLink hash={t.txHash} chain={t.chain} /></span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Box({ title, sub, items, tone = "plain" }: { title: string; sub: string; items?: string[]; tone?: "plain" | "accent" }) {
  return (
    <div className={`rounded-lg border px-4 py-3 ${tone === "accent" ? "border-accent/40 bg-accent-soft/50" : "border-line bg-surface"}`}>
      <p className="font-semibold text-ink">{title}</p>
      <p className="text-xs text-muted">{sub}</p>
      {items && (
        <ul className="mt-2 space-y-0.5 font-mono text-[12px] text-ink-2">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Arrow({ label, dir = "right" }: { label: string; dir?: "right" | "left" }) {
  return (
    <div className="flex flex-col items-center justify-center px-1 py-2 text-center lg:py-0">
      <span className="text-[11px] leading-tight text-muted">{label}</span>
      <svg viewBox="0 0 64 12" className={`mt-1 hidden h-3 w-16 lg:block ${dir === "left" ? "rotate-180" : ""}`} aria-hidden>
        <path d="M0 6h58M52 1l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="1.4" className="text-line-strong" />
      </svg>
      <svg viewBox="0 0 12 28" className={`mt-1 h-6 w-3 lg:hidden ${dir === "left" ? "rotate-180" : ""}`} aria-hidden>
        <path d="M6 0v22M1 17l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.4" className="text-line-strong" />
      </svg>
    </div>
  );
}

function Architecture() {
  // Same order as the story page: money on C-Chain, phones' chain in the middle, the phone on the right.
  return (
    <div className="mt-4 grid items-stretch gap-1 lg:grid-cols-[1.3fr_auto_1.3fr_auto_1fr]">
      <Box
        title="C-Chain"
        sub="Money: USDC"
        items={["LockstepPool + LoanNFT", "SeniorVault / JuniorVault", "InvestorRegistry, OriginatorRegistry"]}
      />
      <Arrow label="ICM / Teleporter: payment, close, dispute" />
      <Box
        title="Device chain"
        sub="Own Avalanche L1 (now: Fuji C-Chain fallback)"
        items={["DeviceRegistry", "HeartbeatHub (precompile 0x0100)", "LockRegistry → lockLevel"]}
        tone="accent"
      />
      <Arrow label="phone reads its level; heartbeats come back via the relayer" />
      <Box title="Phone" sub="Android Device Owner app" items={["P-256 key in StrongBox/TEE", "signs daily heartbeat", "applies lock level"]} />
    </div>
  );
}

function Arrow({ label, dir = "right" }: { label: string; dir?: "right" | "left" }) {
  return (
    <div className="flex flex-col items-center justify-center px-1 py-2 text-center lg:py-0">
      <span className="text-[11px] leading-tight text-muted">{label}</span>
      <svg viewBox="0 0 64 12" className={`mt-1 hidden h-3 w-16 lg:block ${dir === "left" ? "rotate-180" : ""}`} aria-hidden>
        <path d="M0 6h58M52 1l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="1.4" className="text-line-strong" />
      </svg>
      <svg viewBox="0 0 12 28" className={`mt-1 h-6 w-3 lg:hidden ${dir === "left" ? "rotate-180" : ""}`} aria-hidden>
        <path d="M6 0v22M1 17l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.4" className="text-line-strong" />
      </svg>
    </div>
  );
}

function Architecture() {
  return (
    <div className="mt-4 grid items-stretch gap-1 lg:grid-cols-[1fr_auto_1.3fr_auto_1.3fr]">
      <Box title="Phone" sub="Android Device Owner app" items={["P-256 key in StrongBox/TEE", "signs daily heartbeat", "applies lock level"]} />
      <Arrow label="signed heartbeat via relayer" />
      <Box
        title="Device chain"
        sub="Own Avalanche L1 (now: Fuji C-Chain fallback)"
        items={["DeviceRegistry", "HeartbeatHub (precompile 0x0100)", "LockRegistry → lockLevel"]}
        tone="accent"
      />
      <Arrow label="ICM / Teleporter: payment, close, dispute" dir="left" />
      <Box
        title="C-Chain"
        sub="Money: USDC"
        items={["LockstepPool + LoanNFT", "SeniorVault / JuniorVault", "InvestorRegistry, OriginatorRegistry"]}
      />
    </div>
  );
}
