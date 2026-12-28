// The record's first section: what is true about the company and how sure we are. The top facts
// as quote cards (disputed ones first, under "Sources disagree"), each linking to its source.
import Link from "next/link";
import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, Clock, ExternalLink, RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/client";
import { date } from "@/components/ui";
import { FACT_WORD, quoteStandsAlone, type RecordFact } from "@/lib/record-view";
import { reResearchAction } from "../../actions";

export const EVIDENCE_SHOWN = 5;

const MARK: Record<string, { icon: ReactNode; tone: string }> = {
  conflicting: { icon: <AlertTriangle size={13} aria-hidden />, tone: "risk" },
  verified: { icon: <CheckCircle2 size={13} aria-hidden />, tone: "ok" },
  probable: { icon: <CircleDashed size={13} aria-hidden />, tone: "warn" },
  stale: { icon: <Clock size={13} aria-hidden />, tone: "muted" },
  unknown: { icon: <CircleDashed size={13} aria-hidden />, tone: "muted" },
};

const host = (f: RecordFact) => {
  try {
    return new URL(f.sourceUrl).hostname.replace(/^www\./, "");
  } catch {
    return f.sourceType;
  }
};

function QuoteCard({ f }: { f: RecordFact }) {
  const mark = MARK[f.status] ?? MARK.unknown;
  return (
    <li className="rc-q" data-status={f.status}>
      {/* Only an exact sentence from the page goes in quote marks; a short one sits after the fact it supports. */}
      {quoteStandsAlone(f.quote) ? <p className="rc-q-t">&ldquo;{f.quote}&rdquo;</p>
        : <p className="rc-q-t plain">{f.claim}{f.quote && <span className="rc-q-short"> &ldquo;{f.quote}&rdquo;</span>}</p>}
      <p className="rc-q-m">
        <span className={`rc-q-s ${mark.tone}`}>{mark.icon}{FACT_WORD[f.status] ?? FACT_WORD.unknown}</span>
        <a href={f.sourceUrl} target="_blank" rel="noreferrer">{host(f)}<ExternalLink size={11} aria-hidden /></a>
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
