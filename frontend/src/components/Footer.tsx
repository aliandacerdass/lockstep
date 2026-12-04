import Link from "next/link";
import { Logo } from "./Logo";
import { chains } from "@/config/chain";
import { contracts } from "@/config/contracts";
import type { Copy } from "@/i18n/lang";
import { getCopy } from "@/i18n/server";

const HREFS = ["/", "/pool", "/invest", "/devices", "/borrower", "/how-it-works"] as const;

const COPY: Copy<{ tabs: string[]; about: string; disclaimer: string; nav: string; pages: string; onChain: string }> = {
  en: {
    tabs: ["Story", "Pool", "Invest", "Devices", "Borrower", "How it works"],
    about: "Verifiable collateral for pay-as-you-go phone loans, on Avalanche. Built at the DeFi Hackathon by 4Vision × Team1 Türkiye.",
    disclaimer: "Testnet demo on Avalanche Fuji. Every number is read from the chain; nothing here is investment advice.",
    nav: "Footer",
    pages: "Pages",
    onChain: "On chain",
  },
  tr: {
    tabs: ["Hikâye", "Havuz", "Yatırım", "Cihazlar", "Borçlu", "Nasıl çalışır"],
    about: "Avalanche üzerinde, kullandıkça öde telefon kredileri için doğrulanabilir teminat. 4Vision × Team1 Türkiye DeFi Hackathon'ında geliştirildi.",
    disclaimer: "Avalanche Fuji üzerinde test ağı demosu. Tüm rakamlar zincirden okunur; buradaki hiçbir şey yatırım tavsiyesi değildir.",
    nav: "Alt bilgi",
    pages: "Sayfalar",
    onChain: "Zincirde",
  },
};

export async function Footer() {
  const t = await getCopy(COPY);
  const onChain = [
    ["LockstepPool", chains.money.explorer.address(contracts.pool)],
    ["LockRegistry", chains.device.explorer.address(contracts.lockRegistry)],
    ["HeartbeatHub", chains.device.explorer.address(contracts.heartbeatHub)],
  ] as const;
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-[minmax(0,1.4fr)_1fr_1fr] sm:px-6">
        <div>
          <Logo />
          <p className="mt-3 max-w-[40ch] text-sm leading-relaxed text-muted">
            {t.about}
          </p>
          <p className="mt-4 text-xs text-muted">{t.disclaimer}</p>
        </div>
        <nav aria-label={t.nav}>
          <p className="text-sm font-semibold text-ink">{t.pages}</p>
          <ul className="mt-3 space-y-2 text-sm">
            {HREFS.map((href, i) => (
              <li key={href}>
                <Link href={href} className="text-muted hover:text-ink">{t.tabs[i]}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="text-sm font-semibold text-ink">{t.onChain}</p>
          <ul className="mt-3 space-y-2 text-sm">
            {onChain.map(([label, href]) => (
              <li key={label}>
                <a href={href} target="_blank" rel="noreferrer" className="text-muted hover:text-ink">{label}</a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
