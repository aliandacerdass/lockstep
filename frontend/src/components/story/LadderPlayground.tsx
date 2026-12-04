"use client";

import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { hexToString } from "viem";
import { lockRegistryAbi } from "@/abi/LockRegistry";
import { PhoneSimulator } from "@/components/PhoneSimulator";
import { contracts } from "@/config/contracts";
import { deviceClient } from "@/lib/client";
import { formatDuration } from "@/lib/format";

interface Profile {
  id: number;
  name: string;
  noticeAfter: number;
  partialAfter: number;
  fullAfter: number;
}

const LEVEL_TEXT = [
  "Open: nothing is restricted.",
  "Notice: reminders only. The phone works normally.",
  "Apps restricted: calls, SMS and mobile money still work.",
  "Phone restricted: emergency calls, incoming calls, SMS and the payment app still work.",
];
const DESCRIPTIONS: Record<string, string> = {
  DEMO: "Demo time scale used in the live run",
  "KE-PAYGO": "Kenyan pay-as-you-go: daily payments",
  "IN-RBI": "Modelled on India's digital lending rules",
};

/** Reads the lock profiles from LockRegistry: they are immutable, so this is the real rule set. */
async function readProfiles(): Promise<Profile[]> {
  const count = Number(await deviceClient.readContract({ address: contracts.lockRegistry, abi: lockRegistryAbi, functionName: "profileCount" }));
  const raw = await Promise.all(
    Array.from({ length: count }, (_, id) => deviceClient.readContract({ address: contracts.lockRegistry, abi: lockRegistryAbi, functionName: "profile", args: [id] })),
  );
  return raw.map((p, id) => ({
    id,
    name: hexToString(p.name, { size: 32 }).replace(/\0+$/, ""),
    noticeAfter: p.noticeAfter,
    partialAfter: p.partialAfter,
    fullAfter: p.fullAfter,
  }));
}

/** Same rule as LockRegistry.lockLevelAt, for a chosen profile and lateness. */
function levelFor(p: Profile, late: number, disputed: boolean): number {
  if (disputed || late <= 0) return 0;
  if (late >= p.fullAfter) return 3;
  if (late >= p.partialAfter) return 2;
  if (late >= p.noticeAfter) return 1;
  return 0;
}

export function LadderPlayground() {
  const q = useQuery({ queryKey: ["lock-profiles"], queryFn: readProfiles, staleTime: Infinity });
  const profiles = q.data ?? [];
  const [pid, setPid] = useState(1);
  const [frac, setFrac] = useState(0.45);
  const [disputed, setDisputed] = useState(false);
  const ids = useId();
  const p = profiles.find((x) => x.id === pid) ?? profiles[0];
  const max = p ? Math.max(p.fullAfter * 1.25, 60) : 1;
  const late = Math.round(frac * max);
  const level = p ? levelFor(p, late, disputed) : 0;

  return (
    <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-28">
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <h2 className="max-w-[18ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]">Try the rules yourself</h2>
          <p className="mt-5 max-w-[56ch] text-[18px] leading-relaxed text-ink-2">
            These are the lock profiles stored in LockRegistry on chain. A loan gets one at signing and keeps it for life. Drag the slider to
            see what the phone does as a payment gets later.
          </p>

          <div role="radiogroup" aria-label="Lock profile" className="mt-8 flex flex-wrap gap-2">
            {profiles.map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={x.id === p?.id}
                onClick={() => setPid(x.id)}
                className={`rounded-full border px-4 py-2 text-sm transition-colors ${
                  x.id === p?.id ? "border-ink bg-ink text-paper" : "border-line-strong bg-surface text-ink hover:border-ink"
                }`}
              >
                {x.name}
              </button>
            ))}
            {q.isLoading && <span className="skeleton inline-block h-9 w-64" />}
          </div>
          {p && <p className="mt-2 text-sm text-muted">{DESCRIPTIONS[p.name] ?? "Custom profile"}: notice after {formatDuration(p.noticeAfter) || "0 s"}, apps restricted after {formatDuration(p.partialAfter)}, phone restricted after {formatDuration(p.fullAfter)}.</p>}

          <div className="mt-8">
            <label htmlFor={`${ids}-late`} className="flex items-baseline justify-between text-sm">
              <span className="text-muted">Payment late by</span>
              <span className="font-serif text-2xl text-ink">{late === 0 ? "on time" : formatDuration(late)}</span>
            </label>
            <input id={`${ids}-late`} type="range" min={0} max={1} step={0.005} value={frac} onChange={(e) => setFrac(Number(e.target.value))} className="mt-3 w-full" />
            {p && (
              <div className="mt-2" aria-hidden>
                <div className="flex h-1.5 overflow-hidden rounded-full">
                  {[
                    [0, Math.max(p.noticeAfter, 1), "var(--color-lv0)"],
                    [Math.max(p.noticeAfter, 1), p.partialAfter, "var(--color-lv1)"],
                    [p.partialAfter, p.fullAfter, "var(--color-lv2)"],
                    [p.fullAfter, max, "var(--color-lv3)"],
                  ].map(([a, b, c]) => (
                    <span key={String(c)} style={{ width: `${((Number(b) - Number(a)) / max) * 100}%`, background: String(c) }} />
                  ))}
                </div>
                <div className="relative mt-1.5 h-4 text-[11px] text-muted">
                  <span className="absolute left-0">on time</span>
                  <span className="absolute -translate-x-1/2" style={{ left: `${(p.partialAfter / max) * 100}%` }}>apps restricted</span>
                  <span className="absolute -translate-x-1/2" style={{ left: `${(p.fullAfter / max) * 100}%` }}>phone restricted</span>
                </div>
              </div>
            )}
          </div>

          <label className="mt-6 flex items-center gap-3 text-sm text-ink">
            <input type="checkbox" checked={disputed} onChange={(e) => setDisputed(e.target.checked)} className="size-4 accent-[var(--color-ink)]" />
            The borrower opened a dispute (freezes the lock at open)
          </label>

          <p className="mt-6 rounded-xl bg-sunken px-4 py-3 text-[15px] text-ink" aria-live="polite">
            <strong className="font-semibold">Level {level}.</strong> {LEVEL_TEXT[level]}
          </p>
        </div>
        <div className="mx-auto">
          <PhoneSimulator level={level} now={1796380800 + late} amountDue={10_050035n} nextStepIn={null} />
        </div>
      </div>
    </section>
  );
}
