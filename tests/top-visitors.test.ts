// "Top 5 this week" on the website visitors page: buying-page visits and repeat visits rank first;
// customers and visits older than a week are left out.
import { describe, expect, it } from "vitest";
import { rankTopVisitors } from "@/lib/web/top-visitors";

const NOW = new Date("2026-12-01T10:00:00Z");
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const v = (key: string, o: Partial<Parameters<typeof rankTopVisitors>[0][number]>) => ({ key, name: key, domain: `${key}.example`, visits: 1, lastVisit: ago(2), pages: ["/"], inPipeline: false, customer: false, accountId: null, ...o });

describe("rankTopVisitors", () => {
  it("ranks repeat visits to buying pages first and explains why", () => {
    const top = rankTopVisitors([
      v("quiet", { visits: 1, pages: ["/blog/a"], lastVisit: ago(5) }),
      v("hot", { visits: 3, pages: ["/pricing", "/", "/case-studies/x"], lastVisit: ago(0), inPipeline: true, accountId: "a1" }),
      v("warm", { visits: 2, pages: ["/integrations"], lastVisit: ago(1) }),
      v("customer", { visits: 9, pages: ["/pricing"], customer: true }),
      v("old", { visits: 9, pages: ["/pricing"], lastVisit: ago(9) }),
    ], NOW);
    expect(top.map((t) => t.key)).toEqual(["hot", "warm", "quiet"]);
    expect(top[0].why).toEqual(["3 visits", "looked at /pricing and /case-studies/x", "visited today", "already in your pipeline"]);
    expect(top[1].why).toContain("not in your pipeline yet");
  });

  it("keeps at most five", () => {
    expect(rankTopVisitors(Array.from({ length: 9 }, (_, i) => v(`c${i}`, { visits: i + 1 })), NOW)).toHaveLength(5);
  });
});
