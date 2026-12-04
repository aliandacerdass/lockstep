"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Copy } from "@/i18n/lang";
import { useCopy } from "@/i18n/LangProvider";
import { LangSwitch } from "./LangSwitch";
import { Logo } from "./Logo";
import { ConnectButton, NetworkBanner } from "./Wallet";

const HREFS = ["/", "/pool", "/invest", "/devices", "/borrower", "/how-it-works"] as const;

const COPY: Copy<{ tabs: string[]; home: string; nav: string; network: string }> = {
  en: { tabs: ["Story", "Pool", "Invest", "Devices", "Borrower", "How it works"], home: "LOCKSTEP home", nav: "Sections", network: "Fuji testnet" },
  tr: { tabs: ["Hikâye", "Havuz", "Yatırım", "Cihazlar", "Borçlu", "Nasıl çalışır"], home: "LOCKSTEP ana sayfa", nav: "Bölümler", network: "Fuji test ağı" },
};

export function Header() {
  const pathname = usePathname();
  const t = useCopy(COPY);
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 md:h-16 md:flex-nowrap md:py-0">
        <Link href="/" className="shrink-0" aria-label={t.home}>
          <Logo />
        </Link>
        <nav aria-label={t.nav} className="nav-fade order-last -mx-1 w-full min-w-0 overflow-x-auto md:order-none md:mx-0 md:w-auto md:flex-1">
          <ul className="flex min-w-max gap-1 pr-6">
            {HREFS.map((href, i) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`block rounded-full px-3 py-1.5 font-mono text-[11.5px] uppercase tracking-[0.06em] transition-colors ${
                      active ? "bg-ink font-semibold text-paper" : "text-muted hover:bg-sunken hover:text-ink"
                    }`}
                  >
                    {t.tabs[i]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <span className="hidden shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-muted xl:inline">{t.network}</span>
        <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
          <LangSwitch />
          <ConnectButton />
        </div>
      </div>
      <NetworkBanner />
    </header>
  );
}
