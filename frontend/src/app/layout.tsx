import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Newsreader, Public_Sans } from "next/font/google";
import { Header } from "@/components/Header";
import { Providers } from "./providers";
import "./globals.css";

const sans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const serif = Newsreader({ subsets: ["latin"], variable: "--font-newsreader", display: "swap", weight: ["400", "500"] });
const mono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-plex-mono", display: "swap", weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "LOCKSTEP · data room",
  description:
    "Hardware-signed phone heartbeats on Avalanche turn pay-as-you-go phone loans into collateral investors can verify. Live data room on Fuji.",
};

export const viewport: Viewport = { themeColor: "#f1f3f2" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body>
        <Providers>
          <Header />
          <main className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6">{children}</main>
          <footer className="mx-auto max-w-6xl border-t border-line px-4 py-6 text-xs text-muted sm:px-6">
            Testnet demo on Avalanche Fuji. All reads go straight to the chain; nothing here is investment advice.
          </footer>
        </Providers>
      </body>
    </html>
  );
}
