// One list of company stage names, used on every screen (Companies, the record, Home, Program
// overview, Hand-offs, Signals, Vega). Display only: worked out from what is stored (the buying
// stage, the pipeline step and the outreach pause), which does not change.
//
// Nine stages in order, plus three side states that can happen at any point:
//   New · Qualified · Researched · Ready to contact · Contacted · Engaged · Sales-ready · Opportunity · Customer
//   Paused · Watching · Ruled out
// The 13 pipeline steps describe the machine, not the company; they stay on Behind the scenes.
import type { Prisma } from "@prisma/client";

export const PROGRESS = ["new", "qualified", "researched", "ready", "contacted", "engaged", "sales_ready", "opportunity", "customer"] as const;
export const SIDE = ["paused", "watching", "ruled_out"] as const;
export const COMPANY_STAGES = [...PROGRESS, ...SIDE] as const;
export type CompanyStage = (typeof COMPANY_STAGES)[number];

export const STAGE_NAME: Record<CompanyStage, string> = {
  new: "New", qualified: "Qualified", researched: "Researched", ready: "Ready to contact", contacted: "Contacted",
  engaged: "Engaged", sales_ready: "Sales-ready", opportunity: "Opportunity", customer: "Customer",
  paused: "Paused", watching: "Watching", ruled_out: "Ruled out",
};

/** Text colour for the stage badge: quiet early on, jade as a company moves, olive and rose for side states. */
export const STAGE_TONE: Record<CompanyStage, string> = {
  new: "var(--muted)", qualified: "var(--text-2)", researched: "var(--text-2)", ready: "var(--jade-3)", contacted: "var(--jade-3)",
  engaged: "var(--jade-2)", sales_ready: "var(--jade-2)", opportunity: "var(--success)", customer: "var(--success)",
  paused: "var(--olive-ink)", watching: "var(--olive-ink)", ruled_out: "var(--rose-ink)",
};

export const isSide = (s: CompanyStage) => (SIDE as readonly string[]).includes(s);
export const isCompanyStage = (s: string | undefined | null): s is CompanyStage => !!s && (COMPANY_STAGES as readonly string[]).includes(s);

// Pipeline steps (the last one completed): 4 = fit and identity done, 7 = facts checked,
// 10 = ready to email, 12 = in outreach, 13 = handed to sales.
const QUALIFIED = 4, RESEARCHED = 7, READY = 10, CONTACTED = 12, SALES = 13;
/** Buying stages that say nothing yet about progress: progress comes from the pipeline step. */
const EARLY = ["UNAWARE", "RECYCLED"] as const;

export type StageInput = { stage: string; pipelineStage: number | null; outreachPausedUntil: Date | string | null };

/** The company's stage, as shown everywhere. */
export function companyStage(a: StageInput, now: Date = new Date()): CompanyStage {
  const step = a.pipelineStage ?? 0;
  if (a.stage === "DISQUALIFIED") return "ruled_out";
  if (a.stage === "WATCH") return "watching";
  if (a.outreachPausedUntil && new Date(a.outreachPausedUntil) > now) return "paused";
  if (a.stage === "CUSTOMER") return "customer";
  if (a.stage === "OPPORTUNITY") return "opportunity";
  if (a.stage === "MQA" || step >= SALES) return "sales_ready";
  if (a.stage === "ENGAGED") return "engaged";
  if (a.stage === "AWARE" || step >= CONTACTED) return "contacted";
  if (step >= READY) return "ready";
  if (step >= RESEARCHED) return "researched";
  if (step >= QUALIFIED) return "qualified";
  return "new";
}

/** How far the company has got among the nine stages, setting a side state aside (for the progress bar). */
export function progressStage(a: StageInput, now: Date = new Date()): (typeof PROGRESS)[number] {
  const s = companyStage({ ...a, stage: a.stage === "DISQUALIFIED" || a.stage === "WATCH" ? "UNAWARE" : a.stage, outreachPausedUntil: null }, now);
  return s as (typeof PROGRESS)[number];
}

/** The side state the company is in, if any (Paused, Watching or Ruled out). */
export function sideState(a: StageInput, now: Date = new Date()): (typeof SIDE)[number] | null {
  const s = companyStage(a, now);
  return isSide(s) ? (s as (typeof SIDE)[number]) : null;
}

/** For the progress bar: why the company has stopped where it is, or null when it is moving. */
export function stoppedWhy(a: StageInput & { pipelineStatus?: string | null; disqualifyReason?: string | null; outreachPauseReason?: string | null }, now: Date = new Date()): string | null {
  const side = sideState(a, now);
  if (side === "ruled_out") return `Ruled out${a.disqualifyReason ? `: ${a.disqualifyReason}` : ""}`;
  if (side === "paused") return `Paused${a.outreachPauseReason ? `: ${a.outreachPauseReason}` : ""}`;
  if (side === "watching") return "Watching: waiting for a better moment";
  return a.pipelineStatus === "blocked" ? "Stopped at a check" : null;
}

/** The same rule as a database filter, so the Companies list filters and counts by the words it shows. */
export function stageWhere(s: CompanyStage, now: Date = new Date()): Prisma.AccountWhereInput {
  const notSide: Prisma.AccountWhereInput = { stage: { notIn: ["DISQUALIFIED", "WATCH"] }, OR: [{ outreachPausedUntil: null }, { outreachPausedUntil: { lte: now } }] };
  const early = (gte: number, lt?: number): Prisma.AccountWhereInput => ({ stage: { in: [...EARLY] }, pipelineStage: { gte, ...(lt !== undefined ? { lt } : {}) } });
  const and = (w: Prisma.AccountWhereInput): Prisma.AccountWhereInput => ({ AND: [notSide, w] });
  switch (s) {
    case "ruled_out": return { stage: "DISQUALIFIED" };
    case "watching": return { stage: "WATCH" };
    case "paused": return { stage: { notIn: ["DISQUALIFIED", "WATCH"] }, outreachPausedUntil: { gt: now } };
    case "customer": return and({ stage: "CUSTOMER" });
    case "opportunity": return and({ stage: "OPPORTUNITY" });
    case "sales_ready": return and({ OR: [{ stage: "MQA" }, { stage: { in: ["UNAWARE", "RECYCLED", "AWARE", "ENGAGED"] }, pipelineStage: { gte: SALES } }] });
    case "engaged": return and({ stage: "ENGAGED", pipelineStage: { lt: SALES } });
    case "contacted": return and({ OR: [{ stage: "AWARE", pipelineStage: { lt: SALES } }, early(CONTACTED, SALES)] });
    case "ready": return and(early(READY, CONTACTED));
    case "researched": return and(early(RESEARCHED, READY));
    case "qualified": return and(early(QUALIFIED, RESEARCHED));
    case "new": return and(early(-1_000_000, QUALIFIED));
  }
}

/**
 * Old Companies links used the stored buying stage (?stage=AWARE). They keep working: most map to
 * one of the new stages; "Unaware" and "Recycled" span several, so they keep filtering by the
 * stored value, under a name that says what they are.
 */
export const LEGACY_STAGES = ["UNAWARE", "AWARE", "ENGAGED", "MQA", "OPPORTUNITY", "CUSTOMER", "WATCH", "DISQUALIFIED", "RECYCLED"] as const;
export type LegacyStage = (typeof LEGACY_STAGES)[number];
export const LEGACY_TO_STAGE: Record<LegacyStage, CompanyStage | null> = {
  UNAWARE: null, RECYCLED: null, AWARE: "contacted", ENGAGED: "engaged", MQA: "sales_ready",
  OPPORTUNITY: "opportunity", CUSTOMER: "customer", WATCH: "watching", DISQUALIFIED: "ruled_out",
};
export const LEGACY_NAME: Partial<Record<LegacyStage, string>> = { UNAWARE: "Not contacted yet", RECYCLED: "Back in research" };
export const isLegacyStage = (s: string | undefined | null): s is LegacyStage => !!s && (LEGACY_STAGES as readonly string[]).includes(s);

/** The Companies filter for a ?stage= value, new or old; undefined when it isn't one. */
export function stageFilter(v: string | undefined | null, now: Date = new Date()): Prisma.AccountWhereInput | undefined {
  if (isCompanyStage(v)) return stageWhere(v, now);
  if (!isLegacyStage(v)) return undefined;
  const mapped = LEGACY_TO_STAGE[v];
  return mapped ? stageWhere(mapped, now) : { stage: v };
}

/** What the stage picker shows for a ?stage= value: the new stage it means, or the old value itself. */
export function stagePickValue(v: string | undefined | null): string {
  if (!v) return "";
  if (isLegacyStage(v)) return LEGACY_TO_STAGE[v] ?? v;
  return v;
}
