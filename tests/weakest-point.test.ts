// Vega's list shows each email's weakest point, never a verdict. The picker checks in a fixed
// order and says nothing when no check finds anything. No database.
import { describe, expect, it } from "vitest";
import { NO_WEAK_POINTS, readWords, weakestPoint, type WeakInput } from "@/lib/outreach/weakest-point";

const QUOTE = "SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year.";
const SAME = "SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year.";
const REWORDED = "SwiftMove is adding 3,000 distributors across East India.";

type F = { quote?: string | null; status?: string | null };
/** One draft: each claim cites the facts given (by id); facts not listed can't be found. */
function input(claims: { text: string; factIds: string[] }[], facts: Record<string, F>, extra: Partial<WeakInput> = {}): WeakInput {
  return { claims, fact: (id) => facts[id], fresh: { ok: true }, words: 60, limit: 120, ...extra };
}
const verified = (quote: string | null = QUOTE): F => ({ quote, status: "verified" });

describe("weakest point: each case", () => {
  it("a claim with no source: no fact, a fact that can't be found, or a fact with no saved quote", () => {
    expect(weakestPoint(input([{ text: SAME, factIds: [] }], {}))).toEqual({ kind: "no_source", text: "1 claim has no source" });
    expect(weakestPoint(input([{ text: SAME, factIds: ["gone"] }], {}))?.kind).toBe("no_source");
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }, { text: SAME, factIds: ["b"] }], { a: verified(null), b: verified("") }))).toEqual({ kind: "no_source", text: "2 claims have no source" });
  });

  it("evidence Approvals would send back for a refresh", () => {
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: verified() }, { fresh: { ok: false } }))).toEqual({ kind: "needs_refresh", text: "evidence needs a refresh" });
  });

  it("a claim worded differently from its source, in the plan's words", () => {
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }, { text: REWORDED, factIds: ["a"] }], { a: verified() }))).toEqual({ kind: "reworded", text: "1 claim reworded from its source" });
    expect(weakestPoint(input([{ text: REWORDED, factIds: ["a"] }, { text: `${REWORDED} Again.`, factIds: ["a"] }], { a: verified() }))?.text).toBe("2 claims reworded from their sources");
  });

  it("a claim resting on an Unconfirmed fact (probable or unknown), not on a Confirmed, Disputed or Out-of-date one", () => {
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: { quote: QUOTE, status: "probable" } }))).toEqual({ kind: "unconfirmed", text: "1 claim rests on an unconfirmed fact" });
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }, { text: SAME, factIds: ["b", "c"] }], { a: { quote: QUOTE, status: "unknown" }, b: verified(), c: { quote: QUOTE, status: "probable" } }))?.text).toBe("2 claims rest on unconfirmed facts");
    for (const status of ["verified", "conflicting", "invalid", "stale"]) expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: { quote: QUOTE, status } }))).toBeNull();
  });

  it("a body over the account's word limit; at the limit, or with no limit set, is not over", () => {
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: verified() }, { words: 142, limit: 120 }))).toEqual({ kind: "over_limit", text: "142 words, over the 120-word limit" });
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: verified() }, { words: 120, limit: 120 }))).toBeNull();
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: verified() }, { words: 900, limit: null }))).toBeNull();
  });

  it("nothing found: null, which the list shows as the muted line", () => {
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: verified() }))).toBeNull();
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: verified() }, { fresh: null }))).toBeNull();
    expect(NO_WEAK_POINTS).toBe("No weak points found by the checks");
  });
});

describe("weakest point: the order", () => {
  const all = { a: { quote: QUOTE, status: "probable" } };
  const claims = [{ text: REWORDED, factIds: ["a"] }, { text: SAME, factIds: [] }];
  it("no source, then evidence needing a refresh, then reworded, then unconfirmed, then over the limit", () => {
    expect(weakestPoint(input(claims, all, { fresh: { ok: false }, words: 200 }))?.kind).toBe("no_source");
    expect(weakestPoint(input(claims.slice(0, 1), all, { fresh: { ok: false }, words: 200 }))?.kind).toBe("needs_refresh");
    expect(weakestPoint(input(claims.slice(0, 1), all, { words: 200 }))?.kind).toBe("reworded");
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], all, { words: 200 }))?.kind).toBe("unconfirmed");
    expect(weakestPoint(input([{ text: SAME, factIds: ["a"] }], { a: verified() }, { words: 200 }))?.kind).toBe("over_limit");
  });
});

describe("the word count moved with the check", () => {
  it("still counts what the prospect reads, not the footer", () => {
    expect(readWords("Hi Lena,\n\nShort note about vendor onboarding.\n\nTeam Manch\n\nUnsubscribe: reply STOP · 12 MG Road, Bengaluru")).toBe(9);
  });
});
