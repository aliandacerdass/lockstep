import Link from "next/link";
import { chains } from "@/config/chain";
import { contracts } from "@/config/contracts";

const NAV = [
  ["/", "Story"],
  ["/pool", "Pool"],
  ["/invest", "Invest"],
  ["/devices", "Devices"],
  ["/borrower", "Borrower"],
  ["/how-it-works", "How it works"],
] as const;

export function Footer() {
  const onChain = [
    ["LockstepPool", chains.money.explorer.address(contracts.pool)],
    ["LockRegistry", chains.device.explorer.address(contracts.lockRegistry)],
    ["HeartbeatHub", chains.device.explorer.address(contracts.heartbeatHub)],
  ] as const;
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-[minmax(0,1.4fr)_1fr_1fr] sm:px-6">
        <div>
          <p className="text-[15px] font-bold tracking-[0.08em] text-ink">LOCKSTEP</p>
          <p className="mt-3 max-w-[40ch] text-sm leading-relaxed text-muted">
            Verifiable collateral for pay-as-you-go phone loans, on Avalanche. Built at the DeFi Hackathon by 4Vision × Team1 Türkiye.
          </p>
          <p className="mt-4 text-xs text-muted">Testnet demo on Avalanche Fuji. Every number is read from the chain; nothing here is investment advice.</p>
        </div>
        <nav aria-label="Footer">
          <p className="text-sm font-semibold text-ink">Pages</p>
          <ul className="mt-3 space-y-2 text-sm">
            {NAV.map(([href, label]) => (
              <li key={href}>
                <Link href={href} className="text-muted hover:text-ink">{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="text-sm font-semibold text-ink">On chain</p>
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
