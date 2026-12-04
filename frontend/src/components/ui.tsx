"use client";

import { useState, type ReactNode } from "react";
import { chains, type ChainKey } from "@/config/chain";
import { explorerFor } from "@/config/contracts";
import type { TxState } from "@/hooks/useTx";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { formatInt, shortHex } from "@/lib/format";

const COPY: Copy<{
  mockTitle: string;
  mock: string;
  copy: string;
  copied: string;
  loading: string;
  computedAt: string;
  from: string;
  tryAgain: string;
  unknown: string;
  signing: (label: string) => string;
  pending: string;
  confirmed: string;
  failed: string;
}> = {
  en: {
    mockTitle: "Mocked in the demo. See How it works → Mocks.",
    mock: "MOCK",
    copy: "Copy",
    copied: "Copied",
    loading: "loading",
    computedAt: "Computed at block",
    from: "from",
    tryAgain: "Try again",
    unknown: "Unknown",
    signing: (label) => `Confirm “${label}” in your wallet…`,
    pending: "waiting for Fuji confirmation.",
    confirmed: "confirmed.",
    failed: "failed:",
  },
  tr: {
    mockTitle: "Demoda simüle ediliyor. Bkz. Nasıl çalışır → Simülasyonlar.",
    mock: "SİMÜLE",
    copy: "Kopyala",
    copied: "Kopyalandı",
    loading: "yükleniyor",
    computedAt: "Hesaplandığı blok:",
    from: "kaynak:",
    tryAgain: "Tekrar dene",
    unknown: "Bilinmiyor",
    signing: (label) => `“${label}” işlemini cüzdanınızda onaylayın…`,
    pending: "Fuji onayı bekleniyor.",
    confirmed: "onaylandı.",
    failed: "başarısız:",
  },
};

export const LEVEL_NAMES = ["Open", "Notice", "Partial restriction", "Full restriction"] as const;
const LEVEL_NAMES_COPY: Copy<readonly string[]> = {
  en: LEVEL_NAMES,
  tr: ["Açık", "Uyarı", "Kısmi kısıtlama", "Tam kısıtlama"],
};

/** Lock level names (0–3) in the current language. `LEVEL_NAMES` stays the English list. */
export function useLevelNames(): readonly string[] {
  return useCopy(LEVEL_NAMES_COPY);
}

/** Marks a mocked part of the demo. Every mock in the UI uses this badge. */
export function MockBadge({ title }: { title?: string }) {
  const t = useCopy(COPY);
  return (
    <span
      title={title ?? t.mockTitle}
      className="inline-flex items-center rounded-sm border border-white/25 bg-white/[0.06] px-1.5 py-px align-middle text-[11px] font-semibold tracking-wide text-white/80"
    >
      {t.mock}
    </span>
  );
}

export function ExtLink({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`underline decoration-line-strong underline-offset-[3px] transition-colors hover:text-accent hover:decoration-accent ${className}`}
    >
      {children}
    </a>
  );
}

export function CopyButton({ value, label: labelProp }: { value: string; label?: string }) {
  const t = useCopy(COPY);
  const [copied, setCopied] = useState(false);
  const label = labelProp ?? t.copy;
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        } catch {
          // Clipboard blocked; the full value is still in the tooltip.
        }
      }}
      title={copied ? t.copied : `${label} ${value}`}
      aria-label={`${label} ${value}`}
      className="inline-grid size-6 place-items-center rounded text-muted transition-colors hover:bg-sunken hover:text-ink"
    >
      {copied ? (
        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
          <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
          <rect x="5" y="5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M3 10.5V4a1 1 0 011-1h6.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )}
    </button>
  );
}

/** Shortened address or id with a copy button and an optional explorer link. */
export function Hex({ value, href, head = 6, tail = 4 }: { value: string; href?: string; head?: number; tail?: number }) {
  const text = shortHex(value, head, tail);
  return (
    <span className="inline-flex items-center gap-0.5 font-mono text-[13px]">
      {href ? (
        <ExtLink href={href}>
          <span title={value}>{text}</span>
        </ExtLink>
      ) : (
        <span title={value}>{text}</span>
      )}
      <CopyButton value={value} />
    </span>
  );
}

/** Links to the explorer of the chain the address lives on (device contracts may be on the L1). */
export const AddressLink = ({ address }: { address: string }) => <Hex value={address} href={explorerFor(address).address(address)} />;
export const TxLink = ({ hash, chain = "money" }: { hash: string; chain?: ChainKey }) => <Hex value={hash} href={chains[chain].explorer.tx(hash)} />;

/** Provenance line: which block a number was computed at, and which contract it came from. */
/** `block` is a block of the chain `contract` lives on. */
export function BlockStamp({ block, contract, contractLabel }: { block?: bigint; contract?: string; contractLabel?: string }) {
  const t = useCopy(COPY);
  const explorer = contract ? explorerFor(contract) : chains.money.explorer;
  return (
    <p className="text-xs text-muted">
      {block === undefined ? (
        <span className="skeleton inline-block w-40">{t.loading}</span>
      ) : (
        <>
          {t.computedAt} <ExtLink href={explorer.block(block)}>{formatInt(block)}</ExtLink>
        </>
      )}
      {contract && (
        <>
          {" "}
          {t.from} <ExtLink href={explorer.address(contract)}>{contractLabel ?? shortHex(contract)}</ExtLink>
        </>
      )}
    </p>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <span className={`skeleton inline-block ${className}`}>&nbsp;</span>;
}

export function ErrorState({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  const t = useCopy(COPY);
  return (
    <div role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm">
      <p className="font-semibold text-danger">{title}</p>
      {detail && <p className="mt-1 break-words text-ink-2">{detail}</p>}
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 font-semibold text-ink underline underline-offset-2">
          {t.tryAgain}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-line-strong px-4 py-6 text-sm">
      <p className="font-semibold text-ink">{title}</p>
      {children && <div className="mt-1 text-muted">{children}</div>}
    </div>
  );
}

export function Panel({ title, aside, children, className = "" }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-surface ${className}`}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line px-5 py-3.5">
        <h2 className="text-[15px] font-bold tracking-[-0.01em] text-ink">{title}</h2>
        {aside}
      </header>
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

/** Label/value row used in ledgers. */
export function Row({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/70 py-2 last:border-b-0">
      <dt className="text-sm text-muted">
        {label}
        {hint && <span className="block text-xs text-muted/80">{hint}</span>}
      </dt>
      <dd className="text-right text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

const LEVEL_STYLE = [
  "bg-accent-soft text-accent-ink",
  "bg-warn-soft text-lv1",
  "bg-[rgb(255_138_122/0.14)] text-lv2",
  "bg-danger-soft text-danger",
] as const;

export function LevelPill({ level }: { level: number }) {
  const t = useCopy(COPY);
  const names = useLevelNames();
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL_STYLE[level] ?? LEVEL_STYLE[0]}`}>
      <span className="font-mono">{level}</span>
      {names[level] ?? t.unknown}
    </span>
  );
}

export function Button({
  children,
  onClick,
  disabled,
  variant = "primary",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary";
  type?: "button" | "submit";
}) {
  const base = "inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-[background-color,transform] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100";
  const style =
    variant === "primary"
      ? "bg-brand text-white hover:bg-brand-ink"
      : "border border-line-strong bg-surface text-ink hover:bg-sunken";
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={`${base} ${style}`}>
      {children}
    </button>
  );
}

/** Inline status of the last wallet transaction. */
export function TxStatus({ state }: { state: TxState }) {
  const t = useCopy(COPY);
  if (state.status === "idle") return null;
  const tone =
    state.status === "error" ? "text-danger" : state.status === "success" ? "text-accent-ink" : "text-ink-2";
  return (
    <p className={`mt-2 text-sm ${tone}`} aria-live="polite">
      {state.status === "signing" && <>{t.signing(state.label)}</>}
      {state.status === "pending" && (
        <>
          {state.label}: {t.pending} <TxLink hash={state.hash} />
        </>
      )}
      {state.status === "success" && (
        <>
          {state.label}: {t.confirmed} <TxLink hash={state.hash} />
        </>
      )}
      {state.status === "error" && (
        <>
          {state.label} {t.failed} {state.message} {state.hash && <TxLink hash={state.hash} />}
        </>
      )}
    </p>
  );
}
