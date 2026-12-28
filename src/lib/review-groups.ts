// Approvals, grouped by reason: items of the same type waiting for the same reason sit together,
// and rule-outs and "right person?" checks can be decided for the whole group at once.
// Pure: no database, so the page, the batch action and the tests share it.

import type { ReviewType } from "@prisma/client";

/** What a group action does to each item: the existing single-item decisions. */
export type GroupDecision = "reject" | "keep" | "drop" | "confirm";

export interface GroupAction {
  decision: GroupDecision;
  /** Button text, e.g. "Rule out all 9". */
  label: string;
  /** The key that applies it with Shift held, matching the per-item key for the same decision. */
  key: "a" | "r";
  destructive: boolean;
}

export interface ReviewGroup<T> {
  key: string;
  type: ReviewType;
  /** The reason the items share, or null when the type is grouped as a whole. */
  reason: string | null;
  items: T[];
  actions: GroupAction[];
}

type Groupable = { id: string; type: ReviewType; reason: string; payload?: unknown };

const RULE_OUT = new Set<ReviewType>(["proposed_rejection", "possible_blocker"]);
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const human = (s: string) => cap(s.replace(/_/g, " ").trim());

/**
 * The reason category already written into an item's reason. Every reason is written by code in a
 * fixed pattern, so the detail is dropped and the shared part kept:
 * "Outside target countries (IN; must be …)" → "Outside target countries",
 * "Possible blocker: Acquired, reported by one source only…" → "Acquired",
 * "Arnab: Email unknown; No lawful basis for region" → "Email unknown; No lawful basis for region",
 * "partner_network: sources disagree" → "Partner network".
 */
export function reasonCategory(type: ReviewType, reason: string): string | null {
  const r = (reason ?? "").trim();
  const head = r.replace(/\s*\(.*$/, "").trim();
  switch (type) {
    case "proposed_rejection":
    case "possible_blocker": {
      const blocker = r.match(/^(?:Possible blocker|Negative evidence):\s*([^,(]+)/i);
      if (blocker) return cap(blocker[1].trim());
      if (/^Deal lost\b/i.test(r)) return "Deal lost recently";
      if (/^Fit \S+ below floor\b/i.test(r)) return "Fit below the floor";
      return head || null;
    }
    case "identity_conflict": {
      // "<name>: <what doesn't match>": the name differs per item, the rest is the reason.
      const i = r.indexOf(": ");
      return cap(i >= 0 ? r.slice(i + 2).trim() : head) || null;
    }
    case "contradiction": {
      const field = r.match(/^([\w.-]+):\s*sources disagree/i);
      return field ? human(field[1]) : head || null;
    }
    // Emails and replies each have their own reason: grouped by type, decided one at a time.
    case "draft_approval":
    case "needs_human_reply":
      return null;
    default:
      return head || null;
  }
}

/** The group buttons for a type, or none: emails, sources-disagree and replies stay one at a time. */
export function groupActions(type: ReviewType, n: number): GroupAction[] {
  if (n < 2) return [];
  if (RULE_OUT.has(type)) return [
    { decision: "reject", label: `Rule out all ${n}`, key: "r", destructive: true },
    { decision: "keep", label: `Keep all ${n}`, key: "a", destructive: false },
  ];
  if (type === "identity_conflict") return [
    { decision: "drop", label: "Remove all", key: "r", destructive: true },
    { decision: "confirm", label: "Keep all", key: "a", destructive: false },
  ];
  return [];
}

/** Which item types a decision applies to; the batch skips anything else. */
export function decisionFits(decision: GroupDecision, type: ReviewType): boolean {
  return decision === "reject" || decision === "keep" ? RULE_OUT.has(type) : type === "identity_conflict";
}

/** Group items by type and reason, in the order their first item appears in the queue. */
export function groupByReason<T extends Groupable>(items: T[]): ReviewGroup<T>[] {
  const groups = new Map<string, ReviewGroup<T>>();
  for (const it of items) {
    const reason = reasonCategory(it.type, it.reason);
    const key = `${it.type}|${(reason ?? "").toLowerCase()}`;
    const g = groups.get(key) ?? { key, type: it.type, reason, items: [], actions: [] };
    g.items.push(it);
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({ ...g, actions: groupActions(g.type, g.items.length) }));
}

/** Groups over this many items need a second click ("Confirm 14") before anything is held. */
export const CONFIRM_OVER = 10;
export const needsConfirm = (n: number) => n > CONFIRM_OVER;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const DONE: Record<GroupDecision, [string, string, string]> = {
  reject: ["company", "companies", "ruled out"],
  keep: ["company", "companies", "kept"],
  drop: ["person", "people", "removed"],
  confirm: ["person", "people", "kept"],
};

/** The Undo toast while the batch is held: "9 companies ruled out". */
export function batchLabel(decision: GroupDecision, n: number): string {
  const [one, many, verb] = DONE[decision];
  return `${plural(n, one, many)} ${verb}`;
}

/** The result once sent: "8 ruled out, 1 already decided by Maya Chen". */
export function batchResult(decision: GroupDecision, r: { done: number; skipped: number; deciders: string[]; failed: number }): string {
  const parts = [`${r.done} ${DONE[decision][2]}`];
  if (r.skipped) {
    const who = r.deciders.length ? ` by ${r.deciders.slice(0, 2).join(" and ")}${r.deciders.length > 2 ? " and others" : ""}` : "";
    parts.push(`${r.skipped} already decided${who}`);
  }
  if (r.failed) parts.push(`${r.failed} couldn't be decided`);
  return parts.join(", ");
}
