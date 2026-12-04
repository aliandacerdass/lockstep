"use client";

import { PhoneSimulator } from "@/components/PhoneSimulator";
import { chains } from "@/config/chain";
import { demoTransactions } from "@/config/contracts";
import { usePoolSnapshot } from "@/hooks/useChainData";
import { collateralMetrics, lastHeartbeats } from "@/lib/metrics";
import { useScrollProgress } from "@/hooks/useMotion";
import { LogoMark } from "@/components/Logo";
import { Stamp } from "@/components/Stamp";

/** The five steps of one loan, each tied to the real Fuji transaction that performed it. */
const STEPS = [
  {
    title: "A key is born inside the phone",
    body: "At sale, the phone creates a P-256 key in its secure chip (StrongBox or TEE). The private key never leaves the chip. Its public half is registered on chain, and one phone can back only one loan.",
    tx: "Enroll device",
    lane: "enroll · key registered",
  },
  {
    title: "Every day, the phone signs a heartbeat",
    body: "The phone signs a sequence number and a recent block hash, so a heartbeat cannot be replayed or made in advance. Avalanche's P-256 precompile checks the signature on chain; a transaction that does only that costs about 31,000 gas.",
    tx: "Device heartbeat verified",
    lane: "heartbeat · P-256 ✓",
  },
  {
    title: "A missed payment escalates slowly, by rule",
    body: "Days late are counted from the pool's paidUntil, against a profile fixed when the loan was signed: a notice first, then apps restricted, then the phone restricted. The lender cannot skip a step or lock early. The emergency call never goes away.",
    tx: "Originate loan 1",
    lane: "lockLevel 0 → 3",
  },
  {
    title: "One payment, and the phone opens in seconds",
    body: "The borrower pays the amount due in USDC (mobile money in production). The pool tells the device chain, the level drops to 0, and the phone unlocks. If the unlock takes longer than an hour, a LateUnlock event records it for anyone to see.",
    tx: "Borrower pays the amount due",
    lane: "repay → Unlocked",
  },
  {
    title: "The investor sees the same chain",
    body: "Fresh collateral, lock levels, repayment rates and the junior buffer are read straight from the contracts at one block. No lender report sits in between.",
    tx: "Senior tranche deposit",
    lane: "tranche deposits",
  },
] as const;

/** What the phone's lock screen says under the clock: time passing is what drives the lock. */
function dayCaption(step: number, level: number): string {
  if (step === 0) return "Day 0 · phone sold on credit";
  if (step === 1) return "Day 1 · heartbeat signed";
  if (step === 2) return ["Day 30 · payment due today", "Day 31 · 1 day late", "Day 34 · 4 days late", "Day 38 · 8 days late"][level] ?? "";
  if (step === 3) return "Day 38 · paid, unlocked";
  return "Day 38 · current again";
}

const LEVEL_COLORS = ["var(--color-lv0)", "var(--color-lv1)", "var(--color-lv2)", "var(--color-lv3)"];

const txFor = (prefix: string) => demoTransactions.find((t) => t.what.startsWith(prefix));

/** Maps scroll progress to the active step and, inside the "late" step, the lock level. */
function storyState(p: number) {
  const step = Math.min(STEPS.length - 1, Math.floor(p * STEPS.length));
  const local = p * STEPS.length - step; // 0..1 inside the step
  const level = step === 2 ? Math.min(3, Math.floor(local * 4.4)) : 0;
  return { step, local, level };
}

export function PhoneStory() {
  const [ref, progress] = useScrollProgress<HTMLElement>();
  const { step, local, level } = storyState(progress);
  const s = STEPS[step] ?? STEPS[0];
  const tx = txFor(s.tx);

  return (
    <section ref={ref} id="story" aria-label="How one loan works" className="story-night relative h-[520vh]">
      <a href="#rules" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-20 focus:z-30 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:text-ink">
        Skip the walkthrough
      </a>
      <div className="sticky top-0 flex h-dvh items-start overflow-hidden pt-32 md:pt-24 lg:items-center lg:pt-16">
        <LogoMark className="pointer-events-none absolute -bottom-24 -left-24 h-[115%] w-auto opacity-[0.025]" color="#ffffff" />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px_220px]">
          {/* Text: one step at a time */}
          <div className="relative min-h-[13.5rem] sm:min-h-[15rem] lg:min-h-[22rem]">
            <ol className="mb-4 flex gap-1.5 sm:mb-6" aria-label="Steps">
              {STEPS.map((x, i) => (
                <li key={x.title} className="h-1 flex-1 overflow-hidden rounded-full bg-white/12">
                  <span
                    className="block h-full rounded-full bg-[var(--color-pulse)]"
                    style={{ width: `${i < step ? 100 : i === step ? Math.round(local * 100) : 0}%` }}
                  />
                </li>
              ))}
            </ol>
            {STEPS.map((x, i) => (
              <div
                key={x.title}
                aria-hidden={i !== step}
                className="absolute inset-x-0 top-4 transition-[opacity,transform] duration-500 ease-out"
                style={{ opacity: i === step ? 1 : 0, transform: `translateY(${i === step ? 0 : i < step ? -16 : 16}px)` }}
              >
                <p className="flex items-center gap-3 text-sm text-white/55">
                  Step {i + 1} of {STEPS.length}
                  {i === 2 && (
                    <span className="flex gap-1 lg:hidden" aria-hidden>
                      {[0, 1, 2, 3].map((d) => (
                        <span key={d} className="size-2 rounded-full transition-colors" style={{ background: level >= d ? LEVEL_COLORS[d] : "rgb(255 255 255 / 0.15)" }} />
                      ))}
                    </span>
                  )}
                </p>
                <h2 className="mt-1 max-w-[18ch] font-serif text-[26px] leading-[1.1] text-white sm:mt-2 sm:text-[44px] sm:leading-[1.08]">{x.title}</h2>
                <p className="mt-3 max-w-[52ch] text-[13.5px] leading-relaxed text-white/72 sm:mt-4 sm:text-[15px]">{x.body}</p>
              </div>
            ))}
          </div>

          {/* Phone, driven by the scroll */}
          <div className="relative mx-auto -mb-36 origin-top scale-[0.7] drop-shadow-[0_0_60px_rgb(79_209_161/0.14)] sm:mb-0 sm:scale-90 lg:scale-100">
            <PhoneSimulator level={level} now={1796377260} amountDue={30_150105n} nextStepIn={null} caption={dayCaption(step, level).split(" · ")[0]} />
            <KeyBirth show={step === 0} local={local} />
            <Pulse show={step === 1} />
            <UnlockFlash show={step === 3} />
            <InvestorView show={step === 4} />
          </div>

          {/* Chain lane: what the contracts recorded */}
          <div className="hidden lg:block">
            <Ladder level={step === 2 ? level : step === 3 ? 0 : -1} />
            <p className="mt-3 text-sm text-white/80">{dayCaption(step, level)}</p>
            <div className="mt-8 space-y-2.5">
              {STEPS.map((x, i) => {
                const t = txFor(x.tx);
                const on = i <= step;
                return (
                  <a
                    key={x.lane}
                    href={t ? chains[t.chain].explorer.tx(t.txHash) : undefined}
                    target="_blank"
                    rel="noreferrer"
                    tabIndex={on ? 0 : -1}
                    className={`relative block w-full whitespace-nowrap rounded-lg border px-3 py-2 text-[12px] leading-snug transition-colors duration-500 ${
                      i === step
                        ? "border-[var(--color-pulse)]/50 bg-white/[0.08] text-[#e6efe9]"
                        : on
                          ? "border-white/15 text-[#b9c7c1]"
                          : "border-white/10 text-[#7f918a]"
                    }`}
                  >
                    <span className="font-mono text-[11px]">{x.lane}</span>
                    {i === 1 && step === 1 && <Stamp text="VERIFIED · P-256 · ON CHAIN · " center="✓" tone="pulse" className="stamp-slam absolute -left-14 top-1/2 size-12 -translate-y-1/2" />}
                    {on && t && <span className="mt-0.5 block font-mono text-[10px] text-[var(--color-pulse)]">{t.txHash.slice(0, 10)}… on Fuji</span>}
                  </a>
                );
              })}
            </div>
          </div>

          {tx && (
            <a
              href={chains[tx.chain].explorer.tx(tx.txHash)}
              target="_blank"
              rel="noreferrer"
              className="mx-auto block w-full max-w-[300px] rounded-lg border border-[var(--color-pulse)]/40 bg-white/[0.06] px-3 py-2 lg:hidden"
            >
              <span className="block font-mono text-[11px] text-[#e6efe9]">{s.lane}</span>
              <span className="block font-mono text-[10px] text-[var(--color-pulse)]">{tx.txHash.slice(0, 10)}… on Fuji, open on the explorer</span>
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

/** The lock ladder as four bars, lit up to the current level. */
function Ladder({ level }: { level: number }) {
  const names = ["Open", "Notice", "Apps restricted", "Phone restricted"];
  const colors = ["var(--color-lv0)", "var(--color-lv1)", "var(--color-lv2)", "var(--color-lv3)"];
  return (
    <div aria-label={level < 0 ? "Lock level" : `Lock level ${level}: ${names[level]}`}>
      <div className="flex h-24 items-end gap-2">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="w-7 rounded-md transition-[background-color,height] duration-500"
            style={{ height: `${28 + i * 22}%`, background: level >= i ? colors[i] : "rgb(255 255 255 / 0.1)" }}
          />
        ))}
      </div>
      <p className="mt-2 text-xs text-white/60">{level < 0 ? "Lock level" : `Level ${level}: ${names[level]}`}</p>
    </div>
  );
}

/** Step 1: a key glyph forms on the phone's screen. */
function KeyBirth({ show, local }: { show: boolean; local: number }) {
  const k = Math.min(1, local * 1.6);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-6 top-[150px] rounded-2xl bg-[#0f1d19]/92 px-4 py-5 text-center text-white backdrop-blur transition-opacity duration-500"
      style={{ opacity: show ? 1 : 0 }}
    >
      <svg viewBox="0 0 48 48" className="mx-auto size-14">
        <circle cx="17" cy="24" r="9" fill="none" stroke="var(--color-pulse)" strokeWidth="3" strokeDasharray="57" strokeDashoffset={57 * (1 - k)} />
        <path d="M26 24h17m-5 0v6m-6-6v4" fill="none" stroke="var(--color-pulse)" strokeWidth="3" strokeLinecap="round" strokeDasharray="40" strokeDashoffset={40 * (1 - k)} />
      </svg>
      <p className="mt-2 text-sm font-semibold">Key created in StrongBox</p>
      <p className="mt-1 font-mono text-[10px] text-white/55">P-256 · non-exportable · one per loan</p>
    </div>
  );
}

/** Step 2: signed pulses leave the phone towards the chain lane. */
function Pulse({ show }: { show: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute -right-28 top-[57%] hidden h-6 w-32 transition-opacity duration-500 lg:block" style={{ opacity: show ? 1 : 0 }}>
      <svg viewBox="0 0 128 24" className="h-full w-full overflow-visible">
        <path d="M0 12h30l6-9 8 18 6-9h78" fill="none" stroke="var(--color-pulse)" strokeWidth="2" strokeLinejoin="round" className="heartbeat-trace" />
      </svg>
    </div>
  );
}

/** Step 4: a short green flash over the phone when the payment unlocks it. */
function UnlockFlash({ show }: { show: boolean }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-6 top-16 rounded-2xl bg-accent px-4 py-3 text-center text-sm font-semibold text-white shadow-lg transition-[opacity,transform] duration-500"
      style={{ opacity: show ? 1 : 0, transform: `translateY(${show ? 0 : 12}px)` }}
    >
      Payment confirmed. Phone unlocked.
    </div>
  );
}

/** Step 5: the investor's view slides over the phone, with live numbers from the pool. */
function InvestorView({ show }: { show: boolean }) {
  const snap = usePoolSnapshot();
  const s = snap.data;
  const c = s ? collateralMetrics(s, lastHeartbeats(s, null)) : null;
  const pool = s ? Number(s.poolValue) / 1e6 : 0;
  const junior = s && s.poolValue > 0n ? Number(s.juniorValue) / Number(s.poolValue) : 0;
  return (
    <div
      aria-hidden={!show}
      className="absolute inset-x-3 top-14 rounded-2xl border border-white/10 bg-[#f4f7f5] p-4 text-ink shadow-2xl transition-[opacity,transform] duration-700 ease-[cubic-bezier(.16,1,.3,1)]"
      style={{ opacity: show ? 1 : 0, transform: `translateY(${show ? 0 : 40}px) scale(${show ? 1 : 0.96})` }}
    >
      <p className="text-sm font-semibold">Pool, live on Fuji</p>
      <p className="mt-2 font-serif text-3xl">{pool.toFixed(2)} <span className="font-sans text-sm text-muted">USDC</span></p>
      <div className="mt-4 flex h-3 overflow-hidden rounded-full">
        <span className="bg-junior" style={{ width: `${junior * 100}%` }} />
        <span className="flex-1 bg-senior" />
      </div>
      <p className="mt-1.5 flex justify-between text-[11px] text-muted"><span>Junior {Math.round(junior * 100)}%</span><span>Senior</span></p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-muted">Fresh collateral</dt><dd className="font-serif text-2xl">{c?.freshRatio != null ? `${Math.round(c.freshRatio * 100)}%` : "–"}</dd></div>
        <div><dt className="text-muted">Dark receivables</dt><dd className="font-serif text-2xl">{c?.darkRatio != null ? `${Math.round(c.darkRatio * 100)}%` : "–"}</dd></div>
      </dl>
    </div>
  );
}
