// What the company record shows first: one main button chosen by the company's state, the facts
// in the order a reader should see them, and the Priority number with its two biggest reasons in
// plain words. Layout only: every number here is read from what is already stored, never recomputed.

export type FactStatus = "verified" | "probable" | "conflicting" | "stale" | "invalid" | "unknown";

/** A fact as the record needs it. */
export interface RecordFact {
  id: string;
  key: string;
  claim: string;
  value: string | null;
  quote: string | null;
  sourceUrl: string;
  sourceType: string;
  publishedAt: Date;
  status: FactStatus;
  flagged: boolean;
  supersededById: string | null;
}

/** Facts older than this (newest one read) count as out of date for the main button. */
export const FACTS_FRESH_DAYS = 90;
const DAY = 86_400_000;

export type PrimaryKind = "approve" | "handoff" | "research" | "task";
export interface PrimaryState {
  /** The open Approvals item for a waiting email draft, if any. */
  draftReviewId: string | null;
  pendingDrafts: number;
  salesReady: boolean;
  usableFacts: number;
  newestFactAt: Date | null;
  researchOn: boolean;
  now?: Date;
}

/** The one main button: a waiting draft first, then a hand-off, then research that is missing or old, else a task. */
export function primaryAction(s: PrimaryState): { kind: PrimaryKind; label: string } {
  if (s.pendingDrafts > 0) return { kind: "approve", label: s.pendingDrafts > 1 ? `Approve drafts (${s.pendingDrafts})` : "Approve draft" };
  if (s.salesReady) return { kind: "handoff", label: "Hand off" };
  const now = (s.now ?? new Date()).getTime();
  const old = !s.newestFactAt || now - s.newestFactAt.getTime() > FACTS_FRESH_DAYS * DAY;
  if (s.researchOn && (s.usableFacts === 0 || old)) return { kind: "research", label: "Research again" };
  return { kind: "task", label: "Add task" };
}

/** Ready for sales: engagement reached the hand-off level and nobody has handed it off yet. */
export function isSalesReady(a: { engagementScore: number; stage: string; relationship: string; doNotContact?: boolean }, handoffAt: number): boolean {
  if (a.doNotContact || a.relationship !== "prospect") return false;
  if (["MQA", "OPPORTUNITY", "CUSTOMER", "DISQUALIFIED"].includes(a.stage)) return false;
  return a.engagementScore >= handoffAt;
}

const RANK: Record<string, number> = { conflicting: 0, verified: 1, probable: 2, stale: 3, unknown: 4 };
/** One report counts once: the same fact from five sites is the same fact. */
const sameFact = (f: RecordFact) => `${f.key}|${(f.value ?? f.claim).trim().toLowerCase()}`;

/**
 * The facts to show, in order: disputed first, then confirmed, unconfirmed, out of date; newest
 * first within each. Facts marked wrong, replaced or found invalid are left out, and copies of one
 * fact show once.
 */
export function orderFacts<T extends RecordFact>(facts: T[]): T[] {
  const kept = facts.filter((f) => !f.flagged && !f.supersededById && f.status !== "invalid");
  const sorted = [...kept].sort((a, b) => (RANK[a.status] ?? 9) - (RANK[b.status] ?? 9) || b.publishedAt.getTime() - a.publishedAt.getTime());
  const seen = new Set<string>();
  return sorted.filter((f) => (seen.has(sameFact(f)) ? false : (seen.add(sameFact(f)), true)));
}

/** A quote reads on its own from six words up; shorter ones ("About 2800") need the fact beside them. */
export const quoteStandsAlone = (q: string | null): q is string => !!q && q.trim().split(/\s+/).length >= 6;

export const FACT_WORD: Record<string, string> = { conflicting: "Disputed", verified: "Confirmed", probable: "Unconfirmed", stale: "Out of date", unknown: "Not checked" };

export interface PriorityParts { intent: number; fit: number; value: number; timing: number; weights?: { intent: number; fit: number; value: number; timing: number } }
const DEFAULT_WEIGHTS = { intent: 40, fit: 30, value: 20, timing: 10 };

const WORDS: Record<keyof Omit<PriorityParts, "weights">, (v: number) => string> = {
  intent: (v) => (v >= 70 ? "hot buying signals" : v >= 40 ? "some buying signals" : "few buying signals"),
  fit: (v) => (v >= 70 ? "strong fit" : v >= 40 ? "fair fit" : "weak fit"),
  value: (v) => (v >= 60 ? "large company" : v >= 30 ? "mid-size company" : "smaller company"),
  timing: (v) => (v >= 75 ? "a fresh signal" : v >= 40 ? "a recent signal" : "no recent signal"),
};

/** The two parts that add most to Priority (part × its weight), in plain words. */
export function priorityDrivers(p: PriorityParts | null): string[] {
  if (!p) return [];
  const w = p.weights ?? DEFAULT_WEIGHTS;
  return (["intent", "fit", "value", "timing"] as const)
    .map((k) => ({ k, add: p[k] * w[k] }))
    .sort((a, b) => b.add - a.add)
    .slice(0, 2)
    .map(({ k }) => WORDS[k](p[k]));
}

export const TIER_WORD: Record<string, string> = { T1: "Top", T2: "Mid", T3: "Broad" };

/** Dollars with cents below $1,000 ("$0.99"), whole thousands above ("$12k"). */
export function dollars(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `$${Math.round(n / 1000)}k`;
  return `$${n.toFixed(2)}`;
}
