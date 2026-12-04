"use client";

import { useState } from "react";
import type { Copy } from "@/i18n/lang";
import { useCopy, useLang } from "@/i18n/LangProvider";
import { formatDuration, formatUsdc } from "@/lib/format";

interface Props {
  level: number;
  /** Chain time (unix seconds) shown on the clock, in UTC. */
  now: number;
  amountDue: bigint;
  /** Seconds until the next restriction step, if one is scheduled. */
  nextStepIn: number | null;
  /** Render only the screen (no frame), to fill another phone frame. */
  bare?: boolean;
  /** Replaces the clock in the status bar (the story uses it to show how late the payment is). */
  caption?: string;
  onPay?: () => void;
  payDisabled?: boolean;
}

const APPS = [
  { name: "Phone", essential: true },
  { name: "Messages", essential: true },
  { name: "M-Pesa", essential: true },
  { name: "Camera", essential: false },
  { name: "Browser", essential: false },
  { name: "Chat", essential: false },
  { name: "Maps", essential: false },
  { name: "Music", essential: false },
  { name: "Settings", essential: false },
] as const;

type AppName = (typeof APPS)[number]["name"];

const COPY: Copy<{
  locale: string;
  apps: Record<AppName, string>;
  restricted: string;
  dueTitle: string;
  dueBody: (due: string) => string;
  appsIn: (t: string) => string;
  appsTitle: string;
  appsBody: (due: string) => string;
  fullIn: (t: string) => string;
  payNow: string;
  emergency: string;
  dialerNote: string;
  closeDialer: string;
  kioskTitle: string;
  amountDue: string;
  kioskNote: string;
}> = {
  en: {
    locale: "en-GB",
    apps: { Phone: "Phone", Messages: "Messages", "M-Pesa": "M-Pesa", Camera: "Camera", Browser: "Browser", Chat: "Chat", Maps: "Maps", Music: "Music", Settings: "Settings" },
    restricted: "restricted",
    dueTitle: "Payment due",
    dueBody: (due) => `Pay ${due} to keep full access.`,
    appsIn: (t) => ` Apps are restricted in ${t}.`,
    appsTitle: "Apps restricted",
    appsBody: (due) => `Calls, SMS and M-Pesa still work. Pay ${due} to restore all apps.`,
    fullIn: (t) => ` Full restriction in ${t}.`,
    payNow: "Pay now",
    emergency: "Emergency call",
    dialerNote: "The emergency dialer opens at every lock level. The simulator does not place calls.",
    closeDialer: "Close dialer",
    kioskTitle: "This phone is restricted until the next payment",
    amountDue: "Amount due",
    kioskNote: "Incoming calls, SMS and government alerts still work. Your data is untouched; the phone unlocks within seconds of payment.",
  },
  tr: {
    locale: "tr-TR",
    apps: { Phone: "Telefon", Messages: "Mesajlar", "M-Pesa": "M-Pesa", Camera: "Kamera", Browser: "Tarayıcı", Chat: "Sohbet", Maps: "Haritalar", Music: "Müzik", Settings: "Ayarlar" },
    restricted: "kısıtlı",
    dueTitle: "Ödeme günü geldi",
    dueBody: (due) => `Tam erişim için ${due} ödeyin.`,
    appsIn: (t) => ` Uygulamalar ${t} sonra kısıtlanır.`,
    appsTitle: "Uygulamalar kısıtlı",
    appsBody: (due) => `Arama, SMS ve M-Pesa çalışıyor. Tüm uygulamalar için ${due} ödeyin.`,
    fullIn: (t) => ` Tam kısıtlamaya ${t} kaldı.`,
    payNow: "Şimdi öde",
    emergency: "Acil arama",
    dialerNote: "Acil arama her kilit seviyesinde açılır. Simülatör gerçek arama yapmaz.",
    closeDialer: "Kapat",
    kioskTitle: "Bu telefon bir sonraki ödemeye kadar kısıtlı",
    amountDue: "Ödenecek tutar",
    kioskNote: "Gelen arama, SMS ve resmi uyarılar çalışır. Verilerinize dokunulmaz; ödemeden saniyeler sonra kilit açılır.",
  },
};

/**
 * Simulator of the LOCKSTEP Android app (Device Owner kiosk). It renders what the real app shows at
 * each lock level; it is not the phone. Emergency calls, incoming calls/SMS and the payment app are
 * available at every level (consumer rule 3).
 */
export function PhoneSimulator({ level, now, amountDue, nextStepIn, onPay, payDisabled, caption, bare = false }: Props) {
  const [dialer, setDialer] = useState(false);
  const t = useCopy(COPY);
  const { lang } = useLang();
  const due = `${formatUsdc(amountDue)} USDC`;
  const d = new Date(now * 1000);
  const clock = d.toISOString().slice(11, 16);
  const date = d.toLocaleDateString(t.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <div className={bare ? "h-full select-none" : "mx-auto w-[272px] select-none"}>
      <div className={bare ? "h-full" : "rounded-[38px] border border-[#2f2a1f] bg-[#1d1a14] p-2.5 shadow-[0_1px_0_#4e4636_inset,0_18px_40px_-18px_rgba(19,32,28,.45)]"}>
        <div className={`relative overflow-hidden bg-[#101010] ${bare ? "h-full pt-3" : "h-[520px] rounded-[30px]"}`}>
          {/* status bar */}
          <div className={`flex items-center justify-between px-6 pb-1 pt-3 text-[11px] font-semibold ${level === 3 ? "text-white/80" : "text-ink"}`}>
            <span className={caption ? "rounded-full bg-black/10 px-2 py-0.5" : undefined}>{caption ?? clock}</span>
            <span className="h-4 w-16 rounded-full bg-[#1d1a14]" aria-hidden />
            <span>Safaricom</span>
          </div>

          {level === 3 ? (
            <Kiosk due={due} onPay={onPay} payDisabled={payDisabled} onEmergency={() => setDialer(true)} />
          ) : (
            <div key={level} className="screen-in px-4">
              {level === 1 && (
                <Banner tone="notice" title={t.dueTitle}>
                  {t.dueBody(due)}{nextStepIn !== null && t.appsIn(formatDuration(nextStepIn, lang))}
                </Banner>
              )}
              {level === 2 && (
                <Banner tone="partial" title={t.appsTitle}>
                  {t.appsBody(due)}
                  {nextStepIn !== null && t.fullIn(formatDuration(nextStepIn, lang))}
                </Banner>
              )}
              {level === 0 && (
                <div className="mt-6 text-center">
                  <p className="font-serif text-4xl text-ink">{clock}</p>
                  <p className="mt-1 text-xs text-muted">{`${date} (UTC)`}</p>
                </div>
              )}

              <ul className={`grid grid-cols-3 gap-x-3 gap-y-4 ${level === 0 ? "mt-10" : "mt-5"}`}>
                {APPS.map((a) => {
                  const blocked = level === 2 && !a.essential;
                  return (
                    <li key={a.name} className="flex flex-col items-center gap-1">
                      <span
                        className={`relative grid size-12 place-items-center rounded-2xl text-sm font-bold ${
                          blocked ? "bg-[#161616] text-[#4a4a4a]" : a.essential ? "bg-accent text-[#140f04]" : "bg-[#1f1f1f] text-ink-2"
                        }`}
                      >
                        <AppGlyph name={a.name} />
                        {blocked && (
                          <svg viewBox="0 0 16 16" className="absolute -bottom-1 -right-1 size-5 rounded-full bg-[#101010] p-0.5 text-lv2" aria-label={t.restricted}>
                            <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" fill="currentColor" />
                            <path d="M5.5 7V5.3a2.5 2.5 0 015 0V7" fill="none" stroke="currentColor" strokeWidth="1.5" />
                          </svg>
                        )}
                      </span>
                      <span className={`text-[10px] ${blocked ? "text-[#4a4a4a]" : "text-muted"}`}>{t.apps[a.name]}</span>
                    </li>
                  );
                })}
              </ul>

              {level > 0 && (
                <button
                  type="button"
                  onClick={onPay}
                  disabled={payDisabled}
                  className="mt-5 h-11 w-full rounded-xl bg-brand text-sm font-semibold text-white disabled:cursor-not-allowed"
                >
                  {t.payNow}
                </button>
              )}
            </div>
          )}

          {dialer && (
            <div className="absolute inset-0 z-10 flex flex-col bg-[#101010] px-5 pt-12">
              <p className="text-center text-xs font-semibold text-lv3">{t.emergency}</p>
              <p className="mt-3 text-center font-serif text-4xl text-ink">112</p>
              <p className="mt-3 text-center text-xs leading-relaxed text-muted">
                {t.dialerNote}
              </p>
              <div className="mt-auto pb-6">
                <button type="button" onClick={() => setDialer(false)} className="h-11 w-full rounded-xl border border-line-strong text-sm font-semibold text-ink">
                  {t.closeDialer}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Banner({ tone, title, children }: { tone: "notice" | "partial"; title: string; children: React.ReactNode }) {
  const cls = tone === "notice" ? "border-lv1/40 bg-warn-soft" : "border-lv2/40 bg-[rgb(240_136_60/0.14)]";
  return (
    <div className={`mt-3 rounded-xl border px-3 py-2.5 text-[11.5px] leading-snug text-ink-2 ${cls}`} role="status">
      <p className="font-semibold text-ink">{title}</p>
      <p className="mt-0.5">{children}</p>
    </div>
  );
}

function Kiosk({ due, onPay, payDisabled, onEmergency }: { due: string; onPay?: () => void; payDisabled?: boolean; onEmergency: () => void }) {
  const t = useCopy(COPY);
  return (
    <div className="kiosk-in absolute inset-0 flex flex-col bg-[#050505] px-5 pt-14 text-white">
      <svg viewBox="0 0 24 24" className="mx-auto size-9 text-white/90" aria-hidden>
        <rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 10.5V8a4 4 0 018 0v2.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      <p className="mt-4 text-center font-serif text-[22px] leading-tight">{t.kioskTitle}</p>
      <p className="mt-1.5 text-center text-[11px] italic text-white/60" lang="sw">Simu hii imezuiliwa hadi malipo yajayo</p>
      <p className="mt-3 text-center text-xs text-white/70">{t.amountDue}</p>
      <p className="text-center text-xl font-semibold">{due}</p>
      <p className="mt-4 text-center text-[11px] leading-relaxed text-white/60">
        {t.kioskNote}
      </p>
      <div className="mt-auto space-y-2.5 pb-6">
        <button type="button" onClick={onPay} disabled={payDisabled} className="h-11 w-full rounded-xl bg-brand text-sm font-semibold text-white disabled:cursor-not-allowed">
          {t.payNow}
        </button>
        <button type="button" onClick={onEmergency} className="h-11 w-full rounded-xl border border-white/40 text-sm font-semibold text-white">
          {t.emergency}
        </button>
      </div>
    </div>
  );
}

/** Generic line icons for the simulated home screen (not any app's real logo). */
function AppGlyph({ name }: { name: string }) {
  const p: Record<string, React.ReactNode> = {
    Phone: <path d="M8 4h2.5l1.2 3-1.6 1.2a8 8 0 0 0 4.7 4.7l1.2-1.6 3 1.2V15a2 2 0 0 1-2 2A12 12 0 0 1 6 6a2 2 0 0 1 2-2z" />,
    Messages: <path d="M5 6h14v9H10l-4 3v-3H5z" />,
    "M-Pesa": (
      <>
        <rect x="4" y="7" width="16" height="11" rx="2" />
        <path d="M4 10h16M15 14h2" />
      </>
    ),
    Camera: (
      <>
        <path d="M4 8h3l2-2h6l2 2h3v10H4z" />
        <circle cx="12" cy="13" r="3" />
      </>
    ),
    Browser: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M4 12h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16" />
      </>
    ),
    Chat: <path d="M6 17l1-3a6 6 0 1 1 2.5 2.4z" />,
    Maps: (
      <>
        <path d="M12 20s6-5.3 6-10a6 6 0 0 0-12 0c0 4.7 6 10 6 10z" />
        <circle cx="12" cy="10" r="2" />
      </>
    ),
    Music: (
      <>
        <path d="M9 17V6l10-2v11" />
        <circle cx="7" cy="17" r="2" />
        <circle cx="17" cy="15" r="2" />
      </>
    ),
    Settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {p[name]}
    </svg>
  );
}
