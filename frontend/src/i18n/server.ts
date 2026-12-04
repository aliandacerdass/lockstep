import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LANG, LANG_COOKIE, isLang, type Copy, type Lang } from "./lang";

/** The visitor's language, from the cookie the switcher sets. */
export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : DEFAULT_LANG;
}

/** Server components: pick this component's copy for the visitor's language. */
export async function getCopy<T>(copy: Copy<T>): Promise<T> {
  return copy[await getLang()];
}
