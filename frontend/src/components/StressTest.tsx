"use client";

import { useId, useState } from "react";
import { formatPct, formatUsdcNumber } from "@/lib/format";
import { SUBORDINATION_FLOOR, stressTest } from "@/lib/metrics";
import { MockBadge } from "./ui";

const OUTSTANDING_AT_DEFAULT = 0.5;

/**
 * Brief §6 stress test, computed live from the current pool:
 * loss = pool × default × 50% outstanding at default × (1 − recovery). Junior absorbs first.
 */
export function StressTest({ poolValue, juniorValue }: { poolValue: number; juniorValue: number }) {
  const [defaultPct, setDefaultPct] = useState(40);
  const [recoveryPct, setRecoveryPct] = useState(30);
  const ids = { d: useId(), r: useId() };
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
              Default rate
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
              Recovery from device resale <MockBadge title="Assumption: repossessed-phone resale value. Production: refurbished-phone marketplace data." />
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
          Loss = pool value × default rate × {OUTSTANDING_AT_DEFAULT * 100}% principal outstanding at default × (1 − recovery).{" "}
          {r.seniorBreakeven !== null && r.seniorBreakeven > 1 ? (
            <>With today&apos;s pool the senior tranche is untouched <strong className="text-ink">at any default rate</strong>.</>
          ) : (
            <>
              With today&apos;s pool the senior tranche is untouched until defaults reach{" "}
              <strong className="text-ink">{formatPct(r.seniorBreakeven)}</strong>.
            </>
          )}
        </p>
      </div>

      <div className="space-y-5">
        <TrancheBar
          name="Junior (first loss)"
          value={juniorValue}
          loss={r.juniorLoss}
          lossPct={r.juniorLossPct}
          color="var(--color-junior)"
        />
        <TrancheBar name="Senior" value={senior} loss={r.seniorLoss} lossPct={r.seniorLossPct} color="var(--color-senior)" />
        <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 text-sm">
          <div>
            <dt className="text-muted">Pool loss</dt>
            <dd className="mt-0.5 text-lg font-semibold">{formatUsdcNumber(r.loss)} USDC</dd>
          </div>
          <div>
            <dt className="text-muted">Senior outcome</dt>
            <dd className={`mt-0.5 text-lg font-semibold ${seniorHit ? "text-danger" : "text-accent-ink"}`}>
              {seniorHit ? `−${formatPct(r.seniorLossPct, 2)}` : "No loss"}
            </dd>
          </div>
        </dl>
        <p className="text-xs text-muted">
          Contract rule: new senior deposits and junior withdrawals stop while junior is below {SUBORDINATION_FLOOR * 100}% of pool value.
        </p>
      </div>
    </div>
  );
}

function TrancheBar({ name, value, loss, lossPct, color }: { name: string; value: number; loss: number; lossPct: number; color: string }) {
  const kept = Math.max(0, 1 - lossPct);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="font-medium text-ink">{name}</span>
        <span className="text-muted">
          {formatUsdcNumber(value - loss)} of {formatUsdcNumber(value)} USDC
          {loss > 0 && <span className="ml-2 font-semibold text-danger">−{formatPct(lossPct)}</span>}
        </span>
      </div>
      <div className="relative h-7 overflow-hidden rounded bg-danger-soft" role="img" aria-label={`${name}: ${formatPct(lossPct)} lost`}>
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
