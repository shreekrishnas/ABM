// One list of company stage names (Fix 9): every stored combination gets one name, the
// Companies filter selects exactly the companies the badge names, old links still work, and the
// People board puts every person stage in exactly one of its five columns.
import { describe, expect, it } from "vitest";
import { BuyingStage, JourneyStage, type Prisma } from "@prisma/client";
import {
  COMPANY_STAGES, LEGACY_STAGES, LEGACY_TO_STAGE, PROGRESS, SIDE, STAGE_NAME, companyStage, progressStage,
  stageFilter, stagePickValue, stageWhere, stoppedWhy, type CompanyStage, type StageInput,
} from "@/lib/company-stage";
import { LANES, laneById } from "@/app/people/journey-board";

const NOW = new Date("2026-12-29T12:00:00Z");
const LATER = new Date("2027-01-05T00:00:00Z");
const EARLIER = new Date("2026-12-01T00:00:00Z");

// Every stored value the badge can meet: each buying stage, each pipeline step, paused or not.
const ALL: StageInput[] = Object.values(BuyingStage).flatMap((stage) =>
  Array.from({ length: 14 }, (_, step) => step).flatMap((pipelineStage) =>
    [null, LATER, EARLIER].map((outreachPausedUntil) => ({ stage, pipelineStage, outreachPausedUntil }))));

/** Evaluates the small part of a Prisma filter that stageWhere uses, against one company. */
function matches(w: Prisma.AccountWhereInput, a: StageInput): boolean {
  const field = (v: unknown, cond: unknown): boolean => {
    if (cond === null) return v === null;
    if (typeof cond !== "object" || cond instanceof Date) return v === cond;
    const c = cond as Record<string, unknown>;
    return Object.entries(c).every(([op, x]) => {
      if (op === "in") return (x as unknown[]).includes(v);
      if (op === "notIn") return !(x as unknown[]).includes(v);
      if (v === null || v === undefined) return false;
      const n = v instanceof Date ? v.getTime() : (v as number), m = x instanceof Date ? x.getTime() : (x as number);
      if (op === "gte") return n >= m;
      if (op === "gt") return n > m;
      if (op === "lt") return n < m;
      if (op === "lte") return n <= m;
      throw new Error(`unhandled ${op}`);
    });
  };
  return Object.entries(w).every(([k, v]) => {
    if (k === "AND") return (v as Prisma.AccountWhereInput[]).every((x) => matches(x, a));
    if (k === "OR") return (v as Prisma.AccountWhereInput[]).some((x) => matches(x, a));
    return field((a as Record<string, unknown>)[k] ?? null, v);
  });
}

describe("one list of company stages", () => {
  it("has nine stages and three side states, each with one name", () => {
    expect(PROGRESS.map((s) => STAGE_NAME[s])).toEqual(["New", "Qualified", "Researched", "Ready to contact", "Contacted", "Engaged", "Sales-ready", "Opportunity", "Customer"]);
    expect(SIDE.map((s) => STAGE_NAME[s])).toEqual(["Paused", "Watching", "Ruled out"]);
    expect(new Set(Object.values(STAGE_NAME)).size).toBe(12);
  });

  it("gives every stored combination one of the twelve, and never the old words", () => {
    for (const a of ALL) {
      const s = companyStage(a, NOW);
      expect(COMPANY_STAGES).toContain(s);
      expect(["Unaware", "Aware", "Mqa", "Watch", "Disqualified", "Recycled"]).not.toContain(STAGE_NAME[s]);
    }
  });

  it("maps the stored values as agreed", () => {
    const at = (stage: string, pipelineStage = 0, outreachPausedUntil: Date | null = null) => companyStage({ stage, pipelineStage, outreachPausedUntil }, NOW);
    expect([at("UNAWARE", 0), at("UNAWARE", 4), at("UNAWARE", 7), at("UNAWARE", 10), at("UNAWARE", 12), at("UNAWARE", 13)]).toEqual(["new", "qualified", "researched", "ready", "contacted", "sales_ready"]);
    expect([at("AWARE", 9), at("ENGAGED", 12), at("MQA", 5), at("OPPORTUNITY"), at("CUSTOMER")]).toEqual(["contacted", "engaged", "sales_ready", "opportunity", "customer"]);
    expect(at("RECYCLED", 10)).toBe("ready"); // back in research: shown by how far it has got
    expect([at("WATCH", 12), at("DISQUALIFIED", 13)]).toEqual(["watching", "ruled_out"]);
    expect(at("ENGAGED", 12, LATER)).toBe("paused");
    expect(at("ENGAGED", 12, EARLIER)).toBe("engaged"); // a pause that has ended
    expect(at("DISQUALIFIED", 0, LATER)).toBe("ruled_out"); // ruled out wins over paused
  });

  it("the Companies filter for each stage selects exactly the companies the badge gives that name", () => {
    for (const a of ALL) {
      const shown = companyStage(a, NOW);
      const hits = COMPANY_STAGES.filter((s) => matches(stageWhere(s, NOW), a));
      expect(hits, JSON.stringify(a)).toEqual([shown]);
    }
  });

  it("the progress bar sets side states aside and shows how far the company got", () => {
    expect(progressStage({ stage: "DISQUALIFIED", pipelineStage: 7, outreachPausedUntil: null }, NOW)).toBe("researched");
    expect(progressStage({ stage: "ENGAGED", pipelineStage: 12, outreachPausedUntil: LATER }, NOW)).toBe("engaged");
    expect(stoppedWhy({ stage: "DISQUALIFIED", pipelineStage: 7, outreachPausedUntil: null, disqualifyReason: "Outside the targeting rule" }, NOW)).toBe("Ruled out: Outside the targeting rule");
    expect(stoppedWhy({ stage: "UNAWARE", pipelineStage: 9, outreachPausedUntil: null, pipelineStatus: "blocked" }, NOW)).toBe("Stopped at a check");
    expect(stoppedWhy({ stage: "UNAWARE", pipelineStage: 9, outreachPausedUntil: null, pipelineStatus: "done" }, NOW)).toBeNull();
  });

  it("old links that used stored values keep working", () => {
    for (const v of LEGACY_STAGES) expect(stageFilter(v, NOW)).toBeDefined();
    expect(stageFilter("AWARE", NOW)).toEqual(stageWhere("contacted", NOW));
    expect(stageFilter("UNAWARE", NOW)).toEqual({ stage: "UNAWARE" });
    expect(stageFilter("nonsense", NOW)).toBeUndefined();
    expect([stagePickValue("MQA"), stagePickValue("RECYCLED"), stagePickValue("ready"), stagePickValue(undefined)]).toEqual(["sales_ready", "RECYCLED", "ready", ""]);
    for (const [k, v] of Object.entries(LEGACY_TO_STAGE)) if (v) expect(COMPANY_STAGES).toContain(v as CompanyStage), expect(k).toMatch(/^[A-Z]+$/);
  });
});

describe("People board", () => {
  it("has five columns and every person stage is in exactly one", () => {
    expect(LANES.map((l) => l.title)).toEqual(["To contact", "Invited", "Talking", "Meeting", "Closed"]);
    for (const s of Object.values(JourneyStage)) expect(LANES.filter((l) => l.stages.includes(s)).map((l) => l.id), s).toHaveLength(1);
  });

  it("old column links open the column those people are in now", () => {
    expect([laneById("connected")?.id, laneById("interested")?.id, laneById("won")?.id, laneById("parked")?.id, laneById("talking")?.id, laneById(undefined)]).toEqual(["invited", "talking", "meeting", "closed", "talking", undefined]);
  });
});
