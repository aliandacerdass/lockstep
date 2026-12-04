import type { Metadata } from "next";
import { getCopy } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: await getCopy({ en: "Pool", tr: "Havuz" }) };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
