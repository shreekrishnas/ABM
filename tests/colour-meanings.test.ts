// Fix 7: each colour means one thing. Hot intent is the act colour, never danger; a fact's status is
// one of four icon-plus-word marks; cards have a visible edge.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EVIDENCE_WORD, evidenceState, sourceWord } from "@/lib/evidence-status";

const css = ["src/app/design.css", "src/app/globals.css", "src/app/ab.css"].map((f) => readFileSync(f, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = (sel: RegExp) => [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((m) => sel.test(m[1].trim())).map((m) => `${m[1].trim()} { ${m[2].trim()} }`);
const tokens = css.match(/:root[^{]*\{[^}]*\}/)?.[0] ?? "";

describe("a fact's status in four marks", () => {
  it("maps every stored status to one of Confirmed, Unconfirmed, Disputed, Out of date", () => {
    const map = Object.fromEntries(["verified", "probable", "unknown", "conflicting", "invalid", "stale"].map((s) => [s, EVIDENCE_WORD[evidenceState(s)]]));
    expect(map).toEqual({ verified: "Confirmed", probable: "Unconfirmed", unknown: "Unconfirmed", conflicting: "Disputed", invalid: "Disputed", stale: "Out of date" });
    expect(EVIDENCE_WORD[evidenceState(null)]).toBe("Unconfirmed");
    expect(EVIDENCE_WORD[evidenceState("something new")]).toBe("Unconfirmed");
  });
  it("reads lookalike evidence's yes/no", () => {
    expect(evidenceState(true)).toBe("confirmed");
    expect(evidenceState(false)).toBe("unconfirmed");
  });
  it("words a source type for the source line instead of a badge", () => {
    expect(sourceWord("official")).toBe("company site");
    expect(sourceWord("press")).toBe("press release");
    expect(sourceWord("some_new_kind")).toBe("some new kind");
    expect(sourceWord(null)).toBe("");
  });
  it("the marks have no background, and each state has its own colour", () => {
    const st = rules(/\.ev-st(\.|\s*$|\s*,)/).join("\n");
    expect(st).not.toMatch(/background/);
    expect(st).toMatch(/\.ev-st\.confirmed \{ color: var\(--jade-2\)/);
    expect(st).toMatch(/\.ev-st\.unconfirmed \{ color: var\(--olive-ink\)/);
    expect(st).toMatch(/\.ev-st\.disputed \{ color: var\(--rose-ink\)/);
    expect(st).toMatch(/\.ev-st\.out_of_date \{ color: var\(--muted\)/);
  });
});

describe("hot intent is the act colour, never danger", () => {
  it("the intent tokens: hot green, warm olive, quiet grey", () => {
    expect(tokens).toMatch(/--intent-hot: var\(--pill\)/);
    expect(tokens).toMatch(/--intent-warm: var\(--olive-ink\)/);
    expect(tokens).toMatch(/--intent-cold: var\(--muted\)/);
  });
  it("no rule styling hot intent uses rose or danger", () => {
    const hot = rules(/(^|[\s,])\.(intent|dir-intent|lk-ready|ch-v|ch-ring|rc-sv)\.hot\b/);
    expect(hot.length).toBeGreaterThanOrEqual(6);
    for (const r of hot) expect(r, r).not.toMatch(/rose|danger/);
  });
  it("things that are real problems keep the danger colour instead of borrowing intent", () => {
    expect(rules(/\.flow-stepper li\.stopped \.dot/).join("")).toMatch(/var\(--danger\)/);
  });
});

describe("v7: sections are flat, divided by hairlines", () => {
  const v7 = readFileSync("src/app/v7.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("inside the app frame, cards lose their box (no border, shadow or fill) and the table box is open", () => {
    expect(v7).toMatch(/\.sh-body :is\(\.glass-card,\.glass-card-static,[^)]*\)\{border:0;border-radius:0;box-shadow:none;background:transparent/);
    expect(rules(/^\.k-table-wrap$/).join("")).toMatch(/border: 0/);
  });
  it("neighbouring sections are separated by a hairline, and table rows by the row line", () => {
    expect(v7).toMatch(/\+:is\(\.glass-card-static,[^)]*\)\{padding-top:24px;border-top:1px solid var\(--border\)\}/);
    expect(rules(/^table\.data td, \.dir-table td/).join("")).toMatch(/border-bottom: 1px solid var\(--border\)/);
  });
});
