import Link from "next/link";

export default function NotFound() {
  return (
    <div className="max-w-xl">
      <h1 className="font-serif text-4xl text-ink">Page not found</h1>
      <p className="mt-3 text-ink-2">
        This address is not part of the LOCKSTEP data room. <Link href="/" className="underline underline-offset-2">Go to the overview</Link>.
      </p>
    </div>
  );
}
