// "Top 5 this week" on the website visitors page: the companies worth acting on first, with the reasons
// in plain words. Ranked from what the visit list already holds (visits, pages, recency); customers are
// left out. Nothing is looked up or researched here.

export interface VisitorForRanking {
  key: string;
  name: string;
  domain: string | null;
  visits: number;
  lastVisit: Date;
  pages: string[];
  inPipeline: boolean;
  customer: boolean;
  accountId: string | null;
}

export interface TopVisitor extends VisitorForRanking { score: number; why: string[] }

const DAY = 86_400_000;
/** Pages that show buying interest: price, a demo, proof from other customers, how it connects, security. */
const BUYING_PAGE = /pric|plan|demo|contact|book|case[-_ ]?stud|customer|integrat|security|compar/i;

export function rankTopVisitors(list: VisitorForRanking[], now = new Date(), n = 5): TopVisitor[] {
  const since = now.getTime() - 7 * DAY;
  return list
    .filter((v) => !v.customer && v.lastVisit.getTime() >= since)
    .map((v) => {
      const buying = [...new Set(v.pages.filter((p) => BUYING_PAGE.test(p)))];
      const days = Math.floor((now.getTime() - v.lastVisit.getTime()) / DAY);
      const score = Math.min(v.visits, 5) * 2 + (buying.length ? 5 : 0) + (v.pages.length >= 3 ? 2 : 0) + (days <= 1 ? 3 : days <= 3 ? 1 : 0);
      const why = [
        `${v.visits} visit${v.visits === 1 ? "" : "s"}`,
        ...(buying.length ? [`looked at ${buying.slice(0, 2).join(" and ")}`] : []),
        days <= 0 ? "visited today" : days === 1 ? "visited yesterday" : `last visit ${days} days ago`,
        v.inPipeline ? "already in your pipeline" : "not in your pipeline yet",
      ];
      return { ...v, score, why };
    })
    .sort((a, b) => b.score - a.score || b.lastVisit.getTime() - a.lastVisit.getTime())
    .slice(0, n);
}
