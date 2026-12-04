"use client";

import { useState } from "react";
import { MockBadge, Panel } from "@/components/ui";
import { formatPct, formatUsdc } from "@/lib/format";
import { collateralMetrics, isInNav, shortDevice, type LastHeartbeat } from "@/lib/metrics";
import type { PoolSnapshot } from "@/lib/snapshot";

/**
 * "What if this phone stopped checking in?" Silences chosen devices in the browser and recomputes
 * fresh collateral and dark receivables with the same functions the live panel uses.
 */
export function GoDark({ snapshot, beats }: { snapshot: PoolSnapshot; beats: Map<string, LastHeartbeat> }) {
  const [dark, setDark] = useState<Set<string>>(new Set());
  const loans = snapshot.loans.filter(isInNav);
  const live = collateralMetrics(snapshot, beats);
  const simulated = new Map([...beats].filter(([id]) => !dark.has(id)));
  const sim = collateralMetrics(snapshot, simulated);

  const toggle = (id: string) =>
    setDark((d) => {
      const n = new Set(d);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Panel title="What if a phone goes dark?" aside={<MockBadge title="Simulation in your browser: nothing is sent to the chain." />}>
      <p className="max-w-[64ch] text-sm leading-relaxed text-ink-2">
        A phone that is switched off, wiped or smuggled away stops signing heartbeats. Silence a device below to see what an investor
        would see the next day. This runs in your browser with the same formulas as the live panel; nothing is sent on chain.
      </p>
      <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ul className="divide-y divide-line rounded-xl border border-line">
          {loans.map((l) => {
            const id = l.deviceId.toLowerCase();
            const off = dark.has(id);
            return (
              <li key={l.id.toString()} className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-sm">
                  <span className="font-medium text-ink">Loan #{l.id.toString()}</span>
                  <span className="ml-2 font-mono text-xs text-muted">{shortDevice(l.deviceId)}</span>
                  <span className="block text-xs text-muted">{formatUsdc(l.principal)} USDC principal</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={off}
                  aria-label={`Simulate loan ${l.id} phone going dark`}
                  onClick={() => toggle(id)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${off ? "bg-lv3" : "bg-accent"}`}
                >
                  <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-[left] duration-300 ${off ? "left-6" : "left-1"}`} />
                </button>
              </li>
            );
          })}
        </ul>
        <dl className="grid grid-cols-2 gap-4">
          <Compare label="Fresh collateral" live={live.freshRatio} sim={sim.freshRatio} worseWhenLower />
          <Compare label="Dark receivables" live={live.darkRatio} sim={sim.darkRatio} />
          <p className="col-span-2 text-xs leading-relaxed text-muted">
            Dark receivables only count loans that are both silent for 24 hours and past their paid-until date, so a silent phone on a
            current loan lowers fresh collateral first.
          </p>
        </dl>
      </div>
    </Panel>
  );
}

function Compare({ label, live, sim, worseWhenLower }: { label: string; live: number | null; sim: number | null; worseWhenLower?: boolean }) {
  const changed = live !== sim;
  const worse = changed && live !== null && sim !== null && (worseWhenLower ? sim < live : sim > live);
  return (
    <div className="rounded-xl bg-sunken px-4 py-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`mt-1 font-serif text-3xl transition-colors ${worse ? "text-lv3" : "text-ink"}`}>{formatPct(sim, 0)}</dd>
      <dd className="text-xs text-muted">{changed ? `live: ${formatPct(live, 0)}` : "same as live"}</dd>
    </div>
  );
}
