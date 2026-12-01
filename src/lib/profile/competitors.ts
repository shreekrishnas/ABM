// Competitors and their revenue, for the comparison in a company's Revenue section.
// 1. Up to three competitors: first this client's own companies in the same industry and closest in size
//    (free), then companies a web page names as competitors (the page must be about this company and the
//    quoted sentence must name the competitor). The company's own group and anything marked wrong are skipped.
// 2. Each competitor's annual figures: its own researched figures when it is one of this client's
//    companies, otherwise researched once with exactly the checks a company's own figures get, and reused
//    by every company it competes with. Searches and reads are charged to the company being researched.

import type { Account } from "@prisma/client";
import { db } from "@/lib/db";
import { CONFIG } from "@/lib/config";
import { charge, logEvent, type RunContext } from "@/lib/pipeline/context";
import { entityGate, quoteGate } from "@/lib/pipeline/gates";
import { gapSearch } from "@/lib/pipeline/stages/research";
import { companyNameKey } from "@/lib/pipeline/normalize";
import { checkFinancials, isOfficialSource } from "./run";
import { toUsd } from "./money";
import type { FinancialItem } from "./types";

const DAY = 86_400_000;
export const COMPETITORS_SHOWN = 3;
const STOP = new Set("ltd limited pvt private inc corp corporation co company group the and of india industries".split(" "));

/** The distinctive first word of a name ("Mahindra & Mahindra" → "mahindra"), to keep a company's own group out. */
function root(name: string): string | null {
  return name.toLowerCase().split(/[^a-z0-9]+/).find((w) => w.length >= 3 && !STOP.has(w)) ?? null;
}
function sameGroup(a: string, b: string): boolean {
  const ra = root(a), rb = root(b);
  return Boolean(ra && rb && ra === rb);
}
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return null; } };

export interface CompetitorSummary { found: number; researched: number; figures: number; dropped: string[] }

export async function researchCompetitors(account: Account, ctx: RunContext, opts: { force?: boolean } = {}): Promise<CompetitorSummary> {
  const sum: CompetitorSummary = { found: 0, researched: 0, figures: 0, dropped: [] };
  const strict = ctx.adapters.research.live ? "live" : "mock";
  const links = await db.accountCompetitor.findMany({ where: { accountId: account.id }, include: { competitor: true } });
  const taken = new Set(links.map((l) => l.competitor.nameKey));
  const active = () => links.filter((l) => l.status !== "invalid").length + sum.found;
  const ownKey = companyNameKey(account.name);

  async function link(c: { name: string; domain: string | null; accountId: string | null }, how: { source: "abm" | "web"; reason: string; sourceUrl?: string; quote?: string }) {
    const nameKey = companyNameKey(c.name);
    if (!nameKey || nameKey === ownKey || taken.has(nameKey) || sameGroup(c.name, account.name)) return false;
    const competitor = await db.competitor.upsert({
      where: { sellerId_nameKey: { sellerId: account.sellerId, nameKey } },
      create: { sellerId: account.sellerId, name: c.name, nameKey, domain: c.domain, accountId: c.accountId },
      update: { domain: c.domain ?? undefined, accountId: c.accountId ?? undefined },
    });
    await db.accountCompetitor.create({ data: { accountId: account.id, competitorId: competitor.id, source: how.source, reason: how.reason, sourceUrl: how.sourceUrl ?? null, quote: how.quote?.slice(0, 400) ?? null } });
    taken.add(nameKey);
    sum.found++;
    return true;
  }

  // 1a. This client's own companies: same industry, closest in size. Free.
  if (active() < COMPETITORS_SHOWN && account.industry) {
    const peers = await db.account.findMany({
      where: { sellerId: account.sellerId, id: { not: account.id }, mergedIntoId: null, stage: { not: "DISQUALIFIED" }, industry: { equals: account.industry, mode: "insensitive" } },
      select: { id: true, name: true, domain: true, employees: true },
      take: 200,
    });
    const gap = (e: number | null) => (e && account.employees ? Math.abs(Math.log(e / account.employees)) : 99);
    for (const p of peers.sort((a, b) => gap(a.employees) - gap(b.employees))) {
      if (active() >= COMPETITORS_SHOWN) break;
      const similar = gap(p.employees) < Math.log(3);
      await link({ name: p.name, domain: p.domain, accountId: p.id }, { source: "abm", reason: `Same industry (${account.industry})${similar ? ", similar size" : ""}, among your companies` });
    }
  }

  // 1b. The web: pages naming this company's competitors.
  const fresh = async (key: string, days: number) => !opts.force && Boolean(await db.researchQuery.findFirst({ where: { accountId: account.id, key, cached: false, error: null, createdAt: { gte: new Date(ctx.now.getTime() - days * DAY) } }, select: { id: true } }));
  if (active() < COMPETITORS_SHOWN && ctx.adapters.research.connected !== false && !(await fresh("profile:competitors", CONFIG.profile.refreshDays.competitors ?? 120))) {
    const pages = await gapSearch(account, ctx, "profile:competitors", `"${account.name}" competitors OR rivals OR "competes with"`, "Company profile: competitors");
    if (pages.length) {
      await charge(account.id, account.tier, "llm", CONFIG.costsUsd.llmCheap, "Read competitors", 6);
      const items = await ctx.adapters.llm.extractSimilarCompanies(pages, { name: account.name, industry: account.industry });
      for (const it of items) {
        if (active() >= COMPETITORS_SHOWN) break;
        const page = pages[it.page];
        if (!page) { sum.dropped.push(`${it.name}: points to a page that wasn't returned`); continue; }
        const q = quoteGate(it.quote, page, strict);
        if (!q.pass) { sum.dropped.push(`${it.name}: ${q.reason}`); continue; }
        if (!it.quote.toLowerCase().includes(it.name.toLowerCase())) { sum.dropped.push(`${it.name}: not named in the quoted sentence`); continue; }
        if (strict === "live") {
          const e = entityGate(account.name, account.domain, page);
          if (!e.pass) { sum.dropped.push(`${it.name}: the page is not about ${account.name}`); continue; }
        }
        const known = await db.account.findFirst({ where: { sellerId: account.sellerId, mergedIntoId: null, OR: [...(it.domain ? [{ domain: it.domain }] : []), { name: { equals: it.name, mode: "insensitive" as const } }] }, select: { id: true, domain: true } });
        const ok = await link({ name: it.name, domain: it.domain ?? known?.domain ?? null, accountId: known?.id ?? null }, { source: "web", reason: it.reason || "Named as a competitor", sourceUrl: page.url, quote: it.quote });
        if (!ok) sum.dropped.push(`${it.name}: the company itself, its own group, already listed or marked wrong`);
      }
    }
  }

  // 2. Figures for the competitors shown.
  const shown = await db.accountCompetitor.findMany({ where: { accountId: account.id, status: { not: "invalid" } }, orderBy: { createdAt: "asc" }, take: COMPETITORS_SHOWN, include: { competitor: true } });
  for (const l of shown) {
    const c = l.competitor;
    if (c.accountId && (await db.companyFinancial.count({ where: { accountId: c.accountId, status: { not: "invalid" }, revenue: { not: null } } }))) continue;
    if (!opts.force && c.researchedAt && ctx.now.getTime() - c.researchedAt.getTime() < (CONFIG.profile.refreshDays.financials ?? 120) * DAY) continue;
    if (ctx.adapters.research.connected === false) break;
    const subject = { ...account, name: c.name, domain: c.domain, employees: null } as Account;
    const pages = await gapSearch(subject, ctx, `profile:competitor:${c.nameKey}`, `"${c.name}" annual results revenue net profit FY${ctx.now.getUTCFullYear()} OR FY${ctx.now.getUTCFullYear() - 1}`, `Competitor revenue: ${c.name}`);
    await db.competitor.update({ where: { id: c.id }, data: { researchedAt: ctx.now } });
    sum.researched++;
    if (!pages.length) continue;
    await charge(account.id, account.tier, "llm", CONFIG.costsUsd.llmCheap, `Read competitor revenue: ${c.name}`, 6);
    const items = (await ctx.adapters.llm.extractProfile("financials", pages, { name: c.name, domain: c.domain })) as FinancialItem[];
    const checked = checkFinancials({ name: c.name, domain: c.domain, employees: null }, pages, items, strict, ctx.now);
    sum.dropped.push(...checked.dropped.map((d) => `${c.name} ${d}`));
    for (const r of checked.rows) {
      const existing = await db.competitorFinancial.findUnique({ where: { competitorId_fiscalYear: { competitorId: c.id, fiscalYear: r.fy } } });
      if (existing?.status === "invalid") continue;
      if (existing && (existing.status === "verified" || !r.official || existing.sourceUrls.includes(r.url))) {
        if (!existing.sourceUrls.includes(r.url)) await db.competitorFinancial.update({ where: { id: existing.id }, data: { sourceUrls: [...existing.sourceUrls, r.url].slice(0, 4) } });
        continue;
      }
      const data = { currency: r.currency, revenue: r.revenue, netProfit: r.netProfit, revenueUsd: r.revenueUsd, netProfitUsd: toUsd(r.netProfit, r.currency), sourceUrls: [r.url], quotes: [r.quote.slice(0, 400)], publisher: hostOf(r.url), status: (r.official || isOfficialSource(r.url, c.domain)) && !r.suspicious ? ("verified" as const) : ("probable" as const), note: r.notes.join("; ") || null };
      await db.competitorFinancial.upsert({ where: { competitorId_fiscalYear: { competitorId: c.id, fiscalYear: r.fy } }, create: { competitorId: c.id, fiscalYear: r.fy, ...data }, update: data });
      sum.figures++;
    }
  }

  await logEvent(ctx, {
    accountId: account.id, stage: 6, step: "company_profile.competitors", outcome: sum.found || sum.figures ? "pass" : "info",
    reason: `Competitors: ${sum.found} added, ${sum.researched} researched for revenue, ${sum.figures} year(s) of figures kept${sum.dropped.length ? `, ${sum.dropped.length} dropped` : ""}`,
    data: { dropped: sum.dropped.slice(0, 8) },
  });
  return sum;
}

export interface ComparisonRow {
  kind: "company" | "competitor";
  linkId: string | null;
  name: string;
  accountId: string | null;
  fiscalYear: string | null;
  currency: string | null;
  revenue: number | null;
  revenueUsd: number | null;
  growth: number | null;
  margin: number | null;
  status: string | null;
  sourceUrls: string[];
  how: string | null;
}

type Fin = { fiscalYear: string; currency: string; revenue: number | null; revenueUsd: number | null; netProfit: number | null; status: string; sourceUrls: string[]; source?: string };

/** The latest year with revenue, its growth on the year before and its net margin. */
function latest(fins: Fin[]): Omit<ComparisonRow, "kind" | "linkId" | "name" | "accountId" | "how"> {
  const usable = fins.filter((f) => f.status !== "invalid" && f.revenue != null);
  // One figure per year: a filed record first, then the web figure.
  const byYear = new Map<string, Fin>();
  for (const f of usable.sort((a, b) => (a.source === "filing" ? -1 : 0) - (b.source === "filing" ? -1 : 0))) if (!byYear.has(f.fiscalYear)) byYear.set(f.fiscalYear, f);
  const years = [...byYear.values()].sort((a, b) => b.fiscalYear.localeCompare(a.fiscalYear));
  const cur = years[0];
  if (!cur) return { fiscalYear: null, currency: null, revenue: null, revenueUsd: null, growth: null, margin: null, status: null, sourceUrls: [] };
  const prevYear = `FY${Number(cur.fiscalYear.slice(2)) - 1}`;
  const prev = years.find((y) => y.fiscalYear === prevYear && y.currency === cur.currency);
  return {
    fiscalYear: cur.fiscalYear, currency: cur.currency, revenue: cur.revenue, revenueUsd: cur.revenueUsd ?? toUsd(cur.revenue, cur.currency),
    growth: prev?.revenue ? (cur.revenue! - prev.revenue) / prev.revenue : null,
    margin: cur.netProfit != null && cur.revenue ? cur.netProfit / cur.revenue : null,
    status: cur.status, sourceUrls: cur.sourceUrls,
  };
}

/** The comparison table for a company: the company first, then up to three competitors, with marked-wrong ones apart. */
export async function competitorComparison(accountId: string): Promise<{ rows: ComparisonRow[]; wrong: { linkId: string; name: string }[] }> {
  const [account, own, links] = await Promise.all([
    db.account.findUnique({ where: { id: accountId }, select: { id: true, name: true } }),
    db.companyFinancial.findMany({ where: { accountId } }),
    db.accountCompetitor.findMany({ where: { accountId }, orderBy: { createdAt: "asc" }, include: { competitor: { include: { financials: true } } } }),
  ]);
  if (!account) return { rows: [], wrong: [] };
  const shown = links.filter((l) => l.status !== "invalid").slice(0, COMPETITORS_SHOWN);
  const ownFins = await Promise.all(shown.map((l) => (l.competitor.accountId ? db.companyFinancial.findMany({ where: { accountId: l.competitor.accountId } }) : Promise.resolve([]))));
  const rows: ComparisonRow[] = [
    { kind: "company", linkId: null, name: account.name, accountId: account.id, how: null, ...latest(own) },
    ...shown.map((l, i) => {
      const fromAccount = latest(ownFins[i]);
      const figures = fromAccount.revenue != null ? fromAccount : latest(l.competitor.financials);
      return { kind: "competitor" as const, linkId: l.id, name: l.competitor.name, accountId: l.competitor.accountId, how: l.source === "abm" ? l.reason : `Named as a competitor${l.sourceUrl ? ` on ${hostOf(l.sourceUrl)}` : ""}`, ...figures };
    }),
  ];
  return { rows, wrong: links.filter((l) => l.status === "invalid").map((l) => ({ linkId: l.id, name: l.competitor.name })) };
}

/** "2nd largest of 4 by revenue; fastest growing": compared in US dollars (fixed rates). */
export function comparisonHeadline(rows: ComparisonRow[]): string | null {
  const withRev = rows.filter((r) => r.revenueUsd != null);
  const me = rows.find((r) => r.kind === "company");
  if (!me || me.revenueUsd == null || withRev.length < 2) return null;
  const rank = [...withRev].sort((a, b) => b.revenueUsd! - a.revenueUsd!).indexOf(me) + 1;
  const ord = (n: number) => (n === 1 ? "Largest" : n === withRev.length ? "Smallest" : `${n}${n === 2 ? "nd" : n === 3 ? "rd" : "th"} largest`);
  const withGrowth = rows.filter((r) => r.growth != null);
  const fastest = withGrowth.length >= 2 && me.growth != null && withGrowth.every((r) => r.growth! <= me.growth!);
  return `${ord(rank)} of ${withRev.length} by revenue${fastest ? "; fastest growing" : ""}`;
}
