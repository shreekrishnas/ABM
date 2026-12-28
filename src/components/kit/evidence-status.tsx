import { CircleAlert, CircleCheck, CircleDashed, Clock, type LucideIcon } from "lucide-react";
import { EVIDENCE_WORD, evidenceState, type EvidenceState } from "@/lib/evidence-status";

const ICON: Record<EvidenceState, LucideIcon> = { confirmed: CircleCheck, unconfirmed: CircleDashed, disputed: CircleAlert, out_of_date: Clock };

/**
 * How sure we are of a fact: an icon and a word, no background, so it never looks like a button or a
 * success message. The one way every screen shows a fact's status.
 */
export function EvidenceStatus({ status, title }: { status: string | boolean | null | undefined; title?: string }) {
  const s = evidenceState(status);
  const Icon = ICON[s];
  return <span className={`ev-st ${s}`} title={title}><Icon size={12} aria-hidden />{EVIDENCE_WORD[s]}</span>;
}
