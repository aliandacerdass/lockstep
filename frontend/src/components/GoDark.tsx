"use client";

import { useState } from "react";
import { MockBadge, Panel } from "@/components/ui";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { formatPct, formatUsdc } from "@/lib/format";
import { collateralMetrics, isInNav, shortDevice, type LastHeartbeat } from "@/lib/metrics";
import type { PoolSnapshot } from "@/lib/snapshot";

const COPY: Copy<{
  title: string;
  mock: string;
  intro: string;
  loan: (id: string) => string;
  principal: (amount: string) => string;
  bringBack: (id: bigint) => string;
  goDarkLabel: (id: bigint) => string;
  silent: string;
  goDark: string;
  fresh: string;
  silentCurrent: string;
  dark: string;
  sum: string;
  allLive: string;
  worst: [string, string];
  juniorHolds: (amount: string) => string;
  losesNothing: string;
  takesPart: string;
  live: (pct: string) => string;
  same: string;
}> = {
  en: {
    title: "What if a phone goes dark?",
    mock: "Simulation in your browser: nothing is sent to the chain.",
    intro:
      "A phone that is switched off, wiped or smuggled away stops signing heartbeats. Silence a device below to see what an investor would see the next day. This runs in your browser with the same formulas as the live panel; nothing is sent on chain.",
    loan: (id) => `Loan #${id}`,
    principal: (amount) => `${amount} USDC principal`,
    bringBack: (id) => `Bring loan ${id}'s phone back online`,
    goDarkLabel: (id) => `Make loan ${id}'s phone go dark`,
    silent: "Silent",
    goDark: "Go dark",
    fresh: "Fresh",
    silentCurrent: "Silent, still current",
    dark: "Dark receivables",
    sum: "The three add up to 100% of outstanding principal. Dark means silent for 24 hours and past due.",
    allLive: "Every phone is checking in.",
    worst: ["Worst case, every silent loan is written off with nothing recovered: a loss of ", "."],
    juniorHolds: (amount) => `The junior tranche holds ${amount} USDC, so the senior tranche`,
    losesNothing: "loses nothing",
    takesPart: "takes part of the loss",
    live: (pct) => `live: ${pct}`,
    same: "same as live",
  },
  tr: {
    title: "Bir telefon susarsa ne olur?",
    mock: "Tarayıcınızda simülasyon: zincire hiçbir şey gönderilmez.",
    intro:
      "Kapatılan, sıfırlanan ya da kaçırılan bir telefon sinyal imzalamayı bırakır. Ertesi gün bir yatırımcının ne göreceğini görmek için aşağıdan bir cihazı susturun. Bu hesap, canlı paneldeki formüllerle tarayıcınızda çalışır; zincire hiçbir şey gönderilmez.",
    loan: (id) => `Kredi #${id}`,
    principal: (amount) => `${amount} USDC anapara`,
    bringBack: (id) => `Kredi ${id} telefonunu tekrar çevrimiçi yap`,
    goDarkLabel: (id) => `Kredi ${id} telefonunu sustur`,
    silent: "Sessiz",
    goDark: "Sustur",
    fresh: "Canlı",
    silentCurrent: "Sessiz, ödemesi güncel",
    dark: "Sessiz alacaklar",
    sum: "Üçünün toplamı kalan anaparanın %100'üdür. Sessiz alacak, 24 saattir sinyal yok ve ödeme gecikmiş demektir.",
    allLive: "Tüm telefonlar sinyal gönderiyor.",
    worst: ["En kötü durumda her sessiz kredi hiçbir şey geri alınamadan silinir: ", " zarar."],
    juniorHolds: (amount) => `Ast dilimde ${amount} USDC var; bu yüzden kıdemli dilim`,
    losesNothing: "hiç zarar etmez",
    takesPart: "zararın bir kısmını üstlenir",
    live: (pct) => `canlı: ${pct}`,
    same: "canlıyla aynı",
  },
};

/**
 * "What if this phone stopped checking in?" Silences chosen devices in the browser and recomputes
 * fresh collateral and dark receivables with the same functions the live panel uses.
 */
export function GoDark({ snapshot, beats }: { snapshot: PoolSnapshot; beats: Map<string, LastHeartbeat> }) {
  const [dark, setDark] = useState<Set<string>>(new Set());
  const t = useCopy(COPY);
  const loans = snapshot.loans.filter(isInNav);
  const live = collateralMetrics(snapshot, beats);
  const simulated = new Map([...beats].filter(([id]) => !dark.has(id)));
  const sim = collateralMetrics(snapshot, simulated);

  const silentPrincipal = loans.filter((l) => dark.has(l.deviceId.toLowerCase())).reduce((a, l) => a + l.principal, 0n);
  const toggle = (id: string) =>
    setDark((d) => {
      const n = new Set(d);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Panel title={t.title} aside={<MockBadge title={t.mock} />}>
      <p className="max-w-[64ch] text-sm leading-relaxed text-ink-2">
        {t.intro}
      </p>
      <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ul className="divide-y divide-line rounded-xl border border-line">
          {loans.map((l) => {
            const id = l.deviceId.toLowerCase();
            const off = dark.has(id);
            return (
              <li key={l.id.toString()} className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-sm">
                  <span className="font-medium text-ink">{t.loan(l.id.toString())}</span>
                  <span className="ml-2 font-mono text-xs text-muted">{shortDevice(l.deviceId)}</span>
                  <span className="block text-xs text-muted">{t.principal(formatUsdc(l.principal))}</span>
                </span>
                <button
                  type="button"
                  aria-pressed={off}
                  aria-label={off ? t.bringBack(l.id) : t.goDarkLabel(l.id)}
                  onClick={() => toggle(id)}
                  className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                    off ? "border-line-strong bg-sunken text-muted" : "border-ink text-ink hover:bg-ink hover:text-paper"
                  }`}
                >
                  <span className={`size-2 rounded-full ${off ? "bg-line-strong" : "live-dot bg-accent"}`} aria-hidden />
                  {off ? t.silent : t.goDark}
                </button>
              </li>
            );
          })}
        </ul>
        <div>
          <dl className="grid grid-cols-3 gap-3">
            <Compare label={t.fresh} live={live.freshRatio} sim={sim.freshRatio} worseWhenLower />
            <Compare label={t.silentCurrent} live={silentCurrent(live)} sim={silentCurrent(sim)} />
            <Compare label={t.dark} live={live.darkRatio} sim={sim.darkRatio} />
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-muted">{t.sum}</p>
          <p className="mt-4 rounded-xl border border-line px-4 py-3 text-sm text-ink" aria-live="polite">
            {silentPrincipal === 0n ? (
              t.allLive
            ) : (
              <>
                {t.worst[0]}<strong>{formatUsdc(silentPrincipal)} USDC</strong>{t.worst[1]}{" "}
                {t.juniorHolds(formatUsdc(snapshot.juniorValue))}{" "}
                <strong className={silentPrincipal <= snapshot.juniorValue ? "text-accent-ink" : "text-lv3"}>
                  {silentPrincipal <= snapshot.juniorValue ? t.losesNothing : t.takesPart}
                </strong>
                .
              </>
            )}
          </p>
        </div>
      </div>
    </Panel>
  );
}

const silentCurrent = (m: { freshRatio: number | null; darkRatio: number | null }) =>
  m.freshRatio === null || m.darkRatio === null ? null : Math.max(0, 1 - m.freshRatio - m.darkRatio);

function Compare({ label, live, sim, worseWhenLower }: { label: string; live: number | null; sim: number | null; worseWhenLower?: boolean }) {
  const changed = live !== sim;
  const t = useCopy(COPY);
  const worse = changed && live !== null && sim !== null && (worseWhenLower ? sim < live : sim > live);
  return (
    <div className="rounded-xl bg-sunken px-4 py-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`mt-1 font-serif text-2xl transition-colors ${worse ? "text-lv3" : "text-ink"}`}>{formatPct(sim, 0)}</dd>
      <dd className="text-xs text-muted">{changed ? t.live(formatPct(live, 0)) : t.same}</dd>
    </div>
  );
}
