"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";
import { ConnectButton, NetworkBanner } from "./Wallet";

const TABS = [
  { href: "/", label: "Story" },
  { href: "/pool", label: "Pool" },
  { href: "/invest", label: "Invest" },
  { href: "/devices", label: "Devices" },
  { href: "/borrower", label: "Borrower" },
  { href: "/how-it-works", label: "How it works" },
] as const;

export function Header() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 md:h-16 md:flex-nowrap md:py-0">
        <Link href="/" className="shrink-0" aria-label="LOCKSTEP home">
          <Logo />
        </Link>
        <nav aria-label="Sections" className="nav-fade order-last -mx-1 w-full min-w-0 overflow-x-auto md:order-none md:mx-0 md:w-auto md:flex-1">
          <ul className="flex min-w-max gap-1 pr-6">
            {TABS.map((t) => {
              const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
              return (
                <li key={t.href}>
                  <Link
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    className={`block rounded-full px-3 py-1.5 font-mono text-[11.5px] uppercase tracking-[0.06em] transition-colors ${
                      active ? "bg-ink font-semibold text-paper" : "text-muted hover:bg-sunken hover:text-ink"
                    }`}
                  >
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <span className="hidden shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-muted lg:inline">Fuji testnet</span>
        <div className="ml-auto shrink-0 md:ml-0">
          <ConnectButton />
        </div>
      </div>
      <NetworkBanner />
    </header>
  );
}
