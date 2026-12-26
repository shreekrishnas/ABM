// The one line Vega shows under each email waiting for review: its weakest point, from checks
// the app already runs. It never says an email is good; when no check finds anything, the list
// says only that. Pure functions (no database), so the line can render in the browser too.

import { claimMatches, factStatusWord, noSourceText, type DraftClaim } from "./claim-match";

export type WeakKind = "no_source" | "needs_refresh" | "reworded" | "unconfirmed" | "over_limit";
export interface WeakPoint { kind: WeakKind; text: string }

/** Shown, in muted text, when none of the checks finds a weak point. */
export const NO_WEAK_POINTS = "No weak points found by the checks";

/** Count the words a prospect reads: the body up to the unsubscribe/footer lines. */
export function readWords(body: string): number {
  const cut = body.search(/\n\s*(reply\s+["“]?(unsubscribe|stop)|unsubscribe|to stop receiving|opt out)/i);
  const text = cut >= 0 ? body.slice(0, cut) : body;
  return text.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;
}

/** "1 claim reworded from its source" / "2 claims reworded from their sources". */
export const rewordedFromText = (n: number) => (n === 1 ? "1 claim reworded from its source" : `${n} claims reworded from their sources`);
/** "1 claim rests on an unconfirmed fact" / "2 claims rest on unconfirmed facts". */
export const unconfirmedText = (n: number) => (n === 1 ? "1 claim rests on an unconfirmed fact" : `${n} claims rest on unconfirmed facts`);
/** "142 words, over the 120-word limit". */
export const overLimitText = (words: number, limit: number) => `${words} words, over the ${limit}-word limit`;
export const NEEDS_REFRESH_TEXT = "evidence needs a refresh";

export interface WeakInput {
  claims: readonly DraftClaim[];
  /** A cited fact's saved quote and status; undefined when the fact can't be found. */
  fact: (factId: string) => { quote?: string | null; status?: string | null } | undefined;
  /** The evidence check Approvals runs before approving; null or undefined when it wasn't run. */
  fresh?: { ok: boolean } | null;
  words: number;
  limit: number | null;
}

/**
 * A draft's weakest point, checked in this order: a claim with no source; evidence that
 * Approvals would send back for a refresh; a claim worded differently from its source; a claim
 * resting on an Unconfirmed fact; a body over the account's word limit. Null when none apply.
 */
export function weakestPoint(input: WeakInput): WeakPoint | null {
  const m = claimMatches(input.claims, (id) => input.fact(id)?.quote);
  if (m.noSource > 0) return { kind: "no_source", text: noSourceText(m.noSource) };
  if (input.fresh && !input.fresh.ok) return { kind: "needs_refresh", text: NEEDS_REFRESH_TEXT };
  if (m.reworded > 0) return { kind: "reworded", text: rewordedFromText(m.reworded) };
  const unconfirmed = input.claims.filter((c) => (c.factIds ?? []).some((id) => {
    const f = input.fact(id);
    return f != null && factStatusWord(f.status ?? "") === "Unconfirmed";
  })).length;
  if (unconfirmed > 0) return { kind: "unconfirmed", text: unconfirmedText(unconfirmed) };
  if (input.limit != null && input.words > input.limit) return { kind: "over_limit", text: overLimitText(input.words, input.limit) };
  return null;
}
