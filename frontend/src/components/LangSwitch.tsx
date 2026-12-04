"use client";

import { useLang } from "@/i18n/LangProvider";

const LABEL = { en: "English", tr: "Türkçe" } as const;

/** TR | EN pill. The active language sits on a white thumb that slides between the two. */
export function LangSwitch() {
  const { lang, setLang } = useLang();
  const i = lang === "tr" ? 0 : 1;
  return (
    <div role="radiogroup" aria-label="Language / Dil" className="relative grid shrink-0 grid-cols-2 rounded-full border border-line-strong bg-paper/60 p-[3px]">
      <span
        aria-hidden
        className="absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-full bg-ink transition-transform duration-300 ease-[cubic-bezier(.16,1,.3,1)]"
        style={{ transform: `translateX(${i * 100}%)` }}
      />
      {(["tr", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={lang === l}
          aria-label={LABEL[l]}
          lang={l}
          onClick={() => lang !== l && setLang(l)}
          className={`relative z-10 min-w-9 rounded-full px-2.5 py-1 font-mono text-[11.5px] font-semibold uppercase tracking-[0.06em] transition-colors duration-300 ${
            lang === l ? "text-paper" : "text-muted hover:text-ink"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
