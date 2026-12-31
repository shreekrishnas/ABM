"use client";

import Link from "next/link";

/** Something broke while loading a page: say so plainly, offer a retry, and keep the reference for support. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="nf7 page-enter" aria-labelledby="er7-t">
      <div className="page-eyebrow">Error</div>
      <h1 id="er7-t" className="page-title">Something went wrong</h1>
      <p className="pf-sub">This page didn&apos;t load. Nothing was changed. Try again, or go back home.{error.digest && <> Reference <span className="tnum">{error.digest}</span>.</>}</p>
      <div className="nf7-act">
        <button type="button" className="btn btn-primary" onClick={reset}>Try again</button>
        <Link href="/" className="btn btn-secondary">Back to home</Link>
      </div>
    </section>
  );
}
