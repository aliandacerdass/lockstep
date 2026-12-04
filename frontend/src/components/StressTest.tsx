"use client";

import { useId, useState } from "react";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { formatPct, formatUsdcNumber } from "@/lib/format";
import { SUBORDINATION_FLOOR, stressTest } from "@/lib/metrics";
import { MockBadge } from "./ui";

const OUTSTANDING_AT_DEFAULT = 0.5;

const COPY: Copy<{
  defaultRate: string;
  recovery: string;
  recoveryMock: string;
  formula: (outstandingPct: number) => string;
  untouched: string;
  anyRate: string;
  untilPrefix: string;
  junior: string;
  senior: string;
  poolLoss: string;
  seniorOutcome: string;
  noLoss: string;
  rule: (floorPct: number) => string;
  of: (left: string, total: string) => string;
  lost: (name: string, pct: string) => string;
}> = {
  en: {
    defaultRate: "Default rate",
    recovery: "Recovery from device resale",
    recoveryMock: "Assumption: repossessed-phone resale value. Production: refurbished-phone marketplace data.",
    formula: (o) => `Loss = pool value × default rate × ${o}% principal outstanding at default × (1 − recovery).`,
    untouched: "With today's pool the senior tranche is untouched ",
    anyRate: "at any default rate",
    untilPrefix: "With today's pool the senior tranche is untouched until defaults reach",
    junior: "Junior (first loss)",
    senior: "Senior",
    poolLoss: "Pool loss",
    seniorOutcome: "Senior outcome",
    noLoss: "No loss",
    rule: (f) => `Contract rule: new senior deposits and junior withdrawals stop while junior is below ${f}% of pool value.`,
    of: (left, total) => `${left} of ${total} USDC`,
    lost: (name, pct) => `${name}: ${pct} lost`,
  },
  tr: {
    defaultRate: "Temerrüt oranı",
    recovery: "Cihaz satışından geri kazanım",
    recoveryMock: "Varsayım: geri alınan telefonun satış değeri. Üretimde: yenilenmiş telefon pazarı verisi.",
    formula: (o) => `Zarar = havuz değeri × temerrüt oranı × temerrüt anında kalan %${o} anapara × (1 − geri kazanım).`,
    untouched: "Bugünkü havuzla kıdemli dilim ",
    anyRate: "hiçbir temerrüt oranında zarar görmez",
    untilPrefix: "Bugünkü havuzla kıdemli dilim, temerrütler şu orana ulaşana kadar zarar görmez:",
    junior: "Ast (ilk zarar)",
    senior: "Kıdemli",
    poolLoss: "Havuz zararı",
    seniorOutcome: "Kıdemli sonucu",
    noLoss: "Zarar yok",
    rule: (f) => `Sözleşme kuralı: ast dilim havuz değerinin %${f} seviyesinin altındayken yeni kıdemli yatırımlar ve ast çekimler durur.`,
    of: (left, total) => `${left} / ${total} USDC`,
    lost: (name, pct) => `${name}: ${pct} kayıp`,
  },
};

/**
 * Brief §6 stress test, computed live from the current pool:
 * loss = pool × default × 50% outstanding at default × (1 − recovery). Junior absorbs first.
 */
export function StressTest({ poolValue, juniorValue }: { poolValue: number; juniorValue: number }) {
  const [defaultPct, setDefaultPct] = useState(40);
  const [recoveryPct, setRecoveryPct] = useState(30);
  const ids = { d: useId(), r: useId() };
  const t = useCopy(COPY);
  const senior = Math.max(0, poolValue - juniorValue);
  const r = stressTest({
    poolValue,
    juniorValue,
    defaultRate: defaultPct / 100,
    outstandingAtDefault: OUTSTANDING_AT_DEFAULT,
    recovery: recoveryPct / 100,
  });
  const seniorHit = r.seniorLoss > 0;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-6">
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor={ids.d} className="text-sm font-medium text-ink">
              {t.defaultRate}
            </label>
            <span className="font-serif text-3xl text-ink">{defaultPct}%</span>
          </div>
          <input
            id={ids.d}
            type="range"
            min={0}
            max={80}
            step={1}
            value={defaultPct}
            onChange={(e) => setDefaultPct(Number(e.target.value))}
            className="mt-2 w-full"
          />
          <div className="flex justify-between text-xs text-muted">
            <span>0%</span>
            <span>80%</span>
          </div>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor={ids.r} className="flex items-center gap-2 text-sm font-medium text-ink">
              {t.recovery} <MockBadge title={t.recoveryMock} />
            </label>
            <span className="text-lg font-semibold text-ink">{recoveryPct}%</span>
          </div>
          <input
            id={ids.r}
            type="range"
            min={0}
            max={60}
            step={5}
            value={recoveryPct}
            onChange={(e) => setRecoveryPct(Number(e.target.value))}
            className="mt-2 w-full"
          />
        </div>
        <p className="text-sm leading-relaxed text-ink-2">
          {t.formula(OUTSTANDING_AT_DEFAULT * 100)}{" "}
          {r.seniorBreakeven !== null && r.seniorBreakeven > 1 ? (
            <>{t.untouched}<strong className="text-ink">{t.anyRate}</strong>.</>
          ) : (
            <>
              {t.untilPrefix}{" "}
              <strong className="text-ink">{formatPct(r.seniorBreakeven)}</strong>.
            </>
          )}
        </p>
      </div>

      <div className="space-y-5">
        <TrancheBar
          name={t.junior}
          value={juniorValue}
          loss={r.juniorLoss}
          lossPct={r.juniorLossPct}
          color="var(--color-junior)"
        />
        <TrancheBar name={t.senior} value={senior} loss={r.seniorLoss} lossPct={r.seniorLossPct} color="var(--color-senior)" />
        <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 text-sm">
          <div>
            <dt className="text-muted">{t.poolLoss}</dt>
            <dd className="mt-0.5 text-lg font-semibold">{formatUsdcNumber(r.loss)} USDC</dd>
          </div>
          <div>
            <dt className="text-muted">{t.seniorOutcome}</dt>
            <dd className={`mt-0.5 text-lg font-semibold ${seniorHit ? "text-danger" : "text-accent-ink"}`}>
              {seniorHit ? `−${formatPct(r.seniorLossPct, 2)}` : t.noLoss}
            </dd>
          </div>
        </dl>
        <p className="text-xs text-muted">
          {t.rule(SUBORDINATION_FLOOR * 100)}
        </p>
      </div>
    </div>
  );
}

function TrancheBar({ name, value, loss, lossPct, color }: { name: string; value: number; loss: number; lossPct: number; color: string }) {
  const kept = Math.max(0, 1 - lossPct);
  const t = useCopy(COPY);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="font-medium text-ink">{name}</span>
        <span className="text-muted">
          {t.of(formatUsdcNumber(value - loss), formatUsdcNumber(value))}
          {loss > 0 && <span className="ml-2 font-semibold text-danger">−{formatPct(lossPct)}</span>}
        </span>
      </div>
      <div className="relative h-7 overflow-hidden rounded bg-danger-soft" role="img" aria-label={t.lost(name, formatPct(lossPct))}>
        <div className="absolute inset-y-0 left-0 transition-[width] duration-150 ease-out" style={{ width: `${kept * 100}%`, background: color }} />
        {loss > 0 && (
          <div
            className="absolute inset-y-0 right-0 bg-[repeating-linear-gradient(135deg,transparent_0_5px,rgba(180,35,24,.18)_5px_10px)]"
            style={{ width: `${lossPct * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}
