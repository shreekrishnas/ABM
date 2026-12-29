import { describe, expect, it } from "vitest";
import { batchLabel, batchResult, decisionFits, groupActions, groupByReason, needsConfirm, reasonCategory } from "@/lib/review-groups";

// Approvals grouped by reason: the category comes from the reason text every rule writes in a
// fixed pattern (the wordings below are the ones the gates write, and the ones live today).

describe("reasonCategory", () => {
  it.each([
    ["proposed_rejection", "Outside target countries (AE; must be IN)", "Outside target countries"],
    ["proposed_rejection", "Too small (40 employees; must be more than 199)", "Too small"],
    ["proposed_rejection", "Competitor", "Competitor"],
    ["proposed_rejection", "Negative evidence: acquired (confirmed by 2 sources)", "Acquired"],
    ["proposed_rejection", "Deal lost 30 days ago (cooldown 90)", "Deal lost recently"],
    ["proposed_rejection", "Fit 31 below floor 40", "Fit below the floor"],
    ["possible_blocker", "Possible blocker: Acquired, reported by one source only, needs a person to check", "Acquired"],
    ["identity_conflict", "Arnab: Email unknown; No lawful basis for region", "Email unknown; No lawful basis for region"],
    ["identity_conflict", "Pushpendra Singh: title doesn't match other sources", "Title doesn't match other sources"],
    ["contradiction", "partner_network: sources disagree (2 values)", "Partner network size"],
    ["no_usable_person", "Ownership unclear and no eligible contacts", "Ownership unclear and no eligible contacts"],
  ] as const)("%s: %s", (type, reason, want) => expect(reasonCategory(type, reason)).toBe(want));

  it("groups emails and replies by type alone", () => {
    expect(reasonCategory("draft_approval", "Email ready for approval")).toBeNull();
    expect(reasonCategory("needs_human_reply", "Unclear reply")).toBeNull();
  });
});

describe("groupByReason", () => {
  const item = (id: string, type: Parameters<typeof reasonCategory>[0], reason: string) => ({ id, type, reason });
  const demo = [
    ...Array.from({ length: 9 }, (_, i) => item(`c${i}`, "proposed_rejection", `Outside target countries (AE; must be IN)`)),
    item("e1", "draft_approval", "Email ready for approval"),
    ...Array.from({ length: 5 }, (_, i) => item(`s${i}`, "proposed_rejection", `Too small (${40 + i} employees; must be more than 199)`)),
    ...Array.from({ length: 3 }, (_, i) => item(`a${i}`, "possible_blocker", "Possible blocker: Acquired, reported by one source only, needs a person to check")),
    item("k1", "proposed_rejection", "Competitor"),
    item("e2", "draft_approval", "Refreshed after new research"),
    item("p1", "identity_conflict", "Arnab: Email unknown; No lawful basis for region"),
    item("p2", "identity_conflict", "Ashok: Email unknown; No lawful basis for region"),
  ];

  it("puts same-type, same-reason items together, in queue order, with their counts", () => {
    const g = groupByReason(demo);
    expect(g.map((x) => [x.reason, x.items.length])).toEqual([
      ["Outside target countries", 9], [null, 2], ["Too small", 5], ["Acquired", 3], ["Competitor", 1], ["Email unknown; No lawful basis for region", 2],
    ]);
    expect(g[1].items.map((x) => x.id)).toEqual(["e1", "e2"]);
  });

  it("offers group decisions only for rule-outs and right-person checks of two or more", () => {
    const g = groupByReason(demo);
    expect(g[0].actions.map((a) => a.label)).toEqual(["Rule out all 9", "Keep all 9"]);
    expect(g[1].actions).toEqual([]); // emails stay one at a time
    expect(g[4].actions).toEqual([]); // one item: decided in the pane
    expect(g[5].actions.map((a) => a.label)).toEqual(["Remove all", "Keep all"]);
    expect(groupActions("contradiction", 5)).toEqual([]);
    expect(groupActions("needs_human_reply", 5)).toEqual([]);
  });

  it("keys match the per-item keys: R rules out or removes, A keeps", () => {
    expect(groupActions("proposed_rejection", 3).map((a) => [a.decision, a.key])).toEqual([["reject", "r"], ["keep", "a"]]);
    expect(groupActions("identity_conflict", 3).map((a) => [a.decision, a.key])).toEqual([["drop", "r"], ["confirm", "a"]]);
  });

  it("applies a decision only to its own kind of item", () => {
    expect(decisionFits("reject", "possible_blocker")).toBe(true);
    expect(decisionFits("reject", "draft_approval")).toBe(false);
    expect(decisionFits("drop", "identity_conflict")).toBe(true);
    expect(decisionFits("keep", "identity_conflict")).toBe(false);
  });
});

describe("batch wording", () => {
  it("names what was held and what happened", () => {
    expect(batchLabel("reject", 9)).toBe("9 companies ruled out");
    expect(batchLabel("keep", 1)).toBe("1 company kept");
    expect(batchLabel("drop", 2)).toBe("2 people removed");
    expect(batchResult("reject", { done: 8, skipped: 1, deciders: ["Maya Chen"], failed: 0 })).toBe("8 ruled out, 1 already decided by Maya Chen");
    expect(batchResult("reject", { done: 5, skipped: 3, deciders: ["A", "B", "C"], failed: 0 })).toBe("5 ruled out, 3 already decided by A and B and others");
    expect(batchResult("confirm", { done: 2, skipped: 1, deciders: [], failed: 1 })).toBe("2 kept, 1 already decided, 1 couldn't be decided");
  });
});

describe("a big group needs a second click", () => {
  it("asks to confirm only over 10", () => {
    expect(needsConfirm(10)).toBe(false);
    expect(needsConfirm(11)).toBe(true);
  });
});
