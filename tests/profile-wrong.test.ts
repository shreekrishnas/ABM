// "This is wrong" on company-profile items: a wrong funding round, year of figures or board member is
// hidden (kept, so research never adds it back), and can be restored. Built after Vedanta showed
// another company's funding rounds and they could only be removed by hand in the database.
import { beforeEach, describe, expect, it } from "vitest";
import { baseDb } from "@/lib/db-base";
import { withScope } from "@/lib/scope";
import { isWrongPerson, markProfileWrong, restoreProfileItem } from "@/lib/profile/wrong";
import { refreshProfileSummary } from "@/lib/profile/run";

const manch = { ids: ["manch"], active: "manch", choices: [{ id: "manch", name: "Manch" }], all: false };
const other = { ids: ["acme"], active: "acme", choices: [{ id: "acme", name: "Acme" }], all: false };
let accountId = "", roundId = "", finId = "", personId = "";

beforeEach(async () => {
  const tables = await baseDb.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await baseDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await baseDb.client.createMany({ data: [{ id: "manch", name: "Manch" }, { id: "acme", name: "Acme" }] });
  const a = await baseDb.account.create({ data: { name: "Vedanta", domain: "vedantalimited.com", sellerId: "manch" } });
  accountId = a.id;
  roundId = (await baseDb.fundingRound.create({ data: { accountId, stage: "series_c", amount: 25_000_000, currency: "USD", amountUsd: 25_000_000, announcedAt: new Date("2023-04-25"), investors: ["AXA IM Alts"], leadInvestors: [], sourceUrls: ["https://alts.axa-im.com/x"], quotes: ["x"], status: "probable", reports: 1 } })).id;
  finId = (await baseDb.companyFinancial.create({ data: { accountId, fiscalYear: "FY2025", currency: "INR", revenue: 1e12, revenueUsd: 1.2e10, source: "web", sourceUrls: ["https://example.com/r"], quotes: ["x"], publisher: "example.com", status: "probable", reports: 1 } })).id;
  personId = (await baseDb.contact.create({ data: { accountId, fullName: "Wrong Person", title: "Director", stakeholderType: "independent_director", discoveredBy: "board_research", influenceReason: "Independent director. Source: x" } })).id;
});

describe("This is wrong on the company profile", () => {
  it("marks a funding round, a year's figures and a board member wrong, and restores them", async () => {
    await withScope(manch, async () => {
      expect(await markProfileWrong("funding", roundId, "Different company: Vedanta Biosciences", "asha@manch.example")).toMatchObject({ accountId });
      expect(await markProfileWrong("financial", finId, "Unit is wrong", "asha@manch.example")).toMatchObject({ label: "FY2025 figures" });
      expect(await markProfileWrong("board", personId, "Not on their board", "asha@manch.example")).toMatchObject({ label: "Wrong Person" });
    });
    expect((await baseDb.fundingRound.findUniqueOrThrow({ where: { id: roundId } })).status).toBe("invalid");
    const fin = await baseDb.companyFinancial.findUniqueOrThrow({ where: { id: finId } });
    expect([fin.status, fin.note]).toEqual(["invalid", "Marked wrong: Unit is wrong (asha@manch.example)"]);
    const p = await baseDb.contact.findUniqueOrThrow({ where: { id: personId } });
    expect(p.state).toBe("do_not_contact");
    expect(isWrongPerson(p.influenceReason)).toBe(true);

    await withScope(manch, async () => {
      await restoreProfileItem("funding", roundId);
      await restoreProfileItem("financial", finId);
      await restoreProfileItem("board", personId);
    });
    expect((await baseDb.fundingRound.findUniqueOrThrow({ where: { id: roundId } })).status).toBe("probable");
    expect(await baseDb.companyFinancial.findUniqueOrThrow({ where: { id: finId } })).toMatchObject({ status: "probable", note: null });
    expect(await baseDb.contact.findUniqueOrThrow({ where: { id: personId } })).toMatchObject({ state: "new", influenceReason: null });
  });

  it("wrong figures no longer count towards the company's revenue", async () => {
    await refreshProfileSummary(accountId);
    expect(Number((await baseDb.account.findUniqueOrThrow({ where: { id: accountId } })).revenueUsd)).toBeGreaterThan(0);
    await withScope(manch, () => markProfileWrong("financial", finId, "Unit is wrong", "a"));
    await refreshProfileSummary(accountId);
    expect((await baseDb.account.findUniqueOrThrow({ where: { id: accountId } })).revenueUsd).toBeNull();
  });

  it("another client can't mark this client's data wrong", async () => {
    await expect(withScope(other, () => markProfileWrong("funding", roundId, "nope", "x"))).resolves.toBeNull();
    expect((await baseDb.fundingRound.findUniqueOrThrow({ where: { id: roundId } })).status).toBe("probable");
  });
});
