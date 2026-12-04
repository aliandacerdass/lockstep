"use client";

import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { hexToString } from "viem";
import { lockRegistryAbi } from "@/abi/LockRegistry";
import { Phone } from "@/components/PhoneFrame";
import { PhoneSimulator } from "@/components/PhoneSimulator";
import { RiseHeading } from "@/components/Reveal";
import { TypeOn } from "@/components/TypeOn";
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

const LEVEL_COLORS = ["var(--color-lv0)", "var(--color-lv1)", "var(--color-lv2)", "var(--color-lv3)"];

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

  const glow = ["47 194 117", "195 191 71", "240 136 60", "227 16 15"][level];
  const color = LEVEL_COLORS[level];
  const pct = (n: number) => `${Math.min(100, (n / max) * 100)}%`;

  return (
    <section className="relative overflow-hidden py-24 lg:py-32">
      <div aria-hidden className="absolute inset-0 transition-[background] duration-700" style={{ background: `radial-gradient(40rem 32rem at 78% 50%, rgb(${glow} / 0.16), transparent 70%)` }} />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div>
          <RiseHeading className="max-w-[18ch] font-serif text-[40px] leading-[1.02] text-ink sm:text-[56px] lg:text-[64px]" text="Try the rules yourself" />
          <TypeOn
            className="mt-5 max-w-[54ch] text-[19px] leading-relaxed text-ink-2"
            text="These lock profiles are read live from LockRegistry. A loan gets one at signing and keeps it for life. Drag to make the payment later and watch the phone."
          />

          <div className="mt-10 rounded-3xl border border-white/10 bg-[#121212]/80 p-6 backdrop-blur sm:p-8">
            <div role="radiogroup" aria-label="Lock profile" className="inline-flex rounded-full border border-white/10 bg-black/40 p-1">
              {profiles.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={x.id === p?.id}
                  onClick={() => setPid(x.id)}
                  className={`rounded-full px-4 py-2 font-mono text-[12px] uppercase tracking-[0.06em] transition-colors ${
                    x.id === p?.id ? "bg-white text-black" : "text-white/60 hover:text-white"
                  }`}
                >
                  {x.name}
                </button>
              ))}
              {q.isLoading && <span className="skeleton inline-block h-8 w-56 rounded-full" />}
            </div>
            {p && <p className="mt-3 text-[14px] text-muted">{DESCRIPTIONS[p.name] ?? "Custom profile"}</p>}

            <div className="mt-8 flex items-end justify-between gap-6">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-white/50">Payment late by</p>
                <p className="mt-1 text-[44px] font-black leading-none tracking-[-0.04em] text-ink tabular-nums">{late === 0 ? "On time" : formatDuration(late)}</p>
              </div>
              <div className="text-right">
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-white/50">Lock level</p>
                <p className="mt-1 text-[44px] font-black leading-none tracking-[-0.04em] transition-colors duration-300" style={{ color }}>{level}</p>
              </div>
            </div>

            <label htmlFor={`${ids}-late`} className="sr-only">Payment late by</label>
            <div className="relative mt-6 h-10">
              {p && (
                <div aria-hidden className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-white/10">
                  <span className="absolute inset-y-0 left-0" style={{ width: pct(p.partialAfter), background: "linear-gradient(90deg, var(--color-lv0), var(--color-lv1))" }} />
                  <span className="absolute inset-y-0" style={{ left: pct(p.partialAfter), width: `calc(${pct(p.fullAfter)} - ${pct(p.partialAfter)})`, background: "var(--color-lv2)" }} />
                  <span className="absolute inset-y-0 right-0" style={{ left: pct(p.fullAfter), background: "var(--color-lv3)" }} />
                  <span className="absolute inset-y-0 right-0 bg-black/55" style={{ left: `${frac * 100}%` }} />
                </div>
              )}
              <input id={`${ids}-late`} type="range" min={0} max={1} step={0.005} value={frac} onChange={(e) => setFrac(Number(e.target.value))} className="lock-range absolute inset-0 w-full" />
            </div>
            {p && (
              <div className="relative mt-1 h-5 font-mono text-[11px] text-white/45" aria-hidden>
                <span className="absolute left-0">0</span>
                <span className="absolute -translate-x-1/2" style={{ left: pct(p.partialAfter) }}>apps · {formatDuration(p.partialAfter)}</span>
                <span className="absolute -translate-x-1/2" style={{ left: pct(p.fullAfter) }}>phone · {formatDuration(p.fullAfter)}</span>
              </div>
            )}

            <label className="mt-8 flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/30 px-4 py-3">
              <span className="text-[15px] font-semibold text-ink">Borrower opened a dispute</span>
              <span className="relative inline-flex">
                <input type="checkbox" checked={disputed} onChange={(e) => setDisputed(e.target.checked)} className="peer sr-only" />
                <span className="h-7 w-12 rounded-full bg-white/15 transition-colors peer-checked:bg-accent" />
                <span className="absolute left-1 top-1 size-5 rounded-full bg-white transition-transform peer-checked:translate-x-5" />
              </span>
            </label>

            <p className="mt-5 flex items-start gap-3 text-[16px] font-semibold text-ink" aria-live="polite">
              <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: color }} />
              {LEVEL_TEXT[level]}
            </p>
          </div>
        </div>
        <div className="mx-auto origin-top scale-[0.9] sm:scale-100">
          <Phone>
            <PhoneSimulator bare level={level} now={1796380800 + late} amountDue={10_050035n} nextStepIn={null} />
          </Phone>
        </div>
      </div>
    </section>
  );
}
