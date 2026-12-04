import type { Metadata, Viewport } from "next";
import { Archivo, JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { LangProvider } from "@/i18n/LangProvider";
import { getLang } from "@/i18n/server";
import { Providers } from "./providers";
import "./globals.css";

const sans = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted", display: "swap" });
const display = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap", axes: ["wdth"] });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

const META = {
  en: {
    title: "LOCKSTEP: verifiable collateral for phone loans",
    description:
      "Hardware-signed phone heartbeats on Avalanche turn pay-as-you-go phone loans into collateral investors can verify. Live data room on Fuji.",
  },
  tr: {
    title: "LOCKSTEP: telefon kredileri için doğrulanabilir teminat",
    description:
      "Avalanche üzerinde donanımla imzalanan telefon sinyalleri, kullandıkça öde telefon kredilerini yatırımcının doğrulayabildiği bir teminata dönüştürür. Fuji'de canlı veri odası.",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const m = META[await getLang()];
  return { title: { default: m.title, template: "%s | LOCKSTEP" }, description: m.description };
}

export const viewport: Viewport = { themeColor: "#030303" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} className={`${sans.variable} ${display.variable} ${mono.variable}`}>
      <body>
        <LangProvider initial={lang}>
          <Providers>
            <Header />
            {children}
            <Footer />
          </Providers>
        </LangProvider>
      </body>
    </html>
  );
}
