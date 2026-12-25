// Claim labels on Approvals: a claim only counts as matching when its words are in the saved quote.
import { describe, expect, it } from "vitest";
import { claimMatches, compareClaim, factStatusWord, matchClaim, normalizeForMatch, noSourceText, rewordedNote, rewordedText } from "@/lib/outreach/claim-match";

const QUOTE = "SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year.";

describe("matchClaim (strict)", () => {
  it("matches the exact quote", () => {
    expect(matchClaim(QUOTE, [QUOTE])).toBe("matches");
  });

  it("matches when the quote is longer than the claim", () => {
    expect(matchClaim("plans to add 3,000 distributors and retailers", [`Reports say ${QUOTE} The CEO confirmed it.`])).toBe("matches");
  });

  it("is reworded when the claim adds words to the quote (the demo case)", () => {
    expect(matchClaim("SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year, which is the same moment.", [QUOTE])).toBe("reworded");
  });

  it("treats 3,000 and 3000 as the same number, both ways", () => {
    expect(matchClaim("SwiftMove Logistics plans to add 3000 distributors", [QUOTE])).toBe("matches");
    expect(matchClaim("plans to spend more than ₹30,000 crore", ["ONGC plans to spend more than ₹30000 crore this year"])).toBe("matches");
    expect(matchClaim("a target of 1,00,000 outlets", ["It has a target of 100000 outlets."])).toBe("matches");
  });

  it("treats curly and straight quotes as the same", () => {
    expect(matchClaim("Zepto’s dark-store network has more than tripled", ["Zepto's dark-store network has more than tripled in two years."])).toBe("matches");
    expect(matchClaim('the CEO called it "a reset year"', ["In March the CEO called it “a reset year” for the group."])).toBe("matches");
  });

  it("is no_source when there is no linked fact or no quote", () => {
    expect(matchClaim(QUOTE, [])).toBe("no_source");
    expect(matchClaim(QUOTE, [null, undefined, "", "   "])).toBe("no_source");
  });

  it("ignores case, extra spaces and trailing punctuation, nothing else", () => {
    expect(matchClaim("  swiftmove   LOGISTICS plans to add 3,000 distributors!  ", [QUOTE])).toBe("matches");
    // A comma inside the sentence is not trailing punctuation: strict means reworded.
    expect(matchClaim("SwiftMove Logistics, plans to add 3,000 distributors", [QUOTE])).toBe("reworded");
    // Words left out of the middle: reworded.
    expect(matchClaim("ONGC plans to spend ₹30,000 crore", ["ONGC plans to spend more than ₹30,000 crore"])).toBe("reworded");
  });

  it("matches when the claim is in either of two quotes", () => {
    expect(matchClaim("opened a new plant in Pune", ["It hired 200 people.", "The company opened a new plant in Pune in May."])).toBe("matches");
  });

  it("never matches an empty claim", () => {
    expect(matchClaim("", [QUOTE])).toBe("reworded");
    expect(matchClaim(" . ", [QUOTE])).toBe("reworded");
  });

  it("normalises as specified", () => {
    expect(normalizeForMatch("  “Plans”  to add 3,000\n stores…  ")).toBe('"plans" to add 3000 stores');
  });
});

describe("claimMatches", () => {
  it("counts reworded and no-source claims across a draft", () => {
    const quotes: Record<string, string> = { f1: QUOTE };
    const r = claimMatches(
      [
        { text: QUOTE, factIds: ["f1"] },
        { text: `${QUOTE.slice(0, -1)}, which is the same moment.`, factIds: ["f1"] },
        { text: "It raised money.", factIds: [] },
        { text: "It raised money.", factIds: ["gone"] },
      ],
      (id) => quotes[id],
    );
    expect(r.results).toEqual(["matches", "reworded", "no_source", "no_source"]);
    expect(r).toMatchObject({ reworded: 1, noSource: 2 });
  });
});

describe("compareClaim", () => {
  const added = (c: ReturnType<typeof compareClaim>) => c!.parts.filter((p) => p.added).map((p) => p.text);

  it("underlines the words the quote doesn't have", () => {
    const c = compareClaim("SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year, which is the same moment.", [QUOTE]);
    expect(c!.quote).toBe(QUOTE);
    expect(added(c)).toEqual(["which is the same moment."]);
    expect(c!.onlyLeftOut).toBe(false);
    expect(c!.parts.map((p) => p.text).join("")).toBe("SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year, which is the same moment.");
  });

  it("underlines a single changed word", () => {
    const c = compareClaim("ONGC plans to spend more than ₹30,000 crore on capital expenditure this year as you expand across the energy value chain.", [
      "ONGC plans to spend more than ₹30,000 crore on capital expenditure this year as India's largest oil and gas producer looks to lift production and expand across the energy value chain.",
    ]);
    expect(added(c)).toEqual(["you"]);
  });

  it("says so when words were only left out", () => {
    const c = compareClaim("ONGC plans to spend ₹30,000 crore", ["ONGC plans to spend more than ₹30,000 crore"]);
    expect(added(c)).toEqual([]);
    expect(c!.onlyLeftOut).toBe(true);
  });

  it("compares with the closest of several quotes", () => {
    const c = compareClaim("The company opened a big new plant in Pune", ["It hired 200 people.", "The company opened a new plant in Pune in May."]);
    expect(c!.quote).toBe("The company opened a new plant in Pune in May.");
    expect(added(c)).toEqual(["big"]);
  });

  it("is null without a quote", () => {
    expect(compareClaim(QUOTE, [null, ""])).toBeNull();
  });
});

describe("words shown to the reviewer", () => {
  it("uses the glossary's four words for fact status", () => {
    expect(["verified", "probable", "unknown", "conflicting", "invalid", "stale"].map(factStatusWord)).toEqual(["Confirmed", "Unconfirmed", "Unconfirmed", "Disputed", "Disputed", "Out of date"]);
  });

  it("pluralises the approve messages", () => {
    expect(rewordedText(1)).toBe("1 claim is worded differently from its source");
    expect(rewordedText(2)).toBe("2 claims are worded differently from their sources");
    expect(noSourceText(1)).toBe("1 claim has no source");
    expect(noSourceText(3)).toBe("3 claims have no source");
    expect(rewordedNote(1)).toBe("Approved with 1 reworded claim");
    expect(rewordedNote(2)).toBe("Approved with 2 reworded claims");
  });
});
