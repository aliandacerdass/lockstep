/** Data-room pages share the constrained reading width; the story page at `/` is full-bleed. */
export default function DataLayout({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6">{children}</main>;
}
