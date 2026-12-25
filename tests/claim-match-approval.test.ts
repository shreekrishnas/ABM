// Approving an email checks each claim against its saved quote on the server as well as on the
// page: a claim with no source can't be approved, a reworded one needs the reviewer's confirm,
// and the decision note records it. Rejecting is never held up.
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
import { reviewDraftAction } from "@/app/actions";

const SECRET = "test-secret-for-claim-match-approval";
const prev = { secret: process.env.AUTH_SECRET, req: process.env.AUTH_REQUIRED };
beforeAll(() => { process.env.AUTH_SECRET = SECRET; process.env.AUTH_REQUIRED = "true"; });
afterAll(() => {
  for (const [k, v] of [["AUTH_SECRET", prev.secret], ["AUTH_REQUIRED", prev.req]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

const QUOTE = "SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year.";
const SAME = QUOTE;
const ADDED = "SwiftMove Logistics plans to add 3,000 distributors and retailers in East India this year, which is the same moment.";
let accountId = "";
let contactId = "";

beforeEach(async () => {
  const tables = await baseDb.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await baseDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await baseDb.client.create({ data: { id: "test", name: "Client A" } });
  await baseDb.user.create({ data: { id: "full", name: "Full Admin", email: "full@trilliantdigital.com", superAdmin: true } });
  accountId = (await baseDb.account.create({ data: { name: "SwiftMove Logistics", domain: "swiftmove.example", sellerId: "test" } })).id;
  contactId = (await baseDb.contact.create({ data: { fullName: "Asha Rao", accountId } })).id;
  jar.clear();
  jar.set(SESSION_COOKIE, await sessionToken("full@trilliantdigital.com", SECRET, 0));
  jar.set("abm_mode", "super");
  jar.set("abm_client", "test");
  clearScopeCache();
});

/** A waiting email whose claims each cite one fact (quote null = a fact with no saved quote; cite false = no fact at all). */
async function draftWith(claims: { text: string; quote?: string | null; cite?: boolean }[]) {
  const out: { text: string; factIds: string[] }[] = [];
  for (const c of claims) {
    if (c.cite === false) { out.push({ text: c.text, factIds: [] }); continue; }
    const e = await baseDb.evidence.create({ data: { accountId, key: "trigger", claim: c.text, sourceUrl: "https://news.example/swiftmove", sourceType: "news", publishedAt: new Date(), status: "verified", quote: c.quote === undefined ? QUOTE : c.quote } });
    out.push({ text: c.text, factIds: [e.id] });
  }
  const d = await baseDb.draft.create({ data: { contactId, subject: "Hello", body: "Body text\n\nUnsubscribe", claims: out } });
  await baseDb.reviewItem.create({ data: { type: "draft_approval", reason: "Email ready for approval", stage: 11, accountId, contactId, draftId: d.id } });
  return d.id;
}

function form(draftId: string, decision: "approve" | "reject", extra: Record<string, string> = {}) {
  const fd = new FormData();
  fd.set("draftId", draftId); fd.set("decision", decision); fd.set("subject", "Hello"); fd.set("body", "Body text\n\nUnsubscribe");
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  return fd;
}
const draft = (id: string) => baseDb.draft.findUniqueOrThrow({ where: { id }, select: { status: true, reviewerNote: true } });

describe("approving checks each claim against its saved quote", () => {
  it("approves at once when every claim matches its quote, with no note added", async () => {
    const id = await draftWith([{ text: SAME }, { text: "plans to add 3000 distributors" }]);
    expect(await reviewDraftAction(null as never, form(id, "approve"))).toMatchObject({ ok: true });
    expect(await draft(id)).toEqual({ status: "approved", reviewerNote: null });
  });

  it("holds a reworded claim until the reviewer confirms it, then notes it", async () => {
    const id = await draftWith([{ text: SAME }, { text: ADDED }]);
    const r = await reviewDraftAction(null as never, form(id, "approve"));
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("1 claim is worded differently from its source") });
    // A confirm for a different number of claims (the page was out of date) is not a confirm.
    expect(await reviewDraftAction(null as never, form(id, "approve", { rewordedAck: "2" }))).toMatchObject({ ok: false });
    expect((await draft(id)).status).toBe("pending_review");

    expect(await reviewDraftAction(null as never, form(id, "approve", { rewordedAck: "1", note: "checked by hand" }))).toMatchObject({ ok: true });
    expect(await draft(id)).toEqual({ status: "approved", reviewerNote: "Approved with 1 reworded claim · checked by hand" });
    expect(await baseDb.reviewItem.findFirst({ where: { draftId: id }, select: { status: true, resolution: true } })).toEqual({ status: "resolved", resolution: "approved" });
  });

  it("counts every reworded claim", async () => {
    const id = await draftWith([{ text: ADDED }, { text: "SwiftMove will add distributors" }]);
    expect(await reviewDraftAction(null as never, form(id, "approve", { rewordedAck: "1" }))).toMatchObject({ ok: false, message: expect.stringContaining("2 claims are worded differently from their sources") });
    expect(await reviewDraftAction(null as never, form(id, "approve", { rewordedAck: "2" }))).toMatchObject({ ok: true });
    expect((await draft(id)).reviewerNote).toBe("Approved with 2 reworded claims");
  });

  it("never approves a claim with no source, confirm or not", async () => {
    for (const claims of [[{ text: SAME }, { text: ADDED, quote: null }], [{ text: SAME }, { text: "It raised money.", cite: false }]]) {
      const id = await draftWith(claims);
      expect(await reviewDraftAction(null as never, form(id, "approve", { rewordedAck: "1" }))).toEqual({ ok: false, message: "Can't approve: 1 claim has no source." });
      expect((await draft(id)).status).toBe("pending_review");
    }
  });

  it("rejecting is never held up by the claim check", async () => {
    const id = await draftWith([{ text: ADDED }, { text: "It raised money.", cite: false }]);
    expect(await reviewDraftAction(null as never, form(id, "reject", { note: "no source" }))).toMatchObject({ ok: true });
    expect(await draft(id)).toEqual({ status: "rejected", reviewerNote: "no source" });
  });
});
