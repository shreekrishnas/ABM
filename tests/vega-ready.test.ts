// Vega says up front when it can't answer, words failures plainly, and counts while it waits.
import { describe, expect, it } from "vitest";
import { RETRY_TEXT, THIS_WEEK_STILL_WORKS, vegaFailure, vegaReadiness, waitWords } from "@/lib/agent/vega-ready";

describe("whether Vega can answer", () => {
  it("is ready when AI is set up and not paused", () => {
    expect(vegaReadiness({ hasKey: true, paused: false })).toEqual({ ready: true, message: null });
  });
  it("says AI is paused, and pause wins over a missing key", () => {
    for (const hasKey of [true, false]) {
      const r = vegaReadiness({ hasKey, paused: true });
      expect(r.ready).toBe(false);
      expect(r).toMatchObject({ reason: "paused", message: "AI is paused, so Vega can't answer questions right now." });
    }
  });
  it("says AI isn't set up when there is no key", () => {
    expect(vegaReadiness({ hasKey: false, paused: false })).toMatchObject({ ready: false, reason: "no_key", message: "AI isn't set up, so Vega can't answer questions right now." });
  });
  it("points to the free answer that still works", () => {
    expect(THIS_WEEK_STILL_WORKS).toMatch(/^This week still works/);
    expect(THIS_WEEK_STILL_WORKS).toMatch(/free/);
  });
});

describe("a failed answer", () => {
  it("AI being off is not worth retrying", () => {
    for (const m of ["AI features are not available right now.", "AI is paused by a Super Admin (Team & Access › System health). Resume it to continue.", "Vega is not available right now.", "OPENROUTER_API_KEY missing", "402 Payment Required", "insufficient credits"]) {
      expect(vegaFailure(m), m).toEqual({ text: "Vega is not available right now.", retry: false, aiOff: true });
    }
  });
  it("anything else offers Try again", () => {
    for (const m of ["OpenRouter timed out after 60000 ms", "Unexpected token in JSON", "fetch failed"]) {
      expect(vegaFailure(m), m).toEqual({ text: RETRY_TEXT, retry: true, aiOff: false });
    }
    expect(RETRY_TEXT).toMatch(/try again\.$/);
  });
});

describe("the wait line", () => {
  it("counts whole seconds and says how long answers usually take", () => {
    expect(waitWords(0)).toBe("Looking it up… 0 s · usually about 20 seconds");
    expect(waitWords(12.8)).toBe("Looking it up… 12 s · usually about 20 seconds");
    expect(waitWords(-3)).toBe("Looking it up… 0 s · usually about 20 seconds");
  });
  it("says so when it is taking longer than usual", () => {
    expect(waitWords(39.9)).toMatch(/^Looking it up… 39 s/);
    expect(waitWords(40)).toBe("Still looking… 40 s · taking longer than usual");
  });
});
