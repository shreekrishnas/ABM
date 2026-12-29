// Background queue drain. Imports mark companies `queued`; this works through them in
// time-boxed slices that fit a serverless request, and chains the next slice until the
// queue is empty — so a big import finishes even after the person closes the page.
//
//   kickDrain(origin) → POST /api/v1/queue → answers 202 at once → after(): drainOnce()
//                       → more left? kickDrain(origin) again → … → empty: stop
//
// A database lease ("queue") makes sure only one chain runs at a time. A lease that
// outlives its run (crashed function) expires and the next kick takes over. The daily
// tick also kicks the drain, so a broken chain resumes within a day at worst.

import { handOff, logStage, selfBaseUrl, selfToken as handoffSelfToken, type HandoffResult } from "@/lib/pipeline/handoff";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { newContext } from "@/lib/pipeline/context";
import { processQueue, recoverStuckRuns } from "@/lib/pipeline/orchestrator";
import { unscoped } from "@/lib/scope";
import { processLookalikeQueue } from "@/lib/discover/lookalike";
import { INVESTIGATED_ORIGINS } from "@/lib/discover/qualify";

export const QUEUE_LEASE = "queue";
/** Work per slice. Leaves headroom under the route's 60 s maxDuration for the chain call. */
export const SLICE_MS = 45_000;
/** QUEUE_SLICE_MS overrides the slice (capped at the default, so it can't outrun maxDuration). */
export function sliceMs() {
  const v = Number(process.env.QUEUE_SLICE_MS);
  return Number.isFinite(v) && v > 0 ? Math.min(v, SLICE_MS) : SLICE_MS;
}

/**
 * Take the lease if it is free or expired. Atomic: two workers racing for it can't
 * both win (the conditional upsert runs as one statement).
 */
export async function acquireLease(name: string, holder: string, ttlMs: number, now = new Date()): Promise<boolean> {
  const expiresAt = new Date(now.getTime() + ttlMs);
  const n = await db.$executeRaw`
    INSERT INTO "JobLease" ("name", "holder", "expiresAt", "updatedAt")
    VALUES (${name}, ${holder}, ${expiresAt}, ${now})
    ON CONFLICT ("name") DO UPDATE SET "holder" = EXCLUDED."holder", "expiresAt" = EXCLUDED."expiresAt", "updatedAt" = EXCLUDED."updatedAt"
    WHERE "JobLease"."expiresAt" < ${now} OR "JobLease"."holder" = ${holder}`;
  return n === 1;
}

/** Release the lease (only if we still hold it) and record what the run did. */
export async function releaseLease(name: string, holder: string, result: Prisma.InputJsonValue, now = new Date()) {
  await db.jobLease.updateMany({ where: { name, holder }, data: { expiresAt: now, lastRunAt: now, lastResult: result } });
}

export interface DrainResult {
  status: "drained" | "busy" | "idle";
  processed: number;
  remaining: number;
  /** Why a slice did nothing while companies wait (e.g. AI paused), for the run log and alerts. */
  reason?: string | null;
}

/** One slice of queue work under the lease. "busy" means another worker holds it. */
export async function drainOnce(opts: { budgetMs?: number; holder?: string; runId?: string } = {}): Promise<DrainResult> {
  await (await import("@/lib/integration-keys")).syncIntegrationEnv().catch(() => undefined);
  const [accounts, lookalikes] = await Promise.all([
    db.account.count({ where: { pipelineStatus: "queued", mergedIntoId: null } }),
    db.prospectSuggestion.count({ where: { origin: { in: INVESTIGATED_ORIGINS }, researchStatus: "queued" } }),
  ]);
  const queued = accounts + lookalikes;
  if (queued === 0) return { status: "idle", processed: 0, remaining: 0 };
  const holder = opts.holder ?? `drain_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const budgetMs = opts.budgetMs ?? sliceMs();
  if (!(await acquireLease(QUEUE_LEASE, holder, budgetMs + 60_000))) return { status: "busy", processed: 0, remaining: queued };
  let r: { processed: number; remaining: number } = { processed: 0, remaining: queued };
  let reason: string | null = null;
  const startedAt = new Date();
  let failed: string | null = null;
  try {
    // Companies first, then lookalike investigations (they wait for a person anyway).
    const started = Date.now();
    const a: { processed: number; remaining: number; paused?: boolean } = accounts ? await processQueue({ budgetMs, ctx: newContext() }) : { processed: 0, remaining: 0 };
    const left = budgetMs - (Date.now() - started);
    const l = lookalikes && left > 5_000 ? await processLookalikeQueue({ budgetMs: left }) : { processed: 0, remaining: lookalikes };
    r = { processed: a.processed + l.processed, remaining: a.remaining + l.remaining };
    // A slice that did nothing says why, instead of a silent "0 done".
    if (!r.processed && r.remaining) reason = a.paused ? "AI is paused" : "nothing ready to run: waiting for a retry time, a paused client, or research switched off";
    return { status: "drained", processed: r.processed, remaining: r.remaining, reason };
  } catch (e) {
    failed = e instanceof Error ? e.message : String(e);
    throw e;
  } finally {
    await releaseLease(QUEUE_LEASE, holder, { processed: r.processed, remaining: r.remaining });
    const { recordRun } = await import("@/lib/admin/ops");
    const note = [failed, reason && `waiting: ${reason}`, opts.runId && `run=${opts.runId}`].filter(Boolean).join(" · ") || null;
    await recordRun("Research queue", startedAt, { ok: !failed, processed: r.processed, remaining: r.remaining, note });
    logStage({ step: "queue", state: failed ? "failed" : "slice_done", processed: r.processed, remaining: r.remaining, ...(reason ? { reason } : {}), ...(failed ? { error: failed.slice(0, 160) } : {}), ...(opts.runId ? { runId: opts.runId } : {}) });
  }
}

/**
 * How long one queue request keeps starting new slices before handing off (maxDuration is 300 s).
 * A company that starts near the end can take a minute or two of live research, so stop starting
 * new ones well before the limit.
 */
export const KEEP_WORKING_MS = 120_000;
/** QUEUE_KEEP_WORKING_MS shortens it (capped at the default, so it can't outrun maxDuration). */
export function keepWorkingMs() {
  const v = Number(process.env.QUEUE_KEEP_WORKING_MS);
  return Number.isFinite(v) && v > 0 ? Math.min(v, KEEP_WORKING_MS) : KEEP_WORKING_MS;
}

/** Should the chain call itself again? Only when there is work left and the slice made progress. */
export function shouldContinue(r: DrainResult) {
  return r.status === "drained" && r.remaining > 0 && r.processed > 0;
}

/** The secret the drain uses to call its own route. */
export function selfToken() {
  return handoffSelfToken();
}

/**
 * Start (or continue) the background chain on its own request: POST /api/v1/queue, which answers 202
 * at once and works after responding. The answer is read like any hand-off of the daily check
 * (protected page, refused secret, platform loop limit, timeout…), so a failure says why.
 * `APP_URL` overrides the origin (e.g. when preview deployments are password-protected).
 */
export async function startDrain(origin: string | null | undefined, runId?: string): Promise<HandoffResult> {
  const base = selfBaseUrl(origin, "origin");
  if (!base) return { ok: false, outcome: "client_error", status: null, host: "", attempts: 0, ms: 0, detail: "No address to call (set APP_URL)" };
  return handOff({ url: `${base}/api/v1/queue`, runId: runId ?? "", timeoutMs: 10_000, retryDelayMs: 2_000 });
}

/** startDrain, for callers that only need to know whether it started. */
export async function kickDrain(origin: string | null | undefined, runId?: string): Promise<boolean> {
  return (await startDrain(origin, runId).catch(() => null))?.ok ?? false;
}

/**
 * Companies whose run was cut off (a timed-out request) stay "running" with nobody on them.
 * Put them back in the queue so they resume; otherwise, with nothing else queued, no worker
 * would ever start and they would stay stuck.
 */
export function requeueCutOffRuns(): Promise<number> {
  return unscoped(() => recoverStuckRuns(newContext()));
}

/** For the status panel: how much is waiting and whether a worker is on it. */
export async function queueStatus(now = new Date()) {
  const [accounts, lookalikes, running, lease] = await Promise.all([
    db.account.count({ where: { pipelineStatus: "queued", mergedIntoId: null } }),
    db.prospectSuggestion.count({ where: { origin: { in: INVESTIGATED_ORIGINS }, researchStatus: "queued" } }),
    db.account.count({ where: { pipelineStatus: "running", mergedIntoId: null } }),
    db.jobLease.findUnique({ where: { name: QUEUE_LEASE } }),
  ]);
  const queued = accounts + lookalikes;
  const last = (lease?.lastResult ?? null) as { processed?: number; remaining?: number } | null;
  return {
    queued,
    running,
    working: Boolean(lease && lease.expiresAt > now),
    lastRunAt: lease?.lastRunAt ?? null,
    lastProcessed: last?.processed ?? null,
    lastRemaining: last?.remaining ?? null,
  };
}
