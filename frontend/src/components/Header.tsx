"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectButton, NetworkBanner } from "./Wallet";

const TABS = [
  { href: "/", label: "Story" },
  { href: "/pool", label: "Pool" },
  { href: "/invest", label: "Invest" },
  { href: "/devices", label: "Devices" },
  { href: "/borrower", label: "Borrower" },
  { href: "/how-it-works", label: "How it works" },
] as const;

/** The mark is the lock ladder: open, notice, partial, full. */
function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <rect x="2" y="15" width="4" height="6" rx="1" fill="var(--color-accent)" />
      <rect x="7.3" y="11" width="4" height="10" rx="1" fill="var(--color-ink)" />
      <rect x="12.6" y="7" width="4" height="14" rx="1" fill="var(--color-ink)" />
      <rect x="18" y="3" width="4" height="18" rx="1" fill="var(--color-ink)" />
    </svg>
  );
}

export function Header() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pt-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Mark />
          <span className="text-[15px] font-bold tracking-[0.08em] text-ink">LOCKSTEP</span>
          <span className="hidden rounded-sm border border-line-strong px-1.5 py-px text-[11px] text-muted sm:inline">Avalanche Fuji testnet</span>
        </Link>
        <ConnectButton />
      </div>
      <nav aria-label="Sections" className="mx-auto max-w-6xl overflow-x-auto px-4 sm:px-6">
        <ul className="flex min-w-max gap-5 pt-2">
          {TABS.map((t) => {
            const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={active ? "page" : undefined}
                  className={`block border-b-2 pb-2.5 pt-1 text-sm transition-colors ${
                    active ? "border-accent font-semibold text-ink" : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <NetworkBanner />
    </header>
  );
}
