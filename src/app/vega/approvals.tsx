// Level 3 in the interface: the emails waiting for approval in Vega's ranked order, each with its
// weakest point from the checks the app already runs. No verdicts: the list never says an email
// is good. The decision itself is made in Approvals (one workspace for every approval), so each
// email opens there; Vega approves nothing from this list.

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { NO_WEAK_POINTS, type WeakPoint } from "@/lib/outreach/weakest-point";

/** `weak` is null when no check found anything, and undefined when the checks couldn't run. */
export interface RecItem { draftId: string; reviewId: string | null; person: string; company: string; subject: string; weak?: WeakPoint | null; waitingDays: number }

/** The email's own item in Approvals (falls back to the list of emails to approve). */
export const reviewHref = (i: Pick<RecItem, "reviewId">) => (i.reviewId ? `/review?type=draft_approval&pick=${i.reviewId}` : "/review?type=draft_approval");

export function RecommendedApprovals({ items }: { clientId?: string; items: RecItem[] }) {
  if (!items.length) return <div className="jv-card"><div className="jv-card-h"><h2>Emails to review</h2></div><p className="muted text-xs">Nothing waiting.</p></div>;
  return (
    <div className="jv-card jv-rec">
      <div className="jv-card-h">
        <h2>Emails to review, best first</h2>
        <span className="muted text-xs">{items.length} waiting</span>
      </div>
      <ul className="jv-rec-list">
        {items.map((i) => (
          <li key={i.draftId}>
            <span className="jv-rec-gap" aria-hidden />
            <div className="min-w-0">
              <div className="jv-rec-top"><b>{i.person}</b><span className="muted"> · {i.company}{i.waitingDays ? ` · waiting ${i.waitingDays}d` : ""}</span></div>
              <div className="jv-rec-subj">{i.subject}</div>
              {i.weak ? <div className="jv-rec-weak">Weakest point: <em>{i.weak.text}</em></div> : i.weak === null ? <div className="jv-rec-weak none">{NO_WEAK_POINTS}</div> : null}
            </div>
            <Link prefetch={false} href={reviewHref(i)} className="jv-rec-open" aria-label={`Review the email to ${i.person} in Approvals`}>Review</Link>
          </li>
        ))}
      </ul>
      <div className="jv-rec-foot">
        <Link prefetch={false} href={reviewHref(items[0])} className="btn btn-primary btn-sm">Review in Approvals <ArrowRight size={13} /></Link>
        <span className="muted text-xs">Approve, edit or reject each email in Approvals. It opens on the first one and moves to the next after each decision.</span>
      </div>
    </div>
  );
}
