// Server side of the weakest-point line: loads what the checks need for the emails in a list,
// in two queries plus the evidence check Approvals runs before approving.

import { db } from "@/lib/db";
import { checkDraftEvidence } from "@/lib/pipeline/freshness";
import { sellerFor } from "@/lib/seller";
import { claimMatches, type DraftClaim } from "./claim-match";
import { readWords, weakestPoint, type WeakPoint } from "./weakest-point";

/** The word limit from the account's tone rules ("under 120 words"), if it sets one. */
export function wordLimit(sellerId: string | null | undefined): number | null {
  try {
    const rule = sellerFor(sellerId).tone.join(" ").match(/(?:under|max(?:imum)?|at most|no more than|fewer than)\s+(\d{2,3})\s+words/i);
    return rule ? Number(rule[1]) : null;
  } catch {
    return null;
  }
}

export interface DraftWeakness {
  point: WeakPoint | null;
  /** Claims with no source, and claims worded differently from their source: batch approve skips on these. */
  noSource: number;
  reworded: number;
}

const claimsOf = (v: unknown) => (Array.isArray(v) ? v : []) as DraftClaim[];

/**
 * Each draft's weakest point, by id, in the client in scope. Pass `fresh: false` to skip the
 * evidence check when only the claim counts are needed.
 */
export async function weakPoints(draftIds: readonly string[], opts: { fresh?: boolean; now?: Date } = {}): Promise<Map<string, DraftWeakness>> {
  const out = new Map<string, DraftWeakness>();
  if (!draftIds.length) return out;
  const drafts = await db.draft.findMany({ where: { id: { in: [...draftIds] } }, select: { id: true, body: true, claims: true, contact: { select: { account: { select: { sellerId: true } } } } } });
  const ids = [...new Set(drafts.flatMap((d) => claimsOf(d.claims).flatMap((c) => c.factIds ?? [])))];
  const facts = ids.length ? await db.evidence.findMany({ where: { id: { in: ids } }, select: { id: true, quote: true, status: true } }) : [];
  const byId = new Map(facts.map((f) => [f.id, f]));
  for (const d of drafts) {
    const claims = claimsOf(d.claims);
    const m = claimMatches(claims, (id) => byId.get(id)?.quote);
    const fresh = opts.fresh === false ? null : await checkDraftEvidence(d, opts.now ?? new Date()).catch(() => null);
    const point = weakestPoint({ claims, fact: (id) => byId.get(id), fresh, words: readWords(d.body), limit: wordLimit(d.contact.account.sellerId) });
    out.set(d.id, { point, noSource: m.noSource, reworded: m.reworded });
  }
  return out;
}
