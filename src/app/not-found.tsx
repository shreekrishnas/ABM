import Link from "next/link";

export const metadata = { title: "Page not found" };

/** A missing page or record, in the page style: what happened, then the ways back. */
export default function NotFound() {
  return (
    <section className="nf7 page-enter" aria-labelledby="nf7-t">
      <div className="page-eyebrow">Not found</div>
      <h1 id="nf7-t" className="page-title">This page isn&apos;t here</h1>
      <p className="pf-sub">The link may be out of date, or the record was merged into another one or removed.</p>
      <div className="nf7-act">
        <Link href="/" className="btn btn-primary">Back to home</Link>
        <Link href="/accounts" className="btn btn-secondary">Companies</Link>
        <Link href="/people" className="btn btn-secondary">People</Link>
      </div>
    </section>
  );
}
