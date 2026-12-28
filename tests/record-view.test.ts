// The company record leads with what is true and one number (Fix 5). The rules behind it:
// which button is the main one, the order facts are shown in, Priority's reasons in plain
// words, and research spend in cents. Layout only: no score is recomputed here.
import { describe, expect, it } from "vitest";
import { FACTS_FRESH_DAYS, TIER_WORD, dollars, quoteStandsAlone, isSalesReady, orderFacts, primaryAction, priorityDrivers, type RecordFact } from "@/lib/record-view";

const now = new Date("2026-12-28T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
const base = { draftReviewId: null, pendingDrafts: 0, salesReady: false, usableFacts: 4, newestFactAt: daysAgo(3), researchOn: true, now };

describe("the record's one main button", () => {
  it("a waiting draft comes first, even when the company is also ready for sales", () => {
    expect(primaryAction({ ...base, pendingDrafts: 1, draftReviewId: "r1", salesReady: true })).toEqual({ kind: "approve", label: "Approve draft" });
    expect(primaryAction({ ...base, pendingDrafts: 3 }).label).toBe("Approve drafts (3)");
  });
  it("then a hand-off once it is ready for sales", () => {
    expect(primaryAction({ ...base, salesReady: true, usableFacts: 0 })).toEqual({ kind: "handoff", label: "Hand off" });
  });
  it("then research, when there are no facts or the newest is out of date", () => {
    expect(primaryAction({ ...base, usableFacts: 0, newestFactAt: null }).kind).toBe("research");
    expect(primaryAction({ ...base, newestFactAt: daysAgo(FACTS_FRESH_DAYS + 1) }).kind).toBe("research");
    expect(primaryAction({ ...base, newestFactAt: daysAgo(FACTS_FRESH_DAYS - 1) }).kind).toBe("task");
  });
  it("never offers research as the main button when research is off for the client", () => {
    expect(primaryAction({ ...base, usableFacts: 0, newestFactAt: null, researchOn: false })).toEqual({ kind: "task", label: "Add task" });
  });
  it("otherwise, Add task", () => {
    expect(primaryAction(base)).toEqual({ kind: "task", label: "Add task" });
  });
});

describe("ready for sales", () => {
  const a = { engagementScore: 72, stage: "ENGAGED", relationship: "prospect", doNotContact: false };
  it("is engagement at the hand-off level, not yet handed off", () => {
    expect(isSalesReady(a, 70)).toBe(true);
    expect(isSalesReady({ ...a, engagementScore: 69 }, 70)).toBe(false);
  });
  it("is not a company already with sales, ruled out, a customer or do-not-contact", () => {
    for (const stage of ["MQA", "OPPORTUNITY", "CUSTOMER", "DISQUALIFIED"]) expect(isSalesReady({ ...a, stage }, 70)).toBe(false);
    expect(isSalesReady({ ...a, relationship: "customer" }, 70)).toBe(false);
    expect(isSalesReady({ ...a, doNotContact: true }, 70)).toBe(false);
  });
});

describe("the order facts are shown in", () => {
  let n = 0;
  const fact = (status: RecordFact["status"], days: number, extra: Partial<RecordFact> = {}): RecordFact => ({
    id: `f${++n}`, key: `k${n}`, claim: `claim ${n}`, value: null, quote: null, sourceUrl: "https://example.com/a", sourceType: "press",
    publishedAt: daysAgo(days), status, flagged: false, supersededById: null, ...extra,
  });
  it("puts disputed first, then confirmed, unconfirmed and out of date, newest first within each", () => {
    const facts = [fact("probable", 1), fact("verified", 20), fact("stale", 0), fact("conflicting", 50), fact("verified", 2), fact("conflicting", 5)];
    expect(orderFacts(facts).map((f) => `${f.status}:${Math.round((now.getTime() - f.publishedAt.getTime()) / 86_400_000)}`)).toEqual([
      "conflicting:5", "conflicting:50", "verified:2", "verified:20", "probable:1", "stale:0",
    ]);
  });
  it("leaves out facts marked wrong, replaced or invalid, and shows one fact once however many sites carry it", () => {
    const facts = [
      fact("verified", 1, { flagged: true }),
      fact("verified", 1, { supersededById: "x" }),
      fact("invalid", 1),
      fact("verified", 3, { key: "trigger", claim: "Acme opens a plant" }),
      fact("verified", 4, { key: "trigger", claim: "acme opens a plant " }),
      fact("probable", 2, { key: "trigger", value: "new plant", claim: "x" }),
      fact("probable", 6, { key: "trigger", value: "New plant", claim: "y" }),
    ];
    const shown = orderFacts(facts);
    expect(shown.length).toBe(2);
    expect(shown.map((f) => f.status)).toEqual(["verified", "probable"]);
  });
});

describe("Priority's two biggest reasons, in plain words", () => {
  it("names the two parts that add most once weighted, not the two largest numbers", () => {
    // value 100 × 20 = 2000 beats timing 100 × 10 = 1000; fit 96 × 30 = 2880; intent 100 × 40 = 4000.
    expect(priorityDrivers({ intent: 100, fit: 96, value: 100, timing: 100, weights: { intent: 40, fit: 30, value: 20, timing: 10 } })).toEqual(["hot buying signals", "strong fit"]);
    expect(priorityDrivers({ intent: 10, fit: 50, value: 100, timing: 90, weights: { intent: 40, fit: 30, value: 20, timing: 10 } })).toEqual(["large company", "fair fit"]);
  });
  it("uses the default weights when none are stored, and says nothing before scoring", () => {
    expect(priorityDrivers({ intent: 0, fit: 30, value: 0, timing: 80 })).toEqual(["weak fit", "a fresh signal"]);
    expect(priorityDrivers(null)).toEqual([]);
  });
  it("words the tiers", () => {
    expect([TIER_WORD.T1, TIER_WORD.T2, TIER_WORD.T3]).toEqual(["Top", "Mid", "Broad"]);
  });
});

describe("research spend", () => {
  it("shows cents below $1,000", () => {
    expect(dollars(0.992)).toBe("$0.99");
    expect(dollars(0)).toBe("$0.00");
    expect(dollars(12.5)).toBe("$12.50");
    expect(dollars(2500)).toBe("$3k");
  });
});

describe("quotes on the cards", () => {
  it("shows a quote on its own from six words up; a shorter one needs its fact beside it", () => {
    expect(quoteStandsAlone("Summit Cables launched an enterprise-wide AI programme.")).toBe(true);
    expect(quoteStandsAlone("About 2800")).toBe(false);
    expect(quoteStandsAlone(null)).toBe(false);
  });
});
