// Vega's batch approve skips any email with a claim that has no source or is worded differently
// from its source (a person reads those in Approvals), approves the rest through the normal
// approval path, and says how many it skipped.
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
import { approveDraftsTool } from "@/lib/agent/actions-l3";
import { outcomeText } from "@/lib/agent/proposals";

const SECRET = "test-secret-for-vega-approve-skip";
const prev = { secret: process.env.AUTH_SECRET, req: process.env.AUTH_REQUIRED };
beforeAll(() => { process.env.AUTH_SECRET = SECRET; process.env.AUTH_REQUIRED = "true"; });
afterAll(() => {
  for (const [k, v] of [["AUTH_SECRET", prev.secret], ["AUTH_REQUIRED", prev.req]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

const QUOTE = "SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year.";
const SAME = QUOTE;
const REWORDED = "SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year, which is the same moment.";
let accountId = "";

beforeEach(async () => {
  const tables = await baseDb.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await baseDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await baseDb.client.create({ data: { id: "test", name: "Client A" } });
  await baseDb.user.create({ data: { id: "full", name: "Full Admin", email: "full@trilliantdigital.com", superAdmin: true } });
  accountId = (await baseDb.account.create({ data: { name: "SwiftMove Logistics", domain: "swiftmove.example", sellerId: "test" } })).id;
  jar.clear();
  jar.set(SESSION_COOKIE, await sessionToken("full@trilliantdigital.com", SECRET, 0));
  jar.set("abm_mode", "super");
  jar.set("abm_client", "test");
  clearScopeCache();
});

/** An email to a new person, waiting for approval unless `status` says otherwise. `cite: false` = a claim with no fact. */
async function draftWith(name: string, claim: { text: string; cite?: boolean }, status: "pending_review" | "approved" = "pending_review") {
  const contactId = (await baseDb.contact.create({ data: { fullName: name, accountId } })).id;
  const factIds = claim.cite === false ? [] : [(await baseDb.evidence.create({ data: { accountId, key: "trigger", claim: claim.text, sourceUrl: "https://news.example/swiftmove", sourceType: "news", publishedAt: new Date(), status: "verified", quote: QUOTE } })).id];
  const d = await baseDb.draft.create({ data: { contactId, subject: "Hello", body: "Body text\n\nUnsubscribe", claims: [{ text: claim.text, factIds }], status } });
  await baseDb.reviewItem.create({ data: { type: "draft_approval", reason: "Email ready for approval", stage: 11, accountId, contactId, draftId: d.id, status: status === "pending_review" ? "open" : "resolved" } });
  return d.id;
}

const run = (draftIds: string[]) => approveDraftsTool.run({ draftIds }, {} as never) as Promise<{ approved: number; of: number; skipped: number; results: { ok: boolean }[] }>;
const statusOf = async (id: string) => (await baseDb.draft.findUniqueOrThrow({ where: { id } })).status;

describe("Vega batch approve skips emails that need a look", () => {
  it("skips a reworded and a no-source email, approves the clean one, and says how many it skipped", async () => {
    const clean = await draftWith("Asha Rao", { text: SAME });
    const reworded = await draftWith("Vikram Shah", { text: REWORDED });
    const noSource = await draftWith("Meera Iyer", { text: SAME, cite: false });
    const out = await run([clean, reworded, noSource]);
    expect(out).toMatchObject({ approved: 1, of: 3, skipped: 2 });
    expect(outcomeText("approve_drafts", "done", out)).toBe("Approved 1 of 3; they go out with the next send. 2 skipped: needs a look.");
    expect(await statusOf(clean)).toBe("approved");
    expect(await statusOf(reworded)).toBe("pending_review");
    expect(await statusOf(noSource)).toBe("pending_review");
    expect(await baseDb.reviewItem.count({ where: { draftId: { in: [reworded, noSource] }, status: "open" } })).toBe(2);
  });

  it("reports one skip in the plan's words, and doesn't say anything goes out when nothing was approved", async () => {
    const reworded = await draftWith("Vikram Shah", { text: REWORDED });
    const out = await run([reworded]);
    expect(out).toMatchObject({ approved: 0, of: 1, skipped: 1 });
    expect(outcomeText("approve_drafts", "done", out)).toBe("Approved 0 of 1. 1 skipped: needs a look.");
    expect(await statusOf(reworded)).toBe("pending_review");
  });

  it("doesn't count an email that is no longer waiting as skipped: it reports why it wasn't approved", async () => {
    const decided = await draftWith("Vikram Shah", { text: REWORDED }, "approved");
    const out = await run([decided]);
    expect(out).toMatchObject({ approved: 0, of: 1, skipped: 0 });
    expect(out.results[0].ok).toBe(false);
    expect(outcomeText("approve_drafts", "done", out)).toMatch(/^Approved 0 of 1\. Not approved: Vikram Shah \(SwiftMove Logistics\): /);
  });
});
