"use client";

import Link from "next/link";
import { chains, SINGLE_CHAIN } from "@/config/chain";
import { demoTransactions, deployedContracts } from "@/config/contracts";
import { useState } from "react";
import { useEventIndex, usePoolSnapshot } from "@/hooks/useChainData";
import { verifyHeartbeat, type HeartbeatCheck } from "@/lib/verifyHeartbeat";
import { formatInt } from "@/lib/format";
import { collateralMetrics, lastHeartbeats } from "@/lib/metrics";
import { formatUtc } from "@/lib/format";
import { useInView, useTicker } from "@/hooks/useMotion";
import { LogoMark } from "@/components/Logo";
import { Cycler } from "@/components/Cycler";
import { Decode } from "@/components/Decode";
import { Marquee } from "@/components/Marquee";
import { Reveal, RiseHeading } from "@/components/Reveal";
import { Spotlight } from "@/components/Spotlight";
import { PulseField } from "@/components/PulseField";
import { LiveFeed } from "./LiveFeed";

const usdc = (v: bigint) => Number(v) / 1e6;

// ---------------------------------------------------------------- hero

export function Hero() {
  const snap = usePoolSnapshot();
  const s = snap.data;
  const collateral = s ? collateralMetrics(s, lastHeartbeats(s, null)) : null;
  const pool = useTicker(s ? usdc(s.poolValue) : null);
  const fresh = useTicker(collateral?.freshRatio != null ? collateral.freshRatio * 100 : null);

  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 [mask-image:radial-gradient(90%_75%_at_55%_40%,black,transparent)]">
        <PulseField />
      </div>
      <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:pb-24">
        <p className="flex items-center gap-2 font-mono text-xs text-ink-2">
          <span className="live-dot size-2 rounded-full bg-accent" aria-hidden />
          Live on Avalanche Fuji{s ? `, block ${formatInt(s.blockNumber)}` : ""}
        </p>
        <h1 className="mt-6 font-serif text-[46px] leading-[0.95] tracking-[-0.05em] text-ink sm:text-[60px] lg:text-[70px] xl:text-[78px]">
          <span className="block"><RiseWords text="The phone is the collateral." /></span>
          <span className="block text-ink-2 lg:whitespace-nowrap">
            <RiseWords text="Now" offset={5} />
            <Cycler phrases={["investors can check it.", "lenders can't lock early.", "paying unlocks it."]} className="text-brand-ink" />
          </span>
        </h1>

        <div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div>
            <p className="max-w-[40ch] text-[20px] leading-snug text-ink-2">
              Phones sold on credit are locked when payments stop. LOCKSTEP puts that lock on Avalanche, where investors can verify it.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-6">
              <Link href="/pool" className="inline-flex h-12 items-center rounded-full bg-brand px-6 text-[15px] font-semibold text-white shadow-[0_8px_30px_-8px_rgb(227_16_15/0.6)] transition-transform hover:-translate-y-0.5 active:translate-y-0">
                Open the live pool
              </Link>
              <Link href="/borrower" className="text-[15px] font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                Pay a loan, watch the phone unlock
              </Link>
            </div>
            <dl className="mt-14 grid max-w-xl grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
              <Stat label="Pool value" value={pool === null ? null : `${pool.toFixed(2)}`} unit="USDC" />
              <Stat label="Active loans" value={s ? String(s.activeLoanIds.length) : null} />
              <Stat label="Fresh collateral" value={fresh === null ? null : `${fresh.toFixed(0)}%`} />
              <Stat label="Junior buffer" value={s && s.poolValue > 0n ? `${((usdc(s.juniorValue) / usdc(s.poolValue)) * 100).toFixed(1)}%` : null} />
            </dl>
          </div>
          <EvidenceCard />
        </div>
      </div>
    </section>
  );
}

/** The hero headline rises in word by word, once, on load (the page's one orchestrated moment). */
function RiseWords({ text, offset = 0 }: { text: string; offset?: number }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <span key={`${w}-${i}`} className="inline-block overflow-hidden pb-[0.08em] align-top">
          <span className="word-rise inline-block" style={{ animationDelay: `${120 + (i + offset) * 60}ms` }}>
            {w}
          </span>
          {"\u00a0"}
        </span>
      ))}
    </>
  );
}

/** The latest heartbeat the chain accepted, shown as a stamped receipt. */
function EvidenceCard() {
  const snap = usePoolSnapshot();
  const s = snap.data;
  const latest = s?.loans.filter((l) => l.heartbeat.lastSeen > 0).sort((a, b) => b.heartbeat.lastSeen - a.heartbeat.lastSeen)[0];
  return (
    <aside aria-label="Latest heartbeat on chain" className="relative self-start">
      <div className="evidence-card beam relative rounded-2xl border border-line bg-surface p-6 shadow-[0_1px_0_rgb(255_255_255)_inset,0_24px_48px_-28px_rgb(19_32_28/0.45)]">
        <p className="text-sm font-semibold text-ink">Latest heartbeat accepted</p>
        <p className="mt-1 text-xs text-muted">HeartbeatHub, read from Fuji just now</p>
        <dl className="mt-5 space-y-3 text-sm">
          <Line k="Device" v={latest ? <Decode text={`${latest.deviceId.slice(0, 10)}…${latest.deviceId.slice(-4)}`} /> : null} mono />
          <Line k="Backs loan" v={latest ? `#${latest.id}` : null} />
          <Line k="Sequence" v={latest ? String(latest.heartbeat.lastSeq) : null} />
          <Line k="Signed at" v={latest ? formatUtc(latest.heartbeat.lastSeen) : null} />
          <Line k="Signature" v="P-256, checked by precompile 0x0100" />
        </dl>
        <VerifyButton deviceId={latest?.deviceId} />
        <div className="mt-5 border-t border-line pt-4"><LiveFeed /></div>
      </div>
    </aside>
  );
}

/** Re-runs the latest heartbeat's signature check against the precompile, from the visitor's browser. */
function VerifyButton({ deviceId }: { deviceId?: string }) {
  const events = useEventIndex();
  const [state, setState] = useState<{ status: "idle" | "busy" } | { status: "done"; check: HeartbeatCheck } | { status: "error"; message: string }>({ status: "idle" });
  const beat = deviceId ? events.data?.heartbeats.filter((h) => h.deviceId.toLowerCase() === deviceId.toLowerCase()).at(-1) : undefined;
  const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

  async function run() {
    if (!beat) return;
    setState({ status: "busy" });
    try {
      setState({ status: "done", check: await verifyHeartbeat(beat.transactionHash, beat.loanId) });
    } catch (e) {
      setState({ status: "error", message: e instanceof Error ? e.message.split("\n")[0] ?? "failed" : "failed" });
    }
  }

  return (
    <div className="mt-5">
      <button
        type="button"
        onClick={run}
        disabled={!beat || state.status === "busy"}
        className="inline-flex h-10 w-full items-center justify-center rounded-full border border-ink text-sm font-semibold text-ink transition-colors hover:bg-ink hover:text-paper disabled:border-line-strong disabled:text-muted disabled:hover:bg-transparent"
      >
        {state.status === "busy" ? "Asking the precompile…" : beat ? "Check the signature yourself" : "Loading the heartbeat…"}
      </button>
      {state.status === "done" && (
        <div className="screen-in mt-4 rounded-xl bg-sunken p-4 font-mono text-[11.5px] leading-relaxed text-ink-2" aria-live="polite">
          <p className="font-sans text-sm font-semibold text-ink">
            {state.check.valid ? "Valid: the device key signed this heartbeat." : "Not valid."}
          </p>
          <p className="mt-1 font-sans text-xs leading-relaxed text-ink-2">
            What just happened: your browser asked Avalanche&apos;s built-in P-256 verifier whether this phone&apos;s key signed these exact
            bytes. It answered with 1.
          </p>
          <p className="mt-2">eth_call 0x…0100</p>
          <p>digest {short(state.check.digest)}</p>
          <p>r {short(state.check.r)} · s {short(state.check.s)}</p>
          <p className="font-semibold text-accent-ink">returned {short(state.check.result)} = valid</p>
          <p>gas {state.check.gas.toLocaleString("en-US")} (as a transaction, incl. 21,000 base)</p>
          <p className="mt-2 font-sans text-xs text-muted">Run from your browser: the signature comes from the transaction calldata, the hashing is SHA-256 here, and the check is Avalanche&apos;s precompile, not LOCKSTEP code.</p>
        </div>
      )}
      {state.status === "error" && <p className="mt-3 text-sm text-danger">{state.message}</p>}
    </div>
  );
}

function Line({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-dashed border-line pb-2.5 last:border-0">
      <dt className="text-muted">{k}</dt>
      <dd className={`text-right text-ink ${mono ? "font-mono text-[12.5px]" : ""}`}>{v ?? <span className="skeleton inline-block w-24">…</span>}</dd>
    </div>
  );
}

function Stat({ label, value, unit, hint }: { label: string; value: string | null; unit?: string; hint?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-serif text-3xl text-ink">
        {value === null ? <span className="skeleton inline-block w-20">…</span> : value}
        {unit && value !== null && <span className="ml-1 font-sans text-sm text-muted">{unit}</span>}
      </dd>
      {hint && <p className="mt-1 text-xs leading-snug text-muted">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- stack strip

export function StackStrip() {
  return (
    <div className="border-y border-line bg-surface/60 py-6">
      <Marquee
        className="text-2xl font-extrabold tracking-[-0.03em] text-ink-2 sm:text-3xl"
        items={["Avalanche C-Chain", "P-256 precompile 0x0100", "Teleporter ICM", "Subnet-EVM", "ERC-4626 tranches", "Android Keystore", "OpenZeppelin", "USDC"]}
      />
    </div>
  );
}

// ---------------------------------------------------------------- problem

export function Problem() {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-32">
      <RiseHeading className="max-w-[22ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text="The collateral is real. The investor just cannot see it." />
      <p className="mt-6 max-w-[62ch] text-[19px] leading-relaxed text-ink-2">
        Pay-as-you-go lenders lock a phone when a payment is missed. The people funding those loans only get a monthly spreadsheet, so
        the money is expensive, often 18% or more with currency hedging. Onchain credit pools moved the loan onto a blockchain, but not
        the collateral.
      </p>
      <div ref={ref} className="mt-12 grid gap-5 md:grid-cols-2">
        <Compare
          title="Without LOCKSTEP"
          tag="unverified"
          tagTone="text-danger"
          body="The lender says thousands of phones are out there and paying. The investor has no way to check a single one."
          seen={seen}
          kind="report"
        />
        <Compare
          title="With LOCKSTEP"
          tag="verified on chain"
          tagTone="text-accent-ink"
          body="Every financed phone signs a heartbeat with its own chip. Anyone can check it on Avalanche, any day."
          seen={seen}
          kind="beats"
        />
      </div>
    </section>
  );
}

/** Side-by-side: a flat monthly report against a live heartbeat trace. */
function Compare({ title, tag, tagTone, body, seen, kind }: { title: string; tag: string; tagTone: string; body: string; seen: boolean; kind: "report" | "beats" }) {
  const beat = "h34l6-14 7 26 6-12h27";
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 transition-[transform,border-color] duration-300 hover:-translate-y-1 hover:border-line-strong">
      <p className="flex items-center justify-between">
        <span className="text-lg font-bold text-ink">{title}</span>
        <span className={`font-mono text-[11px] uppercase tracking-[0.06em] ${tagTone}`}>{tag}</span>
      </p>
      <svg viewBox="0 0 400 110" className="mt-6 h-28 w-full" aria-hidden>
        <line x1="0" x2="400" y1="70" y2="70" stroke="var(--color-line)" strokeDasharray="3 5" />
        {kind === "report" ? (
          <>
            {[60, 160, 260, 360].map((x) => (
              <g key={x}>
                <rect x={x - 16} y="38" width="32" height="40" rx="4" fill="var(--color-sunken)" stroke="var(--color-line-strong)" />
                <path d={`M${x - 8} 50h16M${x - 8} 58h16M${x - 8} 66h10`} stroke="var(--color-muted)" strokeWidth="1.5" />
              </g>
            ))}
            <text x="200" y="104" fill="var(--color-muted)" fontSize="12" textAnchor="middle" fontFamily="var(--font-mono)">monthly report, taken on trust</text>
          </>
        ) : (
          <>
            <path
              d={`M0 70${beat}${beat}${beat}${beat}${beat}`}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2.2"
              strokeLinejoin="round"
              style={{ strokeDasharray: 700, strokeDashoffset: seen ? 0 : 700, transition: "stroke-dashoffset 1.8s cubic-bezier(.16,1,.3,1) .2s" }}
            />
            <circle cx="400" cy="70" r="4" fill="var(--color-accent)" className="live-dot" />
            <text x="200" y="104" fill="var(--color-muted)" fontSize="12" textAnchor="middle" fontFamily="var(--font-mono)">signed heartbeat, every day</text>
          </>
        )}
      </svg>
      <p className="mt-4 text-[18px] leading-relaxed text-ink-2">{body}</p>
    </div>
  );
}

// ---------------------------------------------------------------- rules

const NEVER = [
  "Lock before the loan's own timetable allows it",
  "Wipe or read data: no contacts, photos or location, ever",
  "Touch a phone that is not the one financed",
  "Change the timetable after the loan is signed",
  "Lock a loan that is paid off: closed is final",
];
const ALWAYS = [
  "Emergency calls, incoming calls and SMS",
  "The mobile-money app, so the borrower can pay",
  "Unlock within an hour of payment, or a LateUnlock is recorded",
  "A dispute freezes the lock for at least a day",
  "No chain contact for 72 hours lifts the lock by itself",
];

export function Rules() {
  return (
    <section id="rules" className="scroll-mt-20 border-y border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-28">
        <RiseHeading className="max-w-[20ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text="Rules the lender cannot break, because they are code" />
        <p className="mt-5 max-w-[60ch] text-[18px] leading-relaxed text-ink-2">
          These are checked by the contracts and the phone app, not promised in a policy. They are modelled on the RBI digital lending rules and
          GOGLA&apos;s consumer protection code.
        </p>
        <Reveal><div className="mt-12 grid gap-10 md:grid-cols-2">
          <RuleList title="The system never" items={NEVER} tone="never" />
          <RuleList title="The borrower always keeps" items={ALWAYS} tone="always" />
        </div></Reveal>
      </div>
    </section>
  );
}

function RuleList({ title, items, tone }: { title: string; items: string[]; tone: "never" | "always" }) {
  const [ref, seen] = useInView<HTMLUListElement>();
  return (
    <div>
      <h3 className="text-xl font-extrabold tracking-[-0.02em] text-ink">{title}</h3>
      <ul ref={ref} className="mt-4 divide-y divide-line border-y border-line">
        {items.map((t, i) => (
          <li key={t} className="flex items-start gap-3 py-3.5">
            <span
              aria-hidden
              className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full transition-transform duration-500 ${tone === "never" ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-ink"}`}
              style={{ transform: `scale(${seen ? 1 : 0.6})`, opacity: seen ? 1 : 0, transitionDelay: `${i * 90}ms`, transitionDuration: "180ms" }}
            >
              <svg viewBox="0 0 16 16" className="size-3">
                {tone === "never" ? (
                  <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                ) : (
                  <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                )}
              </svg>
            </span>
            <span className="text-[17px] font-semibold leading-snug text-ink">{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- avalanche

export function WhyAvalanche() {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-32">
      <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div>
          <RiseHeading className="max-w-[16ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text="Money on C-Chain, phones on their own chain" />
          <p className="mt-6 max-w-[54ch] text-[18px] leading-relaxed text-ink-2">
            Investors, USDC and the loan book live on Avalanche C-Chain. A million phones checking in every day is a different load, so
            the device contracts are built to run on a LOCKSTEP L1 with its own gas token, where only allowlisted relayers can send transactions.
            Avalanche&apos;s interchain messaging (ICM) carries every payment from the pool to the device chain.
          </p>
          <ul className="mt-6 space-y-2 text-[15px] text-ink-2">
            <li><strong className="font-semibold text-ink">P-256 precompile</strong> checks the phone&apos;s hardware signature on chain.</li>
            <li><strong className="font-semibold text-ink">Teleporter (ICM)</strong> delivers payment, dispute and close messages.</li>
            <li><strong className="font-semibold text-ink">Fail-open</strong>: the phone unlocks if either chain says the loan is paid.</li>
          </ul>
          <p className="mt-5 text-sm text-muted">
            {SINGLE_CHAIN
              ? "Today the device contracts run on Fuji C-Chain while the L1 is brought up; the contracts and the ICM path are the same."
              : `Device chain: ${chains.device.chain.name} (chain ID ${chains.device.chain.id}).`}
          </p>
        </div>
        <div ref={ref}>
          <ChainDiagram play={seen} />
        </div>
      </div>
    </section>
  );
}

/** C-Chain → ICM → device L1 → phone, with a message travelling the path. */
function ChainDiagram({ play }: { play: boolean }) {
  const icm = "M232 150 C 270 150, 290 150, 318 150";
  const read = "M548 150 C 570 150, 584 150, 604 150";
  const node = (x: number, title: string, lines: string[], accent: string) => (
    <g>
      <rect x={x} y="60" width="230" height="180" rx="20" fill="var(--color-surface)" stroke="var(--color-line-strong)" />
      <rect x={x} y="60" width="230" height="8" rx="4" fill={accent} />
      <text x={x + 22} y="102" fontSize="17" fontWeight="600" fill="var(--color-ink)">{title}</text>
      {lines.map((l, i) => (
        <text key={l} x={x + 22} y={132 + i * 24} fontSize="14" fill="var(--color-ink-2)">{l}</text>
      ))}
    </g>
  );
  return (
    <svg viewBox="0 0 700 300" className="w-full" role="img" aria-label="Diagram: the pool on C-Chain sends each payment over ICM to the device L1, and the phone reads its lock level there">
      <g fontFamily="var(--font-sans)">
        {node(2, "C-Chain", ["LockstepPool, USDC", "Senior + junior vaults", "Borrower pays here"], "var(--color-senior)")}
        {node(318, "Device L1", ["LockRegistry", "HeartbeatHub, P-256", "Gas token STEP"], "var(--color-accent)")}

        <rect x="610" y="78" width="84" height="150" rx="16" fill="#2a2a2a" stroke="var(--color-line-strong)" />
        <rect x="619" y="92" width="66" height="112" rx="9" fill="var(--color-brand)" />
        <rect x="638" y="84" width="28" height="4" rx="2" fill="#2b3a35" />
        <text x="652" y="262" fontSize="14" textAnchor="middle" fill="var(--color-ink-2)">Phone</text>

        <path d={icm} fill="none" stroke="var(--color-senior)" strokeWidth="2.5" strokeDasharray="5 6" />
        <path d={read} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeDasharray="5 6" />
        <text x="275" y="40" fontSize="13" textAnchor="middle" fill="var(--color-muted)">ICM</text>
        <path d="M275 46v90" stroke="var(--color-line-strong)" strokeDasharray="2 4" />
        <text x="578" y="40" fontSize="13" textAnchor="middle" fill="var(--color-muted)">reads level</text>
        <path d="M578 46v90" stroke="var(--color-line-strong)" strokeDasharray="2 4" />

        {play && (
          <>
            <circle r="7" fill="var(--color-senior)">
              <animateMotion dur="2.4s" repeatCount="indefinite" path={icm} />
            </circle>
            <circle r="6" fill="var(--color-accent)">
              <animateMotion dur="2.4s" begin="1.2s" repeatCount="indefinite" path={read} />
            </circle>
          </>
        )}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------- business

export function Business() {
  const fees: [string, string, string][] = [
    ["10%", "of senior interest", "Accrues alongside the senior tranche's interest, and cannot be collected while the senior tranche is impaired."],
    ["≤ 0.5%", "origination fee", "Fixed in the pool contract and financed into the loan, so it is disclosed before signing."],
    ["$1–2", "per device per year", "Verification service for phones financed outside the pool (planned)."],
  ];
  return (
    <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div>
          <RiseHeading className="max-w-[16ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text="Who pays, and why it is worth it" />
          <p className="mt-6 max-w-[54ch] text-[18px] leading-relaxed text-ink-2">
            The lender pays, because collateral that can be checked lowers the price of its money. LOCKSTEP does not lend and does not take
            credit risk: it is the funding and evidence rail under a licensed lender, who keeps at least 10% of the pool as first loss.
          </p>
          <p className="mt-4 max-w-[54ch] text-[18px] leading-relaxed text-ink-2">
            The rule we price to: our total fee must stay below the lender&apos;s funding saving. In our design example, a 4.8-point saving on
            a $6.6M senior pool, the fee is about 44% of that saving.
          </p>
        </div>
        <Reveal><dl className="grid gap-px self-start overflow-hidden rounded-2xl border border-line bg-line">
          {fees.map(([n, unit, body]) => (
            <div key={unit} className="group grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-4 bg-surface px-6 py-5 transition-colors hover:bg-sunken">
              <dt className="font-serif text-4xl text-ink transition-colors group-hover:text-brand-ink">{n}</dt>
              <dd>
                <p className="text-[15px] font-semibold text-ink">{unit}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-2">{body}</p>
              </dd>
            </div>
          ))}
        </dl></Reveal>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- proof

export function Proof() {
  const tests: [string, string][] = [
    ["109", "contract tests, including fuzz and invariant tests"],
    [String(deployedContracts.length), "contracts deployed and verified on Fuji"],
    ["~31k", "gas for a transaction that only asks the P-256 precompile, including the 21,000 base cost"],
    ["23", "Android unit tests: the phone signs the exact bytes the contract hashes"],
  ];
  return (
    <section className="border-t border-line bg-sunken/60">
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <RiseHeading className="max-w-[22ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text="Running on Fuji, not in a slide" />
        <Reveal><dl className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {tests.map(([n, t]) => (
            <div key={t} className="border-t-2 border-ink pt-4">
              <dt className="font-serif text-6xl text-ink"><CountUp value={n} /></dt>
              <dd className="mt-2 text-[15px] leading-snug text-ink-2">{t}</dd>
            </div>
          ))}
        </dl></Reveal>
        <Reveal><div className="mt-14 overflow-hidden rounded-2xl border border-line bg-surface">
          <ul className="divide-y divide-line">
            {demoTransactions.map((t) => (
              <li key={t.txHash}>
                <a
                  href={chains[t.chain].explorer.tx(t.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center justify-between gap-6 px-5 py-3.5 transition-colors hover:bg-paper"
                >
                  <span className="text-[15px] text-ink">{t.what}</span>
                  <span className="shrink-0 font-mono text-xs text-muted group-hover:text-ink"><Decode text={`${t.txHash.slice(0, 10)}…`} ms={900} /></span>
                </a>
              </li>
            ))}
          </ul>
        </div></Reveal>
        <p className="mt-4 text-sm text-muted">
          Declared stand-ins: mobile money (test USDC instead), KYC (set by an admin), the demo&apos;s time scale (one day is 30 seconds),
          device resale value, and in the recorded run a software key in place of the phone&apos;s chip.
        </p>
      </div>
    </section>
  );
}

/** Counts a stat up from zero the first time it scrolls into view; keeps any prefix like "~" and suffix like "k". */
function CountUp({ value }: { value: string }) {
  const m = value.match(/^(\D*)(\d+)(.*)$/);
  const [ref, seen] = useInView<HTMLSpanElement>();
  const target = m ? Number(m[2]) : 0;
  const shown = useTicker(seen ? target : 0, 1200) ?? 0;
  if (!m) return <span>{value}</span>;
  return (
    <span ref={ref}>
      {m[1]}
      {Math.round(shown)}
      {m[3]}
    </span>
  );
}

// ---------------------------------------------------------------- closing

/** The closing statement: one brand-red block with the mark, as loud as the page gets. */
export function Manifesto() {
  return (
    <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <div className="relative overflow-hidden rounded-[28px] bg-brand px-8 py-14 text-white sm:px-14 sm:py-20">
        <LogoMark className="absolute -right-10 -top-6 h-[130%] w-auto opacity-[0.16]" color="#000" />
        <p className="relative text-[44px] font-extrabold leading-[0.98] tracking-[-0.045em] sm:text-[72px]">
          <span className="block">A lock you can audit.</span>
          <span className="block text-[#0c0c0c]">A loan you can fund.</span>
        </p>
        <div className="relative mt-10 flex flex-wrap items-center gap-4">
          <Link href="/pool" className="inline-flex h-12 items-center rounded-full bg-black px-6 text-[15px] font-semibold text-white transition-transform hover:-translate-y-0.5">
            Open the live pool
          </Link>
          <span className="font-mono text-[13px] text-white/85">Live on Avalanche Fuji</span>
        </div>
      </div>
    </section>
  );
}

export function Closing() {
  const steps: [string, string, string][] = [
    ["/#top", "Check a phone's signature", "Back at the top, ask Avalanche's P-256 precompile whether the latest heartbeat is genuine. No wallet needed."],
    ["/pool", "Make a phone go dark", "On the pool page, silence a device and watch fresh collateral fall and the junior tranche take the hit."],
    ["/borrower", "Pay a late loan", "With a Fuji wallet, pay loan 1's amount due and watch the lock level fall to zero, with the unlock time stamped."],
  ];
  return (
    <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-28">
      <RiseHeading className="font-serif text-4xl text-ink sm:text-5xl" text="Try it in two minutes" />
      <Reveal><ol className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-3">
        {steps.map(([href, title, body], i) => (
          <li key={href} className="bg-surface">
            <Spotlight className="h-full">
            <Link href={href} className="group flex h-full flex-col p-7">
              <span className="font-serif text-3xl text-accent">{i + 1}</span>
              <span className="mt-4 flex items-center justify-between gap-3 text-lg font-semibold text-ink">
                {title}
                <svg viewBox="0 0 16 16" className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-1 group-hover:text-ink" aria-hidden>
                  <path d="M3 8h9m-4-4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="mt-2 text-[16.5px] leading-relaxed text-ink-2">{body}</span>
            </Link>
            </Spotlight>
          </li>
        ))}
      </ol></Reveal>
      <p className="mt-6 text-sm text-muted">
        Also see <Link href="/invest" className="underline underline-offset-2 hover:text-ink">Invest</Link> for the two tranches,{" "}
        <Link href="/devices" className="underline underline-offset-2 hover:text-ink">Devices</Link> for every phone&apos;s heartbeats, and{" "}
        <Link href="/how-it-works" className="underline underline-offset-2 hover:text-ink">How it works</Link> for the contracts and the declared mocks.
      </p>
    </section>
  );
}
