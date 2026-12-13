// One period for the Insights pages (Program overview, What's working): ?period=7|30|90|all.
// Widgets that can't follow it say so on the page ("now", "all time").

export const PERIODS = [
  { key: "7", label: "7 days", days: 7 },
  { key: "30", label: "30 days", days: 30 },
  { key: "90", label: "90 days", days: 90 },
  { key: "all", label: "All time", days: null },
] as const;

export type Period = { key: string; label: string; days: number | null; since: Date | null; words: string };

/** The chosen period (default: last 30 days). `since` is null for all time. */
export function parsePeriod(raw: string | undefined, now = Date.now()): Period {
  const p = PERIODS.find((x) => x.key === raw) ?? PERIODS[1];
  return {
    key: p.key,
    label: p.label,
    days: p.days,
    since: p.days == null ? null : new Date(now - p.days * 86_400_000),
    words: p.days == null ? "all time" : `the last ${p.days} days`,
  };
}

/** A Prisma date filter for the period, or {} for all time. */
export const inPeriod = (p: Period) => (p.since ? { gte: p.since } : undefined);
