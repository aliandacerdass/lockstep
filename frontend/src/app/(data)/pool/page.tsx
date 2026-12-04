"use client";

import Link from "next/link";
import { BlockStamp, EmptyState, ExtLink, ErrorState, LEVEL_NAMES, MockBadge, Panel, Row, Skeleton } from "@/components/ui";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { GoDark } from "@/components/GoDark";
import { StressTest } from "@/components/StressTest";
import { useTicker } from "@/hooks/useMotion";
import { contracts, explorerFor } from "@/config/contracts";
import { useEventIndex, usePoolSnapshot } from "@/hooks/useChainData";
import { formatInt, formatPct, formatUsdc } from "@/lib/format";
import {
  SUBORDINATION_FLOOR,
  collateralMetrics,
  isInNav,
  lastHeartbeats,
  repaymentMetrics,
  type CollateralMetrics,
  type RepaymentMetrics,
} from "@/lib/metrics";
import type { PoolSnapshot } from "@/lib/snapshot";

const toNum = (v: bigint) => Number(v) / 1e6;

/** Counts to a new value when the pool changes (2 decimals, like USDC amounts elsewhere). */
function Ticker({ value }: { value: number }) {
  const shown = useTicker(value) ?? value;
  return <>{shown.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>;
}
const LEVEL_COLORS = ["var(--color-lv0)", "var(--color-lv1)", "var(--color-lv2)", "var(--color-lv3)"];

/** Turkish puts the percent sign first: "24.5%" → "%24.5". */
const trPct = (v: string) => (v.endsWith("%") ? `%${v.slice(0, -1)}` : v);

const COPY: Copy<{
  errorTitle: string;
  errorDetail: (msg: string) => string;
  stressTitle: string;
  stressAside: string;
  liveFrom: (block: string) => string;
  noActive: (pool: string) => string;
  freshHeadline: (pct: string) => string;
  loanCount: (n: number) => string;
  findingBody: (loans: string, outstanding: string, buffer: string, floor: number) => string;
  capitalTitle: string;
  poolValue: string;
  juniorBarLabel: (pct: string) => string;
  floor: string;
  juniorBuffer: (pct: string) => string;
  senior: (pct: string) => string;
  rows: {
    seniorValue: [string, string];
    juniorValue: [string, string];
    cash: [string, string];
    nav: [string, string];
    outstanding: string;
    activeLoans: string;
    room: [string, string];
  };
  collateralTitle: string;
  noActiveTitle: string;
  noActiveBody: string;
  fresh: string;
  freshNote: (fresh: string, outstanding: string) => string;
  dark: string;
  darkNote: (dark: string) => string;
  lockLevel: string;
  levels: readonly string[];
  heartbeatsNote: string;
  eventsReady: string;
  eventsFailed: string;
  eventsIndexing: string;
  perform: string;
  devicesLink: string;
  repaymentTitle: string;
  noLoansTitle: string;
  noLoansBody: string;
  demoMock: string;
  demoNote: string;
  rrLabel: string;
  rrNone: string;
  rrNote: (paid: string, planned: string) => string;
  rar30Note: (amount: string) => string;
  parLabel: string;
  parNote: (amount: string) => string;
  paymentsLabel: string;
  paymentsEvents: string;
  indexing: string;
  indexUnavailable: string;
  method: [string, string, string];
}> = {
  en: {
    errorTitle: "Could not read the pool from Fuji.",
    errorDetail: (msg) => `The public RPC did not answer (${msg}). Data refreshes automatically.`,
    stressTitle: "Stress test",
    stressAside: "Starts from the live pool value and junior value",
    liveFrom: (block) => `Live from Avalanche Fuji, block ${block}`,
    noActive: (pool) => `No active loans right now. The pool holds ${pool} USDC, waiting to fund phones.`,
    freshHeadline: (pct) => `${pct} of active loan principal sits on phones that signed a heartbeat on chain in the last 24 hours.`,
    loanCount: (n) => (n === 1 ? "One active loan" : `${n} active loans`),
    findingBody: (loans, outstanding, buffer, floor) =>
      `${loans} with ${outstanding} USDC outstanding. Junior first-loss capital is ${buffer} of the pool, against a ${floor}% floor the contract enforces. Every figure on this page is read from the contracts at one block; none is reported by the lender.`,
    capitalTitle: "Capital structure",
    poolValue: "Pool value",
    juniorBarLabel: (pct) => `Junior ${pct} of pool, floor 20%`,
    floor: "20% floor",
    juniorBuffer: (pct) => `Junior buffer ${pct}`,
    senior: (pct) => `Senior ${pct}`,
    rows: {
      seniorValue: ["Senior value", "min(senior claim, pool value)"],
      juniorValue: ["Junior value", "pool value − senior value; takes losses first"],
      cash: ["Cash", "internal counter, not balanceOf"],
      nav: ["NAV", "Σ outstanding × (1 − provision by days late)"],
      outstanding: "Outstanding principal",
      activeLoans: "Active loans",
      room: ["Room for new senior deposits", "keeps junior ≥ 20%"],
    },
    collateralTitle: "Collateral integrity",
    noActiveTitle: "No active loans to check.",
    noActiveBody: "Collateral metrics appear once a loan is originated against an enrolled phone.",
    fresh: "Fresh collateral",
    freshNote: (fresh, outstanding) => `${fresh} of ${outstanding} USDC principal; device heartbeat ≤ 24 h old`,
    dark: "Dark receivables",
    darkNote: (dark) => `No heartbeat for 24 h and payment late; ${dark} USDC`,
    lockLevel: "Lock level by principal",
    levels: LEVEL_NAMES,
    heartbeatsNote:
      "Heartbeats are P-256 signatures from the phone's secure hardware, verified on chain by the Avalanche precompile at 0x0100. Lock levels come from",
    eventsReady: "Last heartbeat per device joined from Heartbeat events.",
    eventsFailed: "Event index unavailable; last heartbeat read from HeartbeatHub.status, which only a verified heartbeat writes.",
    eventsIndexing: "Indexing Heartbeat events…",
    perform: "Device data is kept apart from repayment metrics, as PERFORM 2026 requires.",
    devicesLink: "See every device and its heartbeat transactions",
    repaymentTitle: "Repayment, from payment events only",
    noLoansTitle: "No loans originated yet.",
    noLoansBody: "Repayment rates need at least one loan with an instalment due.",
    demoMock: "Demo time scale: 1 day = 30 s, a contract parameter of the DEMO lock profile.",
    demoNote:
      "Demo loans run on a 30-second instalment clock, so an unpaid demo loan is late within minutes. These rates describe the demo book, not a forecast.",
    rrLabel: "Repayment rate, plan vs paid",
    rrNone: "No instalment due yet",
    rrNote: (paid, planned) => `${paid} paid of ${planned} USDC due`,
    rar30Note: (amount) => `${amount} USDC more than 30 days past paidUntil`,
    parLabel: "Late at all (PAR>0)",
    parNote: (amount) => `${amount} USDC past paidUntil`,
    paymentsLabel: "Payments recorded",
    paymentsEvents: "InstallmentPaid events",
    indexing: "Indexing events…",
    indexUnavailable: "Event index unavailable",
    method: [
      "Metrics follow the GOGLA PAYGo PERFORM 2026 definitions and never use lock data. Paid =",
      "the pool's paidTotal per loan; due = instalments whose date has passed at the block time.",
      "Demo loans use 30-second instalments; RAR30 counts real days, so a demo loan that is minutes late shows in PAR>0 but not in RAR30.",
    ],
  },
  tr: {
    errorTitle: "Havuz Fuji'den okunamadı.",
    errorDetail: (msg) => `Herkese açık RPC yanıt vermedi (${msg}). Veriler otomatik olarak yenilenir.`,
    stressTitle: "Stres testi",
    stressAside: "Canlı havuz değeri ve ast dilim değeriyle başlar",
    liveFrom: (block) => `Avalanche Fuji'den canlı, blok ${block}`,
    noActive: (pool) => `Şu an aktif kredi yok. Havuzda ${pool} USDC var; telefon finanse etmek için bekliyor.`,
    freshHeadline: (pct) => `Aktif kredi anaparasının ${trPct(pct)} kadarı, son 24 saatte zincir üzerinde sinyal imzalamış telefonlara dayanıyor.`,
    loanCount: (n) => (n === 1 ? "Bir aktif kredi" : `${n} aktif kredi`),
    findingBody: (loans, outstanding, buffer, floor) =>
      `${loans}, ${outstanding} USDC kalan anapara. Ast dilimdeki ilk zarar sermayesi havuzun ${trPct(buffer)} kadarı; sözleşmenin uyguladığı taban %${floor}. Bu sayfadaki her rakam tek bir blokta sözleşmelerden okunur; hiçbiri kredi veren tarafından bildirilmez.`,
    capitalTitle: "Sermaye yapısı",
    poolValue: "Havuz değeri",
    juniorBarLabel: (pct) => `Ast dilim havuzun ${trPct(pct)} kadarı, taban %20`,
    floor: "%20 taban",
    juniorBuffer: (pct) => `Ast dilim tamponu ${pct}`,
    senior: (pct) => `Kıdemli ${pct}`,
    rows: {
      seniorValue: ["Kıdemli değer", "min(kıdemli alacak, havuz değeri)"],
      juniorValue: ["Ast değer", "havuz değeri − kıdemli değer; zararı önce o üstlenir"],
      cash: ["Nakit", "iç sayaç, balanceOf değil"],
      nav: ["NAV", "Σ kalan × (1 − gecikme gününe göre karşılık)"],
      outstanding: "Kalan anapara",
      activeLoans: "Aktif krediler",
      room: ["Yeni kıdemli yatırımlar için alan", "ast dilimi ≥ %20 tutar"],
    },
    collateralTitle: "Teminat bütünlüğü",
    noActiveTitle: "Kontrol edilecek aktif kredi yok.",
    noActiveBody: "Kayıtlı bir telefona kredi açıldığında teminat metrikleri görünür.",
    fresh: "Canlı teminat",
    freshNote: (fresh, outstanding) => `${outstanding} USDC anaparanın ${fresh} USDC kadarı; cihaz sinyali ≤ 24 saatlik`,
    dark: "Sessiz alacaklar",
    darkNote: (dark) => `24 saattir sinyal yok ve ödeme gecikmiş; ${dark} USDC`,
    lockLevel: "Anaparaya göre kilit seviyesi",
    levels: ["Açık", "Uyarı", "Kısmi kısıtlama", "Tam kısıtlama"],
    heartbeatsNote:
      "Sinyaller, telefonun güvenli donanımından gelen P-256 imzalarıdır ve zincir üzerinde 0x0100 adresindeki Avalanche precompile'ı ile doğrulanır. Kilit seviyeleri şuradan gelir:",
    eventsReady: "Her cihazın son sinyali Heartbeat olaylarından birleştirilir.",
    eventsFailed: "Olay dizini kullanılamıyor; son sinyal, yalnızca doğrulanmış bir sinyalin yazdığı HeartbeatHub.status'tan okunur.",
    eventsIndexing: "Heartbeat olayları dizinleniyor…",
    perform: "PERFORM 2026'nın gerektirdiği gibi cihaz verileri geri ödeme metriklerinden ayrı tutulur.",
    devicesLink: "Tüm cihazları ve sinyal işlemlerini görün",
    repaymentTitle: "Geri ödeme, yalnızca ödeme olaylarından",
    noLoansTitle: "Henüz kredi açılmadı.",
    noLoansBody: "Geri ödeme oranları için vadesi gelmiş taksiti olan en az bir kredi gerekir.",
    demoMock: "Demo zaman ölçeği: 1 gün = 30 sn; DEMO kilit profilinin bir sözleşme parametresi.",
    demoNote:
      "Demo kredileri 30 saniyelik taksit saatiyle çalışır; ödenmeyen bir demo kredisi dakikalar içinde gecikir. Bu oranlar demo portföyünü anlatır, tahmin değildir.",
    rrLabel: "Geri ödeme oranı, plan ve ödenen",
    rrNone: "Henüz vadesi gelen taksit yok",
    rrNote: (paid, planned) => `Vadesi gelen ${planned} USDC'nin ${paid} kadarı ödendi`,
    rar30Note: (amount) => `${amount} USDC, paidUntil'den 30 günden fazla geçmiş`,
    parLabel: "Herhangi bir gecikme (PAR>0)",
    parNote: (amount) => `${amount} USDC, paidUntil'i geçmiş`,
    paymentsLabel: "Kaydedilen ödemeler",
    paymentsEvents: "InstallmentPaid olayları",
    indexing: "Olaylar dizinleniyor…",
    indexUnavailable: "Olay dizini kullanılamıyor",
    method: [
      "Metrikler GOGLA PAYGo PERFORM 2026 tanımlarını izler ve kilit verisini hiç kullanmaz. Ödenen =",
      "havuzun kredi başına paidTotal değeri; vadesi gelen = tarihi blok zamanında geçmiş taksitler.",
      "Demo kredileri 30 saniyelik taksit kullanır; RAR30 gerçek günleri sayar, bu yüzden dakikalarca gecikmiş bir demo kredisi PAR>0'da görünür ama RAR30'da görünmez.",
    ],
  },
};

export default function OverviewPage() {
  const snap = usePoolSnapshot();
  const events = useEventIndex();
  const t = useCopy(COPY);

  if (snap.isError && !snap.data) {
    return (
      <ErrorState
        title={t.errorTitle}
        detail={t.errorDetail(snap.error.message)}
        onRetry={() => snap.refetch()}
      />
    );
  }

  const s = snap.data;
  const beats = s ? lastHeartbeats(s, events.data?.heartbeats ?? null) : null;
  const collateral = s && beats ? collateralMetrics(s, beats) : null;
  const repayment = s ? repaymentMetrics(s, events.data?.payments ?? null) : null;

  return (
    <div className="space-y-10">
      <Finding snapshot={s} collateral={collateral} />

      <div className="grid gap-6 lg:grid-cols-2">
        <CapitalPanel snapshot={s} collateral={collateral} />
        <CollateralPanel snapshot={s} collateral={collateral} eventsReady={!!events.data} eventsFailed={events.isError} />
      </div>

      {s && beats && s.loans.some(isInNav) && <GoDark snapshot={s} beats={beats} />}

      <RepaymentPanel snapshot={s} repayment={repayment} eventsLoading={events.isLoading} />

      <Panel
        title={t.stressTitle}
        aside={<span className="text-xs text-muted">{t.stressAside}</span>}
      >
        {s ? (
          <StressTest poolValue={toNum(s.poolValue)} juniorValue={toNum(s.juniorValue)} />
        ) : (
          <Skeleton className="h-40 w-full" />
        )}
      </Panel>
    </div>
  );
}

function Finding({ snapshot: s, collateral: c }: { snapshot?: PoolSnapshot; collateral: CollateralMetrics | null }) {
  const t = useCopy(COPY);
  if (!s || !c) {
    return (
      <section aria-busy className="max-w-3xl space-y-3">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-4/5" />
      </section>
    );
  }
  const buffer = s.poolValue === 0n ? null : toNum(s.juniorValue) / toNum(s.poolValue);
  return (
    <section className="max-w-3xl">
      <p className="flex items-center gap-2 text-xs text-muted">
        <span className="live-dot size-1.5 rounded-full bg-accent" aria-hidden />
        {t.liveFrom(formatInt(s.blockNumber))}
      </p>
      <h1 className="mt-3 font-serif text-[clamp(1.8rem,3.6vw,2.6rem)] leading-[1.05] text-ink text-balance">
        {c.activeCount === 0
          ? t.noActive(formatUsdc(s.poolValue))
          : t.freshHeadline(formatPct(c.freshRatio, 0))}
      </h1>
      <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-2">
        {t.findingBody(t.loanCount(c.activeCount), formatUsdc(c.outstanding), formatPct(buffer), SUBORDINATION_FLOOR * 100)}
      </p>
    </section>
  );
}

function CapitalPanel({ snapshot: s, collateral: c }: { snapshot?: PoolSnapshot; collateral: CollateralMetrics | null }) {
  const buffer = s && s.poolValue > 0n ? toNum(s.juniorValue) / toNum(s.poolValue) : 0;
  const t = useCopy(COPY);
  return (
    <Panel title={t.capitalTitle} aside={<BlockStamp block={s?.blockNumber} contract={contracts.pool} contractLabel="LockstepPool" />}>
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted">{t.poolValue}</span>
        <span className="font-serif text-3xl text-ink">{s ? <Ticker value={toNum(s.poolValue)} /> : <Skeleton className="w-32" />}<span className="ml-1.5 font-sans text-sm text-muted">USDC</span></span>
      </div>

      <div className="mt-4">
        <div className="relative h-9 overflow-hidden rounded bg-sunken" role="img" aria-label={t.juniorBarLabel(formatPct(buffer))}>
          {s && (
            <>
              <div className="bar-grow absolute inset-y-0 left-0 bg-junior transition-[width] duration-700" style={{ width: `${buffer * 100}%` }} />
              <div className="bar-grow-right absolute inset-y-0 right-0 bg-senior transition-[width] duration-700" style={{ width: `${(1 - buffer) * 100}%` }} />
            </>
          )}
          <div className="absolute inset-y-0 border-l-2 border-dashed border-white" style={{ left: `${SUBORDINATION_FLOOR * 100}%` }} />
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-muted">
          <span className="absolute -translate-x-1/2" style={{ left: `${SUBORDINATION_FLOOR * 100}%` }}>
            {t.floor}
          </span>
        </div>
        <div className="mt-1 flex justify-between text-xs">
          <span className="font-semibold text-junior-ink">{t.juniorBuffer(formatPct(s ? buffer : null))}</span>
          <span className="font-semibold text-senior">{t.senior(formatPct(s ? 1 - buffer : null))}</span>
        </div>
      </div>

      <dl className="mt-4">
        <Row label={t.rows.seniorValue[0]} hint={t.rows.seniorValue[1]}>{s ? `${formatUsdc(s.seniorValue)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label={t.rows.juniorValue[0]} hint={t.rows.juniorValue[1]}>{s ? `${formatUsdc(s.juniorValue)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label={t.rows.cash[0]} hint={t.rows.cash[1]}>{s ? `${formatUsdc(s.cash)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label={t.rows.nav[0]} hint={t.rows.nav[1]}>{s ? `${formatUsdc(s.nav)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label={t.rows.outstanding}>{c ? `${formatUsdc(c.outstanding)} USDC` : <Skeleton className="w-24" />}</Row>
        <Row label={t.rows.activeLoans}>{s ? formatInt(s.activeLoanIds.length) : <Skeleton className="w-8" />}</Row>
        <Row label={t.rows.room[0]} hint={t.rows.room[1]}>{s ? `${formatUsdc(s.maxSeniorDeposit)} USDC` : <Skeleton className="w-24" />}</Row>
      </dl>
    </Panel>
  );
}

function CollateralPanel({
  snapshot: s,
  collateral: c,
  eventsReady,
  eventsFailed,
}: {
  snapshot?: PoolSnapshot;
  collateral: CollateralMetrics | null;
  eventsReady: boolean;
  eventsFailed: boolean;
}) {
  const t = useCopy(COPY);
  return (
    <Panel title={t.collateralTitle} aside={<BlockStamp block={s?.deviceBlock} contract={contracts.heartbeatHub} contractLabel="HeartbeatHub" />}>
      {!c ? (
        <Skeleton className="h-48 w-full" />
      ) : c.activeCount === 0 ? (
        <EmptyState title={t.noActiveTitle}>{t.noActiveBody}</EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-5">
            <div>
              <p className="text-sm text-muted">{t.fresh}</p>
              <p className="mt-1 font-serif text-4xl text-accent-ink">{formatPct(c.freshRatio, 0)}</p>
              <p className="mt-1 text-xs leading-snug text-muted">
                {t.freshNote(formatUsdc(c.freshPrincipal), formatUsdc(c.outstanding))}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted">{t.dark}</p>
              <p className={`mt-1 font-serif text-4xl ${c.darkPrincipal > 0n ? "text-danger" : "text-ink"}`}>{formatPct(c.darkRatio, 0)}</p>
              <p className="mt-1 text-xs leading-snug text-muted">{t.darkNote(formatUsdc(c.darkPrincipal))}</p>
            </div>
          </div>

          <div className="mt-6">
            <p className="text-sm font-medium text-ink">{t.lockLevel}</p>
            <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-sunken">
              {c.levels.map((l) =>
                l.principal > 0n ? (
                  <div
                    key={l.level}
                    className="bar-grow transition-[width] duration-700"
                    style={{ width: `${(toNum(l.principal) / toNum(c.outstanding)) * 100}%`, background: LEVEL_COLORS[l.level] }}
                    title={`${t.levels[l.level]}: ${formatUsdc(l.principal)} USDC`}
                  />
                ) : null,
              )}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {c.levels.map((l) => (
                <li key={l.level} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-ink-2">
                    <span className="size-2 rounded-full" style={{ background: LEVEL_COLORS[l.level] }} aria-hidden />
                    {l.level} {t.levels[l.level]}
                  </span>
                  <span className="text-muted">{l.count}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      <p className="mt-5 border-t border-line pt-3 text-xs leading-relaxed text-muted">
        {t.heartbeatsNote}{" "}
        <ExtLink href={explorerFor(contracts.lockRegistry).address(contracts.lockRegistry)}>LockRegistry.lockLevel</ExtLink>.{" "}
        {eventsReady
          ? t.eventsReady
          : eventsFailed
            ? t.eventsFailed
            : t.eventsIndexing}{" "}
        {t.perform}
      </p>
      <Link href="/devices" className="mt-3 inline-block text-sm font-semibold text-accent underline-offset-2 hover:underline">
        {t.devicesLink}
      </Link>
    </Panel>
  );
}

function RepaymentPanel({ snapshot: s, repayment: r, eventsLoading }: { snapshot?: PoolSnapshot; repayment: RepaymentMetrics | null; eventsLoading: boolean }) {
  const t = useCopy(COPY);
  return (
    <Panel
      title={t.repaymentTitle}
      aside={<BlockStamp block={s?.blockNumber} contract={contracts.pool} contractLabel="LockstepPool" />}
    >
      {!r || !s ? (
        <Skeleton className="h-24 w-full" />
      ) : s.loans.length === 0 ? (
        <EmptyState title={t.noLoansTitle}>{t.noLoansBody}</EmptyState>
      ) : (
        <>
          <p className="mb-5 flex flex-wrap items-center gap-2 rounded-lg bg-sunken px-3 py-2 text-sm text-ink-2">
            <MockBadge title={t.demoMock} />
            {t.demoNote}
          </p>
          <dl className="grid grid-cols-2 gap-6 md:grid-cols-4">
            <Metric label={t.rrLabel} value={formatPct(r.rrPlanVsPaid)} note={r.planned === 0n ? t.rrNone : t.rrNote(formatUsdc(r.paid), formatUsdc(r.planned))} />
            <Metric label="RAR30" value={formatPct(r.rar30)} note={t.rar30Note(formatUsdc(r.rar30Principal))} />
            <Metric label={t.parLabel} value={formatPct(r.parAny)} note={t.parNote(formatUsdc(r.parAnyPrincipal))} />
            <Metric
              label={t.paymentsLabel}
              value={r.paymentCount !== null ? formatInt(r.paymentCount) : "–"}
              note={r.paymentCount !== null ? t.paymentsEvents : eventsLoading ? t.indexing : t.indexUnavailable}
            />
          </dl>
          <p className="mt-5 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            {t.method[0]}{" "}
            {t.method[1]}{" "}
            {t.method[2]}
          </p>
        </>
      )}
    </Panel>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-serif text-3xl text-ink">{value}</dd>
      <dd className="mt-1 text-xs leading-snug text-muted">{note}</dd>
    </div>
  );
}
