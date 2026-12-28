// The record's first section: what is true about the company and how sure we are. The top facts
// as quote cards (disputed ones first, under "Sources disagree"), each linking to its source.
import Link from "next/link";
import { ExternalLink, RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/client";
import { date } from "@/components/ui";
import { quoteStandsAlone, type RecordFact } from "@/lib/record-view";
import { EvidenceStatus } from "@/components/kit/evidence-status";
import { sourceWord } from "@/lib/evidence-status";
import { reResearchAction } from "../../actions";

export const EVIDENCE_SHOWN = 5;

const host = (f: RecordFact) => {
  try {
    return new URL(f.sourceUrl).hostname.replace(/^www\./, "");
  } catch {
    return f.sourceType;
  }
};

function QuoteCard({ f }: { f: RecordFact }) {
  return (
    <li className="rc-q" data-status={f.status}>
      {/* Only an exact sentence from the page goes in quote marks; a short one sits after the fact it supports. */}
      {quoteStandsAlone(f.quote) ? <p className="rc-q-t">&ldquo;{f.quote}&rdquo;</p>
        : <p className="rc-q-t plain">{f.claim}{f.quote && <span className="rc-q-short"> &ldquo;{f.quote}&rdquo;</span>}</p>}
      <p className="rc-q-m">
        <EvidenceStatus status={f.status} />
        <a href={f.sourceUrl} target="_blank" rel="noreferrer">{host(f)}<ExternalLink size={11} aria-hidden /></a>
        {sourceWord(f.sourceType) && <span>{sourceWord(f.sourceType)}</span>}
        <span>{date(f.publishedAt)}</span>
      </p>
    </li>
  );
}

/** `facts` already in reading order (orderFacts). */
export function EvidenceCards({ accountId, facts, researchOn }: { accountId: string; facts: RecordFact[]; researchOn: boolean }) {
  const top = facts.slice(0, EVIDENCE_SHOWN);
  const disputed = top.filter((f) => f.status === "conflicting");
  const rest = top.filter((f) => f.status !== "conflicting");
  return (
    <section className="pf-rail rc-ev" aria-label="Evidence">
      <header>
        <h2>Evidence</h2>
        {facts.length > 0 && <Link href={`/accounts/${accountId}?tab=research`} className="td2-link">See all {facts.length} fact{facts.length === 1 ? "" : "s"}</Link>}
      </header>
      {facts.length === 0 ? (
        <div className="rc-ev-empty">
          <p>No facts yet. Research runs in the background; this usually takes a few minutes.</p>
          {researchOn
            ? <ActionButton action={reResearchAction.bind(null, accountId)} className="btn btn-secondary btn-sm"><RotateCcw size={14} /> Research now</ActionButton>
            : <p className="muted">Research is off for this client</p>}
        </div>
      ) : (
        <>
          {disputed.length > 0 && (
            <div className="rc-ev-dis">
              <h3>Sources disagree</h3>
              <ul className="rc-ev-list">{disputed.map((f) => <QuoteCard key={f.id} f={f} />)}</ul>
            </div>
          )}
          {rest.length > 0 && <ul className="rc-ev-list">{rest.map((f) => <QuoteCard key={f.id} f={f} />)}</ul>}
        </>
      )}
    </section>
  );
}
