// Competitor revenue comparison: three competitors per company (this client's own companies in the same
// industry first, then a web page naming competitors), their revenue read with the same checks as a
// company's own figures, the comparison table, and "Not a competitor" keeping a wrong pick out for good.
import { beforeEach, describe, expect, it } from "vitest";
import { baseDb } from "@/lib/db-base";
import { setAdapters } from "@/lib/adapters";
import { createMockAdapters } from "@/lib/adapters/mock";
import { newContext } from "@/lib/pipeline/context";
import { comparisonHeadline, competitorComparison, researchCompetitors } from "@/lib/profile/competitors";
import { markProfileWrong } from "@/lib/profile/wrong";

let main = "";
const acct = (name: string, o: Record<string, unknown> = {}) => baseDb.account.create({ data: { name, domain: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`, sellerId: "manch", industry: "fmcg", employees: 5000, tier: "T1", ...o } });

beforeEach(async () => {
  setAdapters(createMockAdapters());
  const tables = await baseDb.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await baseDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await baseDb.client.createMany({ data: [{ id: "manch", name: "Manch" }, { id: "acme", name: "Acme" }] });
  main = (await acct("Mahindra Foods", { employees: 5000 })).id;
  const close = await acct("Kaveri Foods", { employees: 4000 });
  await baseDb.companyFinancial.create({ data: { accountId: close.id, fiscalYear: "FY2025", currency: "INR", revenue: 30_000_000_000, revenueUsd: 360_000_000, netProfit: 2_400_000_000, source: "web", sourceUrls: ["https://kaverifoods.example/ar"], quotes: ["x"], status: "verified" } });
  await acct("Giant Foods", { employees: 60000 });
  await acct("Mahindra Snacks", { employees: 5000 }); // the company's own group: never a competitor
  await acct("Rule Out Foods", { employees: 5000, stage: "DISQUALIFIED" });
  await acct("Haul Logistics", { industry: "logistics", employees: 5000 });
  await baseDb.account.create({ data: { name: "Other Client Foods", sellerId: "acme", industry: "fmcg", employees: 5000 } });
  await baseDb.companyFinancial.create({ data: { accountId: main, fiscalYear: "FY2025", currency: "INR", revenue: 50_000_000_000, revenueUsd: 600_000_000, netProfit: 5_000_000_000, source: "web", sourceUrls: ["https://mahindrafoods.example/ar"], quotes: ["x"], status: "verified" } });
  await baseDb.companyFinancial.create({ data: { accountId: main, fiscalYear: "FY2024", currency: "INR", revenue: 40_000_000_000, revenueUsd: 480_000_000, netProfit: 3_000_000_000, source: "web", sourceUrls: ["https://mahindrafoods.example/ar"], quotes: ["x"], status: "verified" } });
});

describe("competitors and their revenue", () => {
  it("picks this client's same-industry companies by size first, then fills from the web, and reads their revenue", async () => {
    const account = await baseDb.account.findUniqueOrThrow({ where: { id: main } });
    const r = await researchCompetitors(account, newContext());
    expect(r.found).toBe(3);
    const links = await baseDb.accountCompetitor.findMany({ where: { accountId: main }, orderBy: { createdAt: "asc" }, include: { competitor: true } });
    expect(links.map((l) => [l.competitor.name, l.source])).toEqual([["Kaveri Foods", "abm"], ["Giant Foods", "abm"], [links[2].competitor.name, "web"]]);
    expect(links[0].reason).toBe("Same industry (fmcg), similar size, among your companies");
    expect(links.map((l) => l.competitor.name)).not.toContain("Mahindra Snacks");
    expect(links[2].quote).toContain(links[2].competitor.name);
    // Kaveri Foods' own figures are used; the other two are researched.
    expect(r.researched).toBe(2);
    expect(await baseDb.competitorFinancial.count()).toBeGreaterThan(0);
    expect(await baseDb.competitor.count({ where: { sellerId: { not: "manch" } } })).toBe(0);
  });

  it("builds the comparison: the company first, revenue, growth, margin and a headline", async () => {
    await researchCompetitors(await baseDb.account.findUniqueOrThrow({ where: { id: main } }), newContext());
    const { rows } = await competitorComparison(main);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ kind: "company", name: "Mahindra Foods", fiscalYear: "FY2025", revenue: 50_000_000_000 });
    expect(rows[0].growth).toBeCloseTo(0.25);
    expect(rows[0].margin).toBeCloseTo(0.1);
    expect(rows[1]).toMatchObject({ name: "Kaveri Foods", revenue: 30_000_000_000, status: "verified" });
    expect(rows.slice(2).every((x) => x.revenue != null && x.sourceUrls.length > 0)).toBe(true);
    expect(comparisonHeadline(rows)).toMatch(/^(Largest|\d(nd|rd|th) largest) of 4 by revenue/);
  });

  it("Not a competitor hides it and research never adds it back", async () => {
    const account = await baseDb.account.findUniqueOrThrow({ where: { id: main } });
    await researchCompetitors(account, newContext());
    const giant = await baseDb.accountCompetitor.findFirstOrThrow({ where: { accountId: main, competitor: { name: "Giant Foods" } } });
    expect(await markProfileWrong("competitor", giant.id, "Different market", "a")).toMatchObject({ label: "Giant Foods as a competitor" });
    await researchCompetitors(account, newContext(), { force: true });
    const { rows, wrong } = await competitorComparison(main);
    expect(rows.map((x) => x.name)).not.toContain("Giant Foods");
    expect(wrong).toEqual([{ linkId: giant.id, name: "Giant Foods" }]);
    expect(await baseDb.accountCompetitor.count({ where: { accountId: main, status: { not: "invalid" } } })).toBe(3);
  });

  it("with no industry, no competitors from the client's list; nothing breaks without figures", async () => {
    const lone = await acct("Lone Co", { industry: null });
    setAdapters({ ...createMockAdapters(), research: { ...createMockAdapters().research, connected: false } } as never);
    const r = await researchCompetitors(lone, newContext());
    expect(r.found).toBe(0);
    expect((await competitorComparison(lone.id)).rows).toHaveLength(1);
    expect(comparisonHeadline((await competitorComparison(lone.id)).rows)).toBeNull();
  });
});
