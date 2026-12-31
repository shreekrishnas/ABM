import type { Glance, GlanceTone } from "@/lib/accounts/glance";

const TONE: Record<GlanceTone, { fg: string; bg: string }> = {
  good: { fg: "var(--success-strong)", bg: "var(--success-bg)" },
  maybe: { fg: "var(--warning-strong)", bg: "var(--warning-bg)" },
  weak: { fg: "var(--text-secondary)", bg: "var(--surface-card-header)" },
  stop: { fg: "var(--danger-strong)", bg: "var(--danger-bg)" },
  none: { fg: "var(--text-secondary)", bg: "var(--surface-card-header)" },
};

/** The "Worth pursuing?" verdict as a coloured pill (strong / possible / weak / ruled out). */
export function VerdictPill({ verdict, score }: { verdict: Glance["verdict"]; score?: number | null }) {
  const t = TONE[verdict.tone];
  return <span className="aag-pill" style={{ color: t.fg, background: t.bg }}>{verdict.label}{score != null && <span className="tnum"> · {score}/100</span>}</span>;
}

/** Plain meanings of the words the company page uses. */
export function Glossary() {
  return (
    <details className="aag-gloss">
      <summary>What do these words mean?</summary>
      <dl>
        <div><dt>Confirmed</dt><dd>Two independent sources, or the company&apos;s own website or filings, say so.</dd></div>
        <div><dt>Unconfirmed</dt><dd>One source says so. Worth checking before you rely on it.</dd></div>
        <div><dt>Disputed</dt><dd>Sources disagree. Never used in an email.</dd></div>
        <div><dt>Out of date</dt><dd>True once, but old enough that it may have changed.</dd></div>
        <div><dt>Fit</dt><dd>How well the company matches who your client sells to (size, industry, country).</dd></div>
        <div><dt>Intent</dt><dd>How strong the signs are that they need it now (news, hiring, website visits, replies).</dd></div>
        <div><dt>Priority</dt><dd>Fit, intent, company value and timing together. Higher means work on it sooner.</dd></div>
        <div><dt>Top, Mid, Broad priority</dt><dd>How much research each company gets: Top gets the deepest research.</dd></div>
        <div><dt>Account Brain</dt><dd>What your client sells and to whom. Every score is measured against it.</dd></div>
      </dl>
    </details>
  );
}
