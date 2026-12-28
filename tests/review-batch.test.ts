// Approvals, decided as a group: "Rule out all" runs the single rule-out once per item, each
// noted "Batch: <reason>" in the audit log; items someone already decided are skipped and named.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k)! } : undefined), getAll: () => [...jar].map(([name, value]) => ({ name, value })) }),
  headers: async () => new Headers(),
}));

import { baseDb } from "@/lib/db-base";
import { SESSION_COOKIE, sessionToken } from "@/lib/auth";
import { clearScopeCache } from "@/lib/scope";
import { decideGroupAction } from "@/app/actions";

const SECRET = "test-secret-for-review-batch";
const prev = { secret: process.env.AUTH_SECRET, req: process.env.AUTH_REQUIRED };
beforeAll(() => { process.env.AUTH_SECRET = SECRET; process.env.AUTH_REQUIRED = "true"; });
afterAll(() => {
  for (const [k, v] of [["AUTH_SECRET", prev.secret], ["AUTH_REQUIRED", prev.req]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

beforeEach(async () => {
  const tables = await baseDb.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await baseDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await baseDb.client.create({ data: { id: "test", name: "Client A" } });
  await baseDb.user.create({ data: { id: "full", name: "Full Admin", email: "full@trilliantdigital.com", superAdmin: true } });
  await baseDb.user.create({ data: { id: "maya", name: "Maya Chen", email: "maya@trilliantdigital.com" } });
  jar.clear();
  jar.set(SESSION_COOKIE, await sessionToken("full@trilliantdigital.com", SECRET, 0));
  jar.set("abm_mode", "super");
  jar.set("abm_client", "test");
  clearScopeCache();
});

/** A company paused by the size rule, waiting on "Rule out this company?". */
async function tooSmall(name: string, decided?: string) {
  const a = await baseDb.account.create({ data: { name, domain: `${name.toLowerCase().replace(/\W/g, "")}.example`, sellerId: "test", employees: 40, disqualifyReason: "Too small (40 employees; must be more than 199)" } });
  const r = await baseDb.reviewItem.create({ data: {
    type: "proposed_rejection", stage: 3, accountId: a.id, reason: "Too small (40 employees; must be more than 199)", payload: { gate: "targeting" },
    ...(decided ? { status: "resolved", resolution: `Rejection approved by ${decided}`, resolvedAt: new Date() } : {}),
  } });
  return { accountId: a.id, id: r.id };
}

describe("decideGroupAction", () => {
  it("rules out every item through the single rule-out, each noted with the batch reason", async () => {
    const items = await Promise.all(["Alpha Foods", "Beta Tiles", "Gamma Steel"].map((n) => tooSmall(n)));
    const res = await decideGroupAction(items.map((i) => i.id), "reject", "Too small");
    expect(res).toEqual({ ok: true, message: "3 ruled out" });

    const rows = await baseDb.reviewItem.findMany({ where: { id: { in: items.map((i) => i.id) } } });
    expect(rows.map((r) => r.status)).toEqual(["resolved", "resolved", "resolved"]);
    for (const r of rows) expect(r.resolution).toBe("Rejection approved by full@trilliantdigital.com · Batch: Too small");
    const accounts = await baseDb.account.findMany({ where: { id: { in: items.map((i) => i.accountId) } } });
    expect(accounts.every((a) => a.stage === "DISQUALIFIED")).toBe(true);

    const log = await baseDb.auditEntry.findMany({ where: { action: "company.reject" } });
    expect(log).toHaveLength(3);
    for (const e of log) expect(e.target).toContain("Batch: Too small");
  });

  it("skips items someone already decided and names them", async () => {
    const open = await Promise.all(["Alpha Foods", "Beta Tiles"].map((n) => tooSmall(n)));
    const done = await tooSmall("Gamma Steel", "maya@trilliantdigital.com");
    const res = await decideGroupAction([...open, done].map((i) => i.id), "reject", "Too small");
    expect(res?.message).toBe("2 ruled out, 1 already decided by Maya Chen");
    expect(await baseDb.auditEntry.count({ where: { action: "company.reject" } })).toBe(2);
    const untouched = await baseDb.reviewItem.findUnique({ where: { id: done.id } });
    expect(untouched?.resolution).toBe("Rejection approved by maya@trilliantdigital.com");
  });

  it("removes people in a right-person group, and never applies a decision to the wrong kind of item", async () => {
    const a = await baseDb.account.create({ data: { name: "Delta Paints", domain: "delta.example", sellerId: "test" } });
    const people = await Promise.all(["Arnab", "Ashok"].map(async (fullName) => {
      const c = await baseDb.contact.create({ data: { fullName, accountId: a.id } });
      return baseDb.reviewItem.create({ data: { type: "identity_conflict", stage: 8, accountId: a.id, contactId: c.id, reason: `${fullName}: Email unknown; No lawful basis for region` } });
    }));
    const rule = await tooSmall("Echo Pipes");
    const res = await decideGroupAction([...people.map((p) => p.id), rule.id], "drop", "Email unknown; No lawful basis for region");
    expect(res?.message).toBe("2 removed, 1 couldn't be decided");
    const contacts = await baseDb.contact.findMany({ where: { accountId: a.id } });
    expect(contacts.every((c) => c.state === "do_not_contact")).toBe(true);
    expect((await baseDb.reviewItem.findUnique({ where: { id: rule.id } }))?.status).toBe("open");
    const log = await baseDb.auditEntry.findMany({ where: { action: "person.identity" } });
    expect(log.map((e) => e.target).every((t) => t?.includes("drop · Batch: Email unknown"))).toBe(true);
  });

  it("refuses an empty or unknown batch", async () => {
    expect(await decideGroupAction([], "reject", "Too small")).toEqual({ ok: false, message: "Nothing to decide" });
    expect(await decideGroupAction(["x"], "wipe" as never, "Too small")).toEqual({ ok: false, message: "Unknown decision" });
  });
});
