"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useState, useTransition, type ReactNode } from "react";
import { LANG_COOKIE, type Copy, type Lang } from "./lang";

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void; pending: boolean } | null>(null);

/**
 * Holds the current language. The server reads the same cookie, so the first paint is already in the
 * right language; switching updates client components at once and refreshes server components.
 */
export function LangProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setState] = useState(initial);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const setLang = useCallback(
    (l: Lang) => {
      document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = l;
      setState(l);
      startTransition(() => router.refresh());
    },
    [router],
  );
  return <LangContext.Provider value={{ lang, setLang, pending }}>{children}</LangContext.Provider>;
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useLang outside LangProvider");
  return ctx;
}

/** Client components: this component's copy in the current language. */
export function useCopy<T>(copy: Copy<T>): T {
  return copy[useLang().lang];
}
