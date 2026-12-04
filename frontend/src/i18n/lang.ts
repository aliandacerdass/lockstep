export const LANGS = ["en", "tr"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "en";
export const LANG_COOKIE = "lockstep-lang";

/** Copy for one component in every language. Turkish must have exactly the English shape. */
export type Copy<T> = { en: T; tr: T };

export const isLang = (v: unknown): v is Lang => typeof v === "string" && (LANGS as readonly string[]).includes(v);
