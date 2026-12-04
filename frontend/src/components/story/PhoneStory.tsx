"use client";

import { Phone } from "@/components/PhoneFrame";
import { PhoneSimulator } from "@/components/PhoneSimulator";
import { chains } from "@/config/chain";
import { demoTransactions } from "@/config/contracts";
import { usePoolSnapshot } from "@/hooks/useChainData";
import { useScrollProgress } from "@/hooks/useMotion";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { collateralMetrics, lastHeartbeats } from "@/lib/metrics";

/** The five steps of one loan, each tied to the real Fuji transaction that performed it. */
const STEPS = [
  { tx: "Enroll device", lane: "DeviceRegistry.enroll" },
  { tx: "Device heartbeat verified", lane: "HeartbeatHub.heartbeat" },
  { tx: "Originate loan 1", lane: "LockRegistry.lockLevel" },
  { tx: "Borrower pays the amount due", lane: "LockstepPool.repay" },
  { tx: "Senior tranche deposit", lane: "Senior / Junior vaults" },
] as const;

const COPY: Copy<{
  steps: { kicker: string; title: string; body: string }[];
  levelNames: string[];
  section: string;
  skip: string;
  dayCaptions: string[];
  waiting: string;
  setup: string;
  securing: string;
  generating: string;
  sealed: string;
  nonExportable: string;
  day1: string;
  heartbeat: string;
  signed: (n: number) => string;
  verified: string;
  day38: string;
  unlocked: string;
  paying: string;
  unlockedNote: string;
  payingNote: string;
  paidRows: [string, string][];
  paidFoot: string;
  investor: string;
  poolLive: string;
  junior: string;
  senior: string;
  fresh: string;
  dark: string;
  loans: string;
  loan: (id: string) => string;
  readNow: string;
  lockLevel: string;
  lockLevelAria: (level: number, name: string | undefined) => string;
  levelLine: (level: number, name: string | undefined) => string;
}> = {
  en: {
    steps: [
      {
        kicker: "Enrol",
        title: "A key is born inside the phone",
        body: "At sale, the phone creates a P-256 key in its secure chip. The private key never leaves the chip; its public half is registered on chain, and one phone can back only one loan.",
      },
      {
        kicker: "Heartbeat",
        title: "Every day, the phone proves it is alive",
        body: "It signs a sequence number and a recent block hash, so a heartbeat can't be replayed or made in advance. Avalanche's P-256 precompile checks it on chain.",
      },
      {
        kicker: "Late",
        title: "A missed payment escalates slowly, by rule",
        body: "Notice, then apps restricted, then the phone restricted, on a timetable fixed when the loan was signed. The lender can't skip a step. The emergency call never goes away.",
      },
      {
        kicker: "Pay",
        title: "One payment, and the phone opens in seconds",
        body: "The borrower pays in USDC (mobile money in production). The pool tells the device chain, the level drops to 0 and the phone unlocks. A late unlock is recorded on chain.",
      },
      {
        kicker: "Invest",
        title: "The investor reads the same chain",
        body: "Fresh collateral, lock levels, repayment and the junior buffer, straight from the contracts at one block. No lender report in between.",
      },
    ],
    levelNames: ["Open", "Notice", "Apps restricted", "Phone restricted"],
    section: "How one loan works",
    skip: "Skip the walkthrough",
    dayCaptions: ["Day 30", "Day 31", "Day 34", "Day 38"],
    waiting: "waiting",
    setup: "Setup",
    securing: "Securing this phone",
    generating: "Generating key…",
    sealed: "Key sealed in StrongBox",
    nonExportable: "P-256 · non-exportable",
    day1: "Day 1",
    heartbeat: "Heartbeat",
    signed: (n) => `#${n} signed`,
    verified: "Verified on chain by the P-256 precompile",
    day38: "Day 38",
    unlocked: "Unlocked",
    paying: "Paying…",
    unlockedNote: "Seconds after the payment confirmed",
    payingNote: "30.15 USDC to LockstepPool",
    paidRows: [
      ["Paid", "30.15 USDC"],
      ["Device chain", "level 3 → 0"],
      ["Next payment", "in 30 days"],
    ],
    paidFoot: "Your apps and data are untouched. A late unlock would be recorded on chain.",
    investor: "Investor",
    poolLive: "Pool, live on Fuji",
    junior: "Junior",
    senior: "Senior",
    fresh: "Fresh collateral",
    dark: "Dark receivables",
    loans: "Loans",
    loan: (id) => `Loan #${id}`,
    readNow: "Read from the pool contract on Fuji right now.",
    lockLevel: "Lock level",
    lockLevelAria: (level, name) => `Lock level ${level}: ${name}`,
    levelLine: (level, name) => `Level ${level} · ${name}`,
  },
  tr: {
    steps: [
      {
        kicker: "Kayıt",
        title: "Telefonun içinde bir anahtar doğar",
        body: "Satışta telefon, güvenli çipinde bir P-256 anahtarı üretir. Özel anahtar çipten hiç çıkmaz; açık yarısı zincire kaydedilir. Bir telefon yalnızca bir krediye teminat olur.",
      },
      {
        kicker: "Sinyal",
        title: "Telefon her gün yaşadığını kanıtlar",
        body: "Bir sıra numarasını ve yakın bir blok hash'ini imzalar; böylece sinyal tekrar oynatılamaz, önceden üretilemez. Avalanche'ın P-256 precompile'ı bunu zincirde doğrular.",
      },
      {
        kicker: "Gecikme",
        title: "Kaçan ödeme yavaş ve kurala göre ilerler",
        body: "Önce uyarı, sonra uygulama kısıtı, sonra telefon kısıtı. Takvim kredi imzalanırken sabitlenir. Kredi veren adım atlayamaz. Acil arama hiç kapanmaz.",
      },
      {
        kicker: "Ödeme",
        title: "Tek ödeme, telefon saniyeler içinde açılır",
        body: "Borçlu USDC ile öder (canlıda mobil para). Havuz cihaz zincirine bildirir, seviye 0'a iner ve kilit açılır. Geç açılan kilit zincire kaydedilir.",
      },
      {
        kicker: "Yatırım",
        title: "Yatırımcı aynı zinciri okur",
        body: "Canlı teminat, kilit seviyeleri, geri ödeme ve ast dilim tamponu; tek blokta, doğrudan kontratlardan. Arada kredi veren raporu yok.",
      },
    ],
    levelNames: ["Açık", "Uyarı", "Uygulamalar kısıtlı", "Telefon kısıtlı"],
    section: "Bir kredi nasıl işler",
    skip: "Anlatımı atla",
    dayCaptions: ["30. gün", "31. gün", "34. gün", "38. gün"],
    waiting: "bekleniyor",
    setup: "Kurulum",
    securing: "Telefon güvenceye alınıyor",
    generating: "Anahtar üretiliyor…",
    sealed: "Anahtar StrongBox'ta mühürlü",
    nonExportable: "P-256 · dışa aktarılamaz",
    day1: "1. gün",
    heartbeat: "Sinyal",
    signed: (n) => `#${n} imzalandı`,
    verified: "Zincirde P-256 precompile ile doğrulandı",
    day38: "38. gün",
    unlocked: "Kilit açıldı",
    paying: "Ödeniyor…",
    unlockedNote: "Ödeme onayından saniyeler sonra",
    payingNote: "30.15 USDC → LockstepPool",
    paidRows: [
      ["Ödenen", "30.15 USDC"],
      ["Cihaz zinciri", "seviye 3 → 0"],
      ["Sonraki ödeme", "30 gün sonra"],
    ],
    paidFoot: "Uygulamalarınıza ve verilerinize dokunulmadı. Geç açılan kilit zincire kaydedilirdi.",
    investor: "Yatırımcı",
    poolLive: "Havuz, Fuji'de canlı",
    junior: "Ast",
    senior: "Kıdemli",
    fresh: "Canlı teminat",
    dark: "Sessiz alacaklar",
    loans: "Krediler",
    loan: (id) => `Kredi #${id}`,
    readNow: "Şu an Fuji'deki havuz kontratından okundu.",
    lockLevel: "Kilit seviyesi",
    lockLevelAria: (level, name) => `Kilit seviyesi ${level}: ${name}`,
    levelLine: (level, name) => `Seviye ${level} · ${name}`,
  },
};

const txFor = (prefix: string) => demoTransactions.find((t) => t.what.startsWith(prefix));
const LEVEL_COLORS = ["var(--color-lv0)", "var(--color-lv1)", "var(--color-lv2)", "var(--color-lv3)"];

/** Scroll progress → active step, progress inside it, and the lock level during the "late" step. */
function storyState(p: number) {
  const step = Math.min(STEPS.length - 1, Math.floor(p * STEPS.length));
  const local = Math.min(1, p * STEPS.length - step);
  const level = step === 2 ? Math.min(3, Math.floor(local * 4.4)) : 0;
  return { step, local, level };
}

export function PhoneStory() {
  const [ref, progress] = useScrollProgress<HTMLElement>();
  const { step, local, level } = storyState(progress);
  const t = useCopy(COPY);
  // Only a missed payment gets light: a red that deepens as the lock escalates.
  const glow = step === 2 ? [0, 0.06, 0.12, 0.2][level] : 0;

  return (
    <section ref={ref} id="story" aria-label={t.section} data-pose="hide" className="relative h-[560vh] bg-[#030303]">
      <a href="#rules" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-20 focus:z-30 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:text-black">
        {t.skip}
      </a>
      <div className="sticky top-0 h-dvh overflow-hidden">
        <div
          aria-hidden
          className="absolute inset-0 transition-[background] duration-700"
          style={{ background: `radial-gradient(48rem 36rem at 58% 52%, rgb(227 16 15 / ${glow}), transparent 65%)` }}
        />
        <div aria-hidden className="story-grid absolute inset-0 opacity-60" />

        <div className="relative mx-auto grid h-full max-w-6xl items-center gap-6 px-4 pb-6 pt-28 sm:px-6 md:pt-24 lg:grid-cols-[minmax(0,1fr)_340px_230px] lg:gap-10 lg:pt-16">
          {/* Copy */}
          <div className="relative min-h-[17rem] sm:min-h-[15rem] lg:min-h-[26rem]">
            {t.steps.map((x, i) => (
              <div
                key={x.title}
                aria-hidden={i !== step}
                className="absolute inset-x-0 top-0 transition-[opacity,transform,filter] duration-700 ease-[cubic-bezier(.16,1,.3,1)]"
                style={{
                  opacity: i === step ? 1 : 0,
                  transform: `translateY(${i === step ? 0 : i < step ? -28 : 28}px)`,
                  filter: i === step ? "none" : "blur(6px)",
                }}
              >
                <div className="flex items-end gap-4">
                  <span className="font-serif text-[64px] leading-[0.8] text-transparent sm:text-[120px]" style={{ WebkitTextStroke: "1.5px rgb(255 255 255 / 0.28)" }}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="mb-1 font-mono text-xs uppercase tracking-[0.12em] text-white/60 sm:mb-3">{x.kicker}</span>
                </div>
                <h2 className="mt-3 max-w-[16ch] font-serif text-[32px] leading-[1] text-white sm:mt-5 sm:text-[54px]">{x.title}</h2>
                <p className="mt-4 max-w-[44ch] text-[15px] leading-relaxed text-white/80 sm:mt-6 sm:text-[18px]">{x.body}</p>
              </div>
            ))}
          </div>

          {/* Phone */}
          <div className="relative mx-auto -mb-36 -mt-20 origin-center scale-[0.6] sm:my-0 sm:scale-[0.82] lg:scale-[0.86] xl:scale-[0.9]" style={{ perspective: "1400px" }}>
            <div
              className="transition-transform duration-[900ms] ease-[cubic-bezier(.16,1,.3,1)]"
              style={{ transform: `rotateY(${(step % 2 ? -1 : 1) * 7}deg) rotateX(4deg)` }}
            >
              <Phone>
                <Screen show={step === 0}>
                  <EnrollScreen local={step === 0 ? local : 1} />
                </Screen>
                <Screen show={step === 1}>
                  <HeartbeatScreen active={step === 1} />
                </Screen>
                <Screen show={step === 2}>
                  <PhoneSimulator bare level={level} now={1796377260} amountDue={30_150105n} nextStepIn={null} caption={t.dayCaptions[level]} />
                </Screen>
                <Screen show={step === 3}>
                  <PaidScreen active={step === 3} local={local} />
                </Screen>
                <Screen show={step === 4}>
                  <InvestorScreen />
                </Screen>
              </Phone>
            </div>
            <div aria-hidden className="mx-auto mt-6 h-6 w-56 rounded-[50%] bg-black/70 blur-xl" />
          </div>

          {/* Timeline of what the contracts recorded */}
          <div className="hidden lg:block">
            <LevelMeter level={step === 2 ? level : step > 2 ? 0 : -1} />
            <ol className="relative mt-8">
              <span aria-hidden className="absolute bottom-3 left-[7px] top-3 w-px bg-white/10" />
              <span
                aria-hidden
                className="absolute left-[7px] top-3 w-px bg-white transition-[height] duration-500"
                style={{ height: `calc(${((step + local) / STEPS.length) * 100}% - 12px)` }}
              />
              {STEPS.map((x, i) => {
                const tx = txFor(x.tx);
                const on = i <= step;
                return (
                  <li key={x.lane} className="relative pb-5 pl-7 last:pb-0">
                    <span
                      aria-hidden
                      className={`absolute left-0 top-1 grid size-[15px] place-items-center rounded-full border transition-colors duration-500 ${
                        on ? "border-white bg-white" : "border-white/25 bg-[#070707]"
                      }`}
                    >
                      {i === step && <span className="absolute size-[15px] animate-ping rounded-full bg-white/50" />}
                    </span>
                    <p className={`font-mono text-[11.5px] transition-colors duration-500 ${on ? "text-white" : "text-white/40"}`}>{x.lane}</p>
                    {on && tx ? (
                      <a href={chains[tx.chain].explorer.tx(tx.txHash)} target="_blank" rel="noreferrer" className="font-mono text-[10.5px] text-white/55 underline decoration-white/20 underline-offset-2 hover:text-white">
                        {tx.txHash.slice(0, 12)}… Fuji
                      </a>
                    ) : (
                      <p className="font-mono text-[10.5px] text-white/25">{t.waiting}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        {/* Step progress across the bottom (all sizes) */}
        <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-6xl gap-1.5 px-4 pb-5 sm:px-6">
          {t.steps.map((x, i) => (
            <span key={x.kicker} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
              <span className="block h-full bg-white" style={{ width: `${i < step ? 100 : i === step ? Math.round(local * 100) : 0}%` }} />
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function Screen({ show, children }: { show: boolean; children: React.ReactNode }) {
  return (
    <div
      aria-hidden={!show}
      className="absolute inset-0 transition-[opacity,transform] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
      style={{ opacity: show ? 1 : 0, transform: show ? "scale(1)" : "scale(1.04)" }}
    >
      {children}
    </div>
  );
}

function StatusBar({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-between px-6 pt-4 text-[11px] font-semibold text-white/85">
      <span>{label}</span>
      <span>Safaricom</span>
    </div>
  );
}

/** Step 1: the secure chip, a key forming inside it, the public key leaving for the chain. */
function EnrollScreen({ local }: { local: number }) {
  const k = Math.min(1, local * 1.8);
  const pub = "04a1f9…c3e7b2";
  const t = useCopy(COPY);
  return (
    <div className="flex h-full flex-col px-6">
      <StatusBar label={t.setup} />
      <p className="mt-8 text-center text-[13px] text-white/60">{t.securing}</p>
      <div className="relative mx-auto mt-6 grid size-44 place-items-center">
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90">
          <circle cx="50" cy="50" r="46" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="3" />
          <circle cx="50" cy="50" r="46" fill="none" stroke="var(--color-accent)" strokeWidth="3" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - k} />
        </svg>
        <div className="relative grid size-24 place-items-center rounded-2xl border border-white/15 bg-[#151515]">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} aria-hidden className="absolute h-[2px] w-3 bg-white/25" style={{ left: -12, top: 18 + i * 18 }} />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <span key={`r${i}`} aria-hidden className="absolute h-[2px] w-3 bg-white/25" style={{ right: -12, top: 18 + i * 18 }} />
          ))}
          <svg viewBox="0 0 48 48" className="size-12" style={{ opacity: 0.25 + k * 0.75 }}>
            <circle cx="17" cy="24" r="8" fill="none" stroke="var(--color-accent)" strokeWidth="3.5" />
            <path d="M25 24h16m-5 0v6m-6-6v4" fill="none" stroke="var(--color-accent)" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </div>
      </div>
      <p className="mt-6 text-center text-xl font-extrabold tracking-[-0.02em] text-white">{k < 1 ? t.generating : t.sealed}</p>
      <p className="mt-1 text-center font-mono text-[11px] text-white/50">{t.nonExportable}</p>
      <div className="mt-auto mb-10 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/45">Public key → DeviceRegistry</p>
        <p className="mt-1.5 font-mono text-[13px] text-white">{pub}</p>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/10">
          <span className="block h-full bg-accent transition-[width] duration-300" style={{ width: `${Math.round(k * 100)}%` }} />
        </div>
      </div>
    </div>
  );
}

/** Step 2: a live ECG trace across the screen and signed beats leaving for the chain. */
function HeartbeatScreen({ active }: { active: boolean }) {
  const beat = "h26l5-26 6 50 6-24h27";
  const t = useCopy(COPY);
  return (
    <div className="flex h-full flex-col px-6">
      <StatusBar label={t.day1} />
      <p className="mt-8 font-mono text-[11px] uppercase tracking-[0.1em] text-white/50">{t.heartbeat}</p>
      <p className="mt-1 text-[34px] font-black leading-none tracking-[-0.04em] text-white">{t.signed(128)}</p>
      <div className="relative mt-8 h-32 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
        <svg viewBox="0 0 560 128" preserveAspectRatio="none" className={`absolute inset-y-0 left-0 h-full w-[200%] ${active ? "ecg-scroll" : ""}`}>
          <path d={`M0 64${beat}${beat}${beat}${beat}${beat}${beat}${beat}${beat}`} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
        <span aria-hidden className="absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#0b0b0b] to-transparent" />
      </div>
      <dl className="mt-6 space-y-2.5 font-mono text-[12px]">
        {[
          ["seq", "128"],
          ["anchor", "block 62,051,903"],
          ["sig", "r 0x73ef… s 0x0a27…"],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-white/10 pb-2">
            <dt className="text-white/45">{k}</dt>
            <dd className="text-white/90">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto mb-10 flex items-center gap-3 rounded-2xl bg-accent/15 p-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-black">
          <svg viewBox="0 0 16 16" className="size-4"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
        </span>
        <p className="text-[13px] leading-snug text-white">
          {t.verified} <span className="font-mono">0x0100</span>
        </p>
      </div>
    </div>
  );
}

/** Step 4: pay, confirm, and the padlock opens. */
function PaidScreen({ active, local }: { active: boolean; local: number }) {
  const paid = !active || local > 0.3;
  const t = useCopy(COPY);
  return (
    <div className="flex h-full flex-col px-6">
      <StatusBar label={t.day38} />
      <div className="mt-14 flex flex-col items-center">
        <div className={`grid size-28 place-items-center rounded-full transition-colors duration-500 ${paid ? "bg-accent/20" : "bg-white/[0.06]"}`}>
          <svg viewBox="0 0 48 48" className="size-14">
            <rect x="11" y="22" width="26" height="19" rx="4" fill={paid ? "var(--color-accent)" : "#3a3a3a"} style={{ transition: "fill .5s" }} />
            <path
              d="M17 22v-6a7 7 0 0 1 14 0v6"
              fill="none"
              stroke={paid ? "var(--color-accent)" : "#3a3a3a"}
              strokeWidth="4"
              strokeLinecap="round"
              style={{ transformOrigin: "31px 22px", transform: paid ? "translateY(-4px) rotate(28deg)" : "none", transition: "transform .6s cubic-bezier(.34,1.56,.64,1), stroke .5s" }}
            />
          </svg>
        </div>
        <p className="mt-6 text-[30px] font-black leading-none tracking-[-0.04em] text-white">{paid ? t.unlocked : t.paying}</p>
        <p className="mt-2 text-[13px] text-white/60">{paid ? t.unlockedNote : t.payingNote}</p>
      </div>
      <div className="mt-10 space-y-2.5">
        {t.paidRows.map(([k, v], i) => (
          <div key={k} className="flex items-center justify-between rounded-xl border border-white/10 px-4 py-3 text-[13px]">
            <span className="text-white/60">{k}</span>
            <span className={`font-semibold transition-colors duration-500 ${i === 0 || paid ? "text-white" : "text-white/30"}`}>{v}</span>
          </div>
        ))}
      </div>
      <p className="mt-auto mb-10 text-center text-[11px] leading-relaxed text-white/45">{t.paidFoot}</p>
    </div>
  );
}

/** Step 5: the investor's view with live pool numbers. */
function InvestorScreen() {
  const snap = usePoolSnapshot();
  const s = snap.data;
  const c = s ? collateralMetrics(s, lastHeartbeats(s, null)) : null;
  const pool = s ? Number(s.poolValue) / 1e6 : 0;
  const junior = s && s.poolValue > 0n ? Number(s.juniorValue) / Number(s.poolValue) : 0.25;
  const t = useCopy(COPY);
  return (
    <div className="flex h-full flex-col px-6">
      <StatusBar label={t.investor} />
      <p className="mt-8 font-mono text-[11px] uppercase tracking-[0.1em] text-white/50">{t.poolLive}</p>
      <p className="mt-1 text-[38px] font-black leading-none tracking-[-0.04em] text-white">
        {pool.toFixed(2)} <span className="text-base font-semibold text-white/50">USDC</span>
      </p>
      <div className="mt-6 flex h-3 overflow-hidden rounded-full">
        <span className="bg-junior" style={{ width: `${junior * 100}%` }} />
        <span className="flex-1 bg-senior" />
      </div>
      <p className="mt-2 flex justify-between text-[11px] text-white/55">
        <span>{t.junior} {Math.round(junior * 100)}%</span>
        <span>{t.senior} {Math.round((1 - junior) * 100)}%</span>
      </p>
      <div className="mt-7 grid grid-cols-2 gap-3">
        {[
          [t.fresh, c?.freshRatio != null ? `${Math.round(c.freshRatio * 100)}%` : "–", "text-accent"],
          [t.dark, c?.darkRatio != null ? `${Math.round(c.darkRatio * 100)}%` : "–", "text-white"],
        ].map(([k, v, tone]) => (
          <div key={k} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-[11px] text-white/55">{k}</p>
            <p className={`mt-1 text-2xl font-black tracking-[-0.03em] ${tone}`}>{v}</p>
          </div>
        ))}
      </div>
      <p className="mt-7 font-mono text-[11px] uppercase tracking-[0.1em] text-white/50">{t.loans}</p>
      <ul className="mt-2 divide-y divide-white/10 rounded-2xl border border-white/10">
        {(s?.loans ?? []).slice(0, 3).map((l) => (
          <li key={l.id.toString()} className="flex items-center justify-between px-4 py-3 text-[13px]">
            <span className="text-white">{t.loan(l.id.toString())}</span>
            <span className="flex items-center gap-2 text-white/70">
              <span className="size-2 rounded-full" style={{ background: LEVEL_COLORS[l.lockLevel] ?? LEVEL_COLORS[0] }} />
              {t.levelNames[l.lockLevel] ?? t.levelNames[0]}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-auto mb-9 text-[11px] leading-relaxed text-white/45">{t.readNow}</p>
    </div>
  );
}

/** The four-step lock ladder, lit up to the current level. */
function LevelMeter({ level }: { level: number }) {
  const t = useCopy(COPY);
  return (
    <div aria-label={level < 0 ? t.lockLevel : t.lockLevelAria(level, t.levelNames[level])}>
      <div className="flex h-24 items-end gap-2">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="w-8 rounded-md transition-[background-color] duration-500"
            style={{ height: `${28 + i * 24}%`, background: level >= i ? LEVEL_COLORS[i] : "rgb(255 255 255 / 0.08)" }}
          />
        ))}
      </div>
      <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.1em] text-white/60">{level < 0 ? t.lockLevel : t.levelLine(level, t.levelNames[level])}</p>
    </div>
  );
}
