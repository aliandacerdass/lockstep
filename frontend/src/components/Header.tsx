"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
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
    <svg viewBox="0 0 24 24" className="size-6 text-ink" aria-hidden>
      <rect x="2" y="15" width="4" height="6" rx="1" fill="var(--color-accent)" />
      <rect x="7.3" y="11" width="4" height="10" rx="1" fill="currentColor" />
      <rect x="12.6" y="7" width="4" height="14" rx="1" fill="currentColor" />
      <rect x="18" y="3" width="4" height="18" rx="1" fill="currentColor" />
    </svg>
  );
}

/** True while the dark story band (#story) sits under the header. */
function useOverNight(pathname: string) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (pathname !== "/") return;
    let frame = requestAnimationFrame(check);
    function check() {
      frame = 0;
      const el = document.getElementById("story");
      const r = el?.getBoundingClientRect();
      setOver(!!r && r.top <= 64 && r.bottom >= 64);
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
      setOver(false);
    };
  }, [pathname]);
  return over;
}

export function Header() {
  const pathname = usePathname();
  const night = useOverNight(pathname);
  return (
    <header
      data-night={night || undefined}
      className={`sticky top-0 z-20 border-b backdrop-blur transition-colors duration-300 ${
        night ? "night-header border-white/10 bg-[#0f1d19]/85" : "border-line bg-paper/90"
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 md:h-16 md:flex-nowrap md:py-0">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <Mark />
          <span className="text-[15px] font-bold tracking-[0.08em] text-ink">LOCKSTEP</span>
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
                    className={`block rounded-full px-3 py-1.5 text-sm transition-colors ${
                      active ? "bg-ink font-semibold text-white" : "text-muted hover:bg-sunken hover:text-ink"
                    }`}
                  >
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <span className="hidden shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[11px] text-muted lg:inline">Avalanche Fuji testnet</span>
        <div className="ml-auto shrink-0 md:ml-0">
          <ConnectButton />
        </div>
      </div>
      <NetworkBanner />
    </header>
  );
}
