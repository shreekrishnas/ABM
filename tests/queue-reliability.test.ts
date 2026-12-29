// Daily pipeline → research queue reliability. In production the daily check's last hand-off (to the
// research queue) failed every day with no reason recorded, and while AI was paused the queue ran
// "0 done, 411 waiting" without saying why. These cover the fixes, on the test database with mocked
// AI (nothing paid, nothing sent): the queue route answers at once, a refused hand-off is classified
// and recorded and the last step works a slice itself, idle slices say why, abandoned jobs get an
// outcome, and the alerts name the cause.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const pending: (() => unknown)[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { pending.push(fn); } }));
vi.mock("@/lib/queue/drain", async (orig) => {
  const real = await orig<typeof import("@/lib/queue/drain")>();
  return { ...real, queueStatus: vi.fn(real.queueStatus), drainOnce: vi.fn(real.drainOnce) };
});

import { db } from "@/lib/db";
import { baseDb } from "@/lib/db-base";
import { ingestRows } from "@/lib/pipeline/ingest";
import { setAdapters } from "@/lib/adapters";
import { createMockAdapters } from "@/lib/adapters/mock";
import { setAiPaused } from "@/lib/admin/ai-pause";
import { setResearchAllowed } from "@/lib/admin/research-clients";
import { recordRun } from "@/lib/admin/ops";
import { recordError } from "@/lib/admin/errors";
import { chainAlerts, queueAlerts } from "@/lib/admin/alerts";
import { QUEUE_LEASE, acquireLease, drainOnce, queueStatus, startDrain } from "@/lib/queue/drain";
import { continueChain, type ChainDeps } from "@/lib/pipeline/daily-chain";
import { sweepStaleJobs } from "@/lib/jobs";
import { POST as queuePost } from "@/app/api/v1/queue/route";

const KEY = "queue-test-key";
const prev = { key: process.env.ABM_API_KEY, app: process.env.APP_URL };
const realFetch = globalThis.fetch;
beforeAll(() => { setAdapters(createMockAdapters()); process.env.ABM_API_KEY = KEY; delete process.env.APP_URL; });
afterAll(() => {
  globalThis.fetch = realFetch;
  for (const [k, v] of [["ABM_API_KEY", prev.key], ["APP_URL", prev.app]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

beforeEach(async () => {
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await db.mailbox.create({ data: { address: "out@company.test", dailyCap: 40 } });
  for (const tier of ["T1", "T2", "T3"] as const) await db.sequence.create({ data: { name: tier, tier, steps: { create: [{ order: 1, channel: "email", dayOffset: 0, instruction: "Lead" }] } } });
  pending.length = 0;
  globalThis.fetch = realFetch;
});

const queueCompanies = (n: number) =>
  ingestRows(Array.from({ length: n }, (_, i) => ({ company: `Waiting Co ${i}`, domain: `strong-waiting${i}.com`, industry: "fmcg", employees: "800", country: "IN", contactName: `Person ${i}`, email: `person${i}@strong-waiting${i}.com`, title: "VP Data" })), { source: "csv" });
const queued = () => db.account.count({ where: { pipelineStatus: "queued" } });
const post = (auth = true) => queuePost(new Request("https://abm.test/api/v1/queue", { method: "POST", headers: auth ? { authorization: `Bearer ${KEY}`, "x-abm-run-id": "run_queue1234" } : {} }));
const runAfter = async () => { while (pending.length) await pending.shift()!(); };

describe("the queue route answers at once and says why when it can't", () => {
  it("refuses a call without the secret", async () => {
    expect((await post(false)).status).toBe(401);
  });

  it("idle when nothing is queued or running; busy while another worker holds the queue", async () => {
    expect(await (await post()).json()).toMatchObject({ status: "idle" });
    await queueCompanies(1);
    await acquireLease(QUEUE_LEASE, "someone-else", 60_000);
    const busy = await post();
    expect(busy.status).toBe(200);
    expect(await busy.json()).toMatchObject({ status: "busy", queued: 1 });
    expect(pending).toHaveLength(0);
  });

  it("answers 202 before any work; cut-off runs are put back and worked after the answer", async () => {
    await queueCompanies(2);
    // One company was cut off mid-run two hours ago (a timed-out request): only it, nothing queued.
    const [a, b] = await db.account.findMany({ orderBy: { name: "asc" } });
    await db.account.update({ where: { id: a.id }, data: { pipelineStatus: "running", lastRunAt: new Date(Date.now() - 2 * 3_600_000) } });
    await db.account.update({ where: { id: b.id }, data: { pipelineStatus: "done" } });
    const res = await post();
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ status: "started" });
    expect((await db.account.findUniqueOrThrow({ where: { id: a.id } })).pipelineStatus).toBe("running"); // nothing done before answering
    await runAfter();
    expect((await db.account.findUniqueOrThrow({ where: { id: a.id } })).pipelineStatus).not.toMatch(/^(running|queued)$/);
    const slice = await baseDb.runLog.findFirstOrThrow({ where: { job: "Research queue" } });
    expect(slice.processed).toBeGreaterThan(0);
    expect(slice.note).toMatch(/run=run_queue1234/);
  });

  it("a failure before answering comes back as a reason, not a bare error", async () => {
    vi.mocked(queueStatus).mockRejectedValueOnce(new Error("database unavailable"));
    const res = await post();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "queue_failed", message: "database unavailable" });
  });
});

describe("a slice that does nothing says why", () => {
  it("while AI is paused: nothing runs, everything stays queued, and the run log says AI is paused", async () => {
    await queueCompanies(3);
    await setAiPaused(true, "ops@trilliantdigital.com");
    const r = await drainOnce({ runId: "run_paused123" });
    expect(r).toMatchObject({ status: "drained", processed: 0, remaining: 3, reason: "AI is paused" });
    expect(await queued()).toBe(3);
    expect((await baseDb.runLog.findFirstOrThrow({ where: { job: "Research queue" } })).note).toBe("waiting: AI is paused · run=run_paused123");
    await setAiPaused(false, "ops@trilliantdigital.com");
  });
});

describe("starting the queue: the answer is read like any hand-off", () => {
  const answer = (status: number, body: string, type = "text/plain") => { globalThis.fetch = (async () => new Response(body, { status, headers: { "content-type": type } })) as typeof fetch; };
  it("the platform's loop limit (508), a protection page, and an accepted start", async () => {
    answer(508, "INFINITE_LOOP_DETECTED");
    expect(await startDrain("https://abm.test", "run_abcdef")).toMatchObject({ ok: false, outcome: "loop", status: 508, host: "abm.test", attempts: 1 });
    answer(401, "<html>Authentication Required · Vercel</html>", "text/html");
    expect(await startDrain("https://abm.test")).toMatchObject({ ok: false, outcome: "protected", status: 401 });
    answer(202, JSON.stringify({ status: "started" }), "application/json");
    expect(await startDrain("https://abm.test")).toMatchObject({ ok: true, outcome: "accepted", status: 202 });
    expect(await startDrain("")).toMatchObject({ ok: false, detail: expect.stringMatching(/APP_URL/) });
  });
});

describe("one queue request keeps working before it hands off (the platform refuses a fifth self-call)", () => {
  const withEnv = async (k: string, v: string, fn: () => Promise<void>) => {
    const old = process.env[k];
    process.env[k] = v;
    try { await fn(); } finally { if (old === undefined) delete process.env[k]; else process.env[k] = old; }
  };
  let calls = 0;
  const refuse = () => { calls = 0; globalThis.fetch = (async () => { calls++; return new Response("INFINITE_LOOP_DETECTED", { status: 508 }); }) as typeof fetch; };
  // Stand-in slices of one company each, so the test doesn't depend on how fast a company runs.
  const slices = (...remaining: number[]) => {
    for (const n of remaining) vi.mocked(drainOnce).mockImplementationOnce(async () => { await new Promise((r) => setTimeout(r, 5)); return { status: "drained", processed: 1, remaining: n, reason: null }; });
  };

  it("works slice after slice in the same request until the queue is empty, with no hand-off", async () => {
    await queueCompanies(1);
    refuse();
    vi.mocked(drainOnce).mockClear();
    slices(2, 1, 0);
    expect((await post()).status).toBe(202);
    await runAfter();
    expect(drainOnce).toHaveBeenCalledTimes(3);
    expect(calls).toBe(0);
  });

  it("when its time is up it hands off; a refused hand-off is logged with the reason instead of stopping silently", async () => {
    await queueCompanies(1);
    refuse();
    vi.mocked(drainOnce).mockClear();
    slices(2);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      await withEnv("QUEUE_KEEP_WORKING_MS", "1", async () => {
        await post();
        await runAfter();
      });
      expect(drainOnce).toHaveBeenCalledTimes(1);
      expect(calls).toBe(1);
      const refused = log.mock.calls.map((c) => String(c[0])).find((l) => l.includes("handoff_refused"));
      expect(refused && JSON.parse(refused)).toMatchObject({ step: "queue", state: "handoff_refused", outcome: "loop", status: 508, remaining: 2 });
    } finally {
      log.mockRestore();
    }
  });

  it("a slice that does nothing ends the request without a hand-off", async () => {
    await queueCompanies(1);
    refuse();
    vi.mocked(drainOnce).mockClear();
    vi.mocked(drainOnce).mockResolvedValueOnce({ status: "drained", processed: 0, remaining: 1, reason: "nothing ready to run" });
    await post();
    await runAfter();
    expect(drainOnce).toHaveBeenCalledTimes(1);
    expect(calls).toBe(0);
  });

  it("a queue cut off with companies ready to run counts as stopped after 2 minutes, not 10, so the next page restarts it", async () => {
    const { queueHealth } = await import("@/lib/admin/health");
    await queueCompanies(2);
    const at = (minAgo: number, processed: number, remaining: number) => {
      const v = { holder: "x", expiresAt: new Date(0), lastRunAt: new Date(Date.now() - minAgo * 60_000), lastResult: { processed, remaining } };
      return baseDb.jobLease.upsert({ where: { name: QUEUE_LEASE }, create: { name: QUEUE_LEASE, ...v }, update: v });
    };
    await at(3, 1, 2);
    expect((await queueHealth()).stuck).toBe(true);
    await at(1, 1, 2);
    expect((await queueHealth()).stuck).toBe(false); // may still be between two slices
    await at(3, 0, 2);
    expect((await queueHealth()).stuck).toBe(false); // nothing ready to run (retry wait, research off): the 10-minute rule
    await at(11, 0, 2);
    expect((await queueHealth()).stuck).toBe(true);
  });
});

describe("the daily check's last step when the queue hand-off is refused (the production failure)", () => {
  it("works one slice of the queue itself (mocked AI), records the refusal with its status, and the alert explains it", async () => {
    await queueCompanies(3);
    const d: ChainDeps = {
      runTick: async () => ({}),
      claim: async () => ({ ok: true }),
      finish: async () => undefined,
      record: (job, t, r) => recordRun(job, t, r),
      recordError,
      aiPaused: async () => false,
      handOff: async () => ({ ok: true, outcome: "accepted", status: 202, host: "abm.test", attempts: 1, ms: 1 }),
      startQueue: async () => ({ ok: false, outcome: "loop", status: 508, host: "abm.test", attempts: 1, ms: 30, detail: "The hosting platform refused another call of the app to itself (loop protection)" }),
      drainHere: async (runId) => { const r = await drainOnce({ runId, budgetMs: 30_000 }); return { processed: r.processed, remaining: r.remaining, reason: r.reason }; },
    };
    const before = await queued();
    await continueChain("agent", "run_chain12345", "https://abm.test", d);
    expect(await queued()).toBeLessThan(before);
    const handoff = await baseDb.runLog.findFirstOrThrow({ where: { job: "Daily check · handoff" } });
    expect(handoff.ok).toBe(false);
    expect(handoff.note).toMatch(/^→ queue loop 508 host=abm\.test attempts=1 run=run_chain12345: .*; ran one slice here instead: [1-9]\d* done, \d+ waiting$/);
    expect((await baseDb.runLog.findFirstOrThrow({ where: { job: "Research queue" } })).note).toMatch(/run=run_chain12345/);
    // The chain alert (45 minutes after core) names the cause and that the slice ran here.
    await baseDb.runLog.create({ data: { job: "Daily check", startedAt: new Date(Date.now() - 2 * 3_600_000), ok: true } });
    for (const s of ["intel", "intent", "market", "agent"]) await baseDb.runLog.create({ data: { job: `Daily check · ${s}`, startedAt: new Date(Date.now() - 3_600_000), ok: true } });
    const [alert] = await chainAlerts();
    expect(alert).toMatchObject({ key: "chain_broken", tone: "warn", title: "The daily check couldn't start the research queue on its own" });
    expect(alert.fix).toMatch(/five calls in a row/);
  }, 60_000);
});

describe("background jobs always get an outcome", () => {
  it("a job cut off by the time limit, or never started, is saved as failed with the reason; others are untouched", async () => {
    const old = new Date(Date.now() - 20 * 60_000);
    const mk = (status: string, at: Date, startedAt: Date | null = null) => baseDb.backgroundJob.create({ data: { kind: "run_account", sellerId: "manch", label: "Research", status, createdAt: at, startedAt } });
    await baseDb.client.create({ data: { id: "manch", name: "Manch" } }).catch(() => undefined);
    const cut = await mk("running", old, old);
    const never = await mk("queued", old);
    const fresh = await mk("running", new Date(), new Date());
    const done = await mk("done", old, old);
    expect(await sweepStaleJobs()).toBe(2);
    const get = (id: string) => baseDb.backgroundJob.findUniqueOrThrow({ where: { id } });
    expect(await get(cut.id)).toMatchObject({ status: "failed", message: expect.stringMatching(/^Cut off/) });
    expect(await get(never.id)).toMatchObject({ status: "failed", message: expect.stringMatching(/^Didn't start/) });
    expect((await get(fresh.id)).status).toBe("running");
    expect((await get(done.id)).status).toBe("done");
    expect(await sweepStaleJobs()).toBe(0); // running it again changes nothing
  });
});

describe("the research-queue alert names the cause", () => {
  it("AI paused: says so and how to resume; AI on and nothing researched for a day: the queue isn't moving", async () => {
    expect(await queueAlerts()).toEqual([]);
    await queueCompanies(2);
    await setAiPaused(true, "ops@trilliantdigital.com");
    const [paused] = await queueAlerts();
    expect(paused).toMatchObject({ key: "queue_waiting", tone: "warn", title: "2 companies are waiting for research: AI is paused" });
    expect(paused.fix).toMatch(/resume AI/);
    await setAiPaused(false, "ops@trilliantdigital.com");
    await db.account.updateMany({ data: { lastRunAt: new Date(Date.now() - 2 * 86_400_000) } });
    const [stuck] = await queueAlerts();
    expect(stuck).toMatchObject({ key: "queue_waiting", tone: "bad", title: "The research queue isn't moving: 2 companies waiting" });
    await db.account.updateMany({ data: { lastRunAt: new Date() } });
    expect(await queueAlerts()).toEqual([]);
  });

  it("companies of a client with research switched off wait on purpose: no alert, however long", async () => {
    await queueCompanies(2);
    const ids = (await db.account.findMany({ select: { sellerId: true }, distinct: ["sellerId"] })).map((a) => a.sellerId);
    expect(ids.length).toBe(1);
    await db.account.updateMany({ data: { lastRunAt: null } });
    expect((await queueAlerts())[0], "research on: the queue is stuck").toMatchObject({ key: "queue_waiting", tone: "bad" });
    await setResearchAllowed(ids[0], false, "ops@trilliantdigital.com");
    try {
      expect(await queueAlerts()).toEqual([]);
      // And the daily check's own slice, which then finds nothing waiting, raises no hand-off alert.
      await baseDb.runLog.create({ data: { job: "Daily check", startedAt: new Date(Date.now() - 2 * 3_600_000), ok: true } });
      for (const st of ["intel", "intent", "market", "agent"]) await baseDb.runLog.create({ data: { job: `Daily check · ${st}`, startedAt: new Date(Date.now() - 3_600_000), ok: true } });
      await baseDb.runLog.create({ data: { job: "Daily check · handoff", ok: false, startedAt: new Date(Date.now() - 3_000_000), note: "→ queue loop 508 host=abm.test attempts=1 run=run_x: The hosting platform refused another call of the app to itself (loop protection); ran one slice here instead: 0 done, 0 waiting" } });
      expect(await chainAlerts()).toEqual([]);
      await baseDb.runLog.create({ data: { job: "Daily check · handoff", ok: false, startedAt: new Date(Date.now() - 2_000_000), note: "→ queue loop 508 host=abm.test attempts=1 run=run_y: refused; ran one slice here instead: 3 done, 4 waiting" } });
      expect((await chainAlerts())[0], "companies still waiting after the slice: shown").toMatchObject({ key: "chain_broken", tone: "warn" });
    } finally {
      await setResearchAllowed(ids[0], true, "ops@trilliantdigital.com");
    }
  });
});
