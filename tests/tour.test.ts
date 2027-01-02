// The Get started walkthrough: each step's route in the menu (wide, narrow and phone menus), and
// the pop-ups' wording for an account being set up and one that already is.
import { describe, expect, it } from "vitest";
import { STOPS, endCopy, firstStop, menuPath, menuTarget, nextStop, pageCopy, readTour, welcomeCopy, type TourFacts } from "@/lib/tour";
import { SECTIONS, shown } from "@/lib/nav";

const none = { brain: false, companies: false, research: false, email: false };
const all = { brain: true, companies: true, research: true, email: true };
const fresh: TourFacts = { name: "Fresh account", done: none, companies: 0, researched: 0, approved: 0, waiting: 0 };
const setUp: TourFacts = { name: "Sample client", done: all, companies: 50, researched: 33, approved: 15, waiting: 4 };

describe("where each step lives in the menu", () => {
  it("points at pages the menu really lists, under the module it names", () => {
    for (const key of ["brain", "companies", "research", "email"] as const) {
      for (const wide of [true, false]) {
        const t = menuTarget(key, wide);
        const section = t.section ? SECTIONS.find((s) => s.key === t.section) : SECTIONS.find((s) => s.items.some((p) => p.href === t.item));
        expect(section, `${key} ${wide ? "wide" : "narrow"}`).toBeDefined();
        // Listed for everyone (not Super Admin only, not an extra).
        expect(shown(section!.items, false, undefined, { can: false, on: false }).some((p) => p.href === t.item), `${key} is listed`).toBe(true);
        expect(STOPS[key].href).toBe(t.item);
      }
    }
  });

  it("Account Brain is under Admin; Approvals is in the wide menu, under Engage in the narrow one", () => {
    expect(menuTarget("brain", true)).toMatchObject({ section: "admin", item: "/brain", tag: "The Account Brain is in here" });
    expect(menuPath("brain", true).map((c) => c.label)).toEqual(["Admin", "Account Brain"]);
    expect(menuTarget("email", true)).toEqual({ item: "/review", tag: "Emails wait for approval here" });
    expect(menuTarget("email", false)).toMatchObject({ section: "engage", item: "/review" });
    expect(menuPath("email", false).map((c) => c.label)).toEqual(["Engage", "Approvals"]);
    expect(menuPath("companies", false)[0].label, "the narrow menu's name for Prospecting").toBe("Discover");
  });

  it("goes through the steps in order, starting at the first one not done", () => {
    expect([nextStop("brain"), nextStop("companies"), nextStop("research"), nextStop("email")]).toEqual(["companies", "research", "email", null]);
    expect(firstStop(none)).toBe("brain");
    expect(firstStop({ ...none, brain: true })).toBe("companies");
    expect(firstStop(all), "a set-up account tours from the start").toBe("brain");
  });
});

describe("what the pop-ups say", () => {
  it("welcome: the four steps and the first one, for a new account", () => {
    const w = welcomeCopy(fresh);
    expect(w.title).toBe("Welcome to ABM Intelligence");
    expect(w.lead).toContain("Fresh account finds the companies worth reaching");
    expect(w.first).toBe("First, the Account Brain: it tells the app what Fresh account sells and who it targets.");
    expect(w.start).toBe("brain");
  });

  it("welcome: what is already there, for a set-up account", () => {
    const w = welcomeCopy(setUp);
    expect(w.title).toBe("Welcome to Sample client");
    expect(w.lead).toBe("Everything is already set up: the Account Brain is filled in, 50 companies are added, 33 researched and 4 emails wait for approval. Here's a one-minute tour of where things are.");
  });

  it("the Account Brain: what it is, and what to do or that it's done", () => {
    const p = pageCopy("brain", fresh);
    expect(p.title).toBe("This is the Account Brain");
    expect(p.paras[0]).toContain("Research uses it to choose and score companies");
    expect(p.paras[1]).toContain("Fill or Suggest drafts a section");
    expect([p.stay, p.next]).toEqual(["Start filling it in", "Next: Companies"]);
    expect(pageCopy("brain", setUp).paras[1]).toBe("It's already filled in. Change any section here and save.");
  });

  it("the other pages, done and not done; the last one finishes", () => {
    expect(pageCopy("companies", setUp).paras[1]).toBe("50 companies have been added so far. Add more any time, the same ways.");
    expect(pageCopy("research", setUp).paras[0]).toMatch(/^33 companies are researched\./);
    expect(pageCopy("email", setUp).paras[1]).toBe("15 emails approved so far; 4 more are waiting.");
    expect(pageCopy("email", fresh).next).toBe("Finish");
    expect(endCopy(fresh).text).toContain("Each step ticks on the Get started card");
  });
});

describe("the walkthrough kept in the browser", () => {
  it("reads back what was stored, and nothing from anything else", () => {
    const t = { v: 1, client: "manch", at: "companies", stage: "paused", ...fresh };
    expect(readTour(JSON.stringify(t))).toEqual(t);
    expect(readTour(null)).toBeNull();
    expect(readTour("not json")).toBeNull();
    expect(readTour(JSON.stringify({ ...t, at: "nowhere" }))).toBeNull();
    expect(readTour(JSON.stringify({ ...t, stage: "flying" }))).toBeNull();
    expect(readTour(JSON.stringify({ ...t, v: 2 }))).toBeNull();
  });
});
