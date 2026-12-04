import Link from "next/link";
import type { Copy } from "@/i18n/lang";
import { getCopy } from "@/i18n/server";

const COPY: Copy<{ title: string; body: string; link: string }> = {
  en: { title: "Page not found", body: "This address is not part of the LOCKSTEP data room.", link: "Go to the pool overview" },
  tr: { title: "Sayfa bulunamadı", body: "Bu adres LOCKSTEP veri odasının bir parçası değil.", link: "Havuz özetine git" },
};

export default async function NotFound() {
  const t = await getCopy(COPY);
  return (
    <main className="mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6"><div className="max-w-xl">
      <h1 className="font-serif text-4xl text-ink">{t.title}</h1>
      <p className="mt-3 text-ink-2">
        {t.body} <Link href="/pool" className="underline underline-offset-2">{t.link}</Link>.
      </p>
    </div></main>
  );
}
