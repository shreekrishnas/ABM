// How sure we are of a fact, in four states (Fix 7). Every screen shows a fact's status through
// EvidenceStatus, which reads this mapping. How the status is stored or worked out is unchanged.

export type EvidenceState = "confirmed" | "unconfirmed" | "disputed" | "out_of_date";

export const EVIDENCE_WORD: Record<EvidenceState, string> = {
  confirmed: "Confirmed",
  unconfirmed: "Unconfirmed",
  disputed: "Disputed",
  out_of_date: "Out of date",
};

/**
 * Stored status → one of four states. verified → Confirmed; probable (one source) and unknown (not
 * checked) → Unconfirmed; conflicting and invalid (marked wrong) → Disputed; stale → Out of date.
 * Lookalike evidence stores a yes/no instead: true → Confirmed, false → Unconfirmed.
 */
export function evidenceState(status: string | boolean | null | undefined): EvidenceState {
  if (status === true || status === "verified") return "confirmed";
  if (status === "conflicting" || status === "invalid") return "disputed";
  if (status === "stale") return "out_of_date";
  return "unconfirmed";
}

/** A source type as plain words for the source line ("swiftmove.in · company site"), never a badge. */
const SOURCE_WORD: Record<string, string> = {
  official: "company site", company_site: "company site", press: "press release", news: "news", careers: "careers page",
  provider: "data provider", review_site: "review site", team: "your team", mock: "sample data",
};
export const sourceWord = (type: string | null | undefined) => (type ? SOURCE_WORD[type] ?? type.replace(/_/g, " ") : "");
