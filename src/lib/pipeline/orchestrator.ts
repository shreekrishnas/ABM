// Runs accounts through stages 2–11. Stages 12–13 are event-driven (sends,
// signals, replies). Every outcome — pass, stop, budget, crash — is recorded.

import { syncApolloVisitors } from "@/lib/web/apollo-sync";
import type { Account } from "@prisma/client";
import { db } from "@/lib/db";
import { unscoped } from "@/lib/scope";
import { CONFIG } from "@/lib/config";
import { BudgetExceeded, budgetFor, logEvent, newContext, openReview, spentUsd, StopRun, type RunContext } from "./context";
import { s02CleanNormalize, s03FitTier, s04Identity } from "./stages/data";
import { gapSearch, s05ResearchPlan, s06AccountResearch, s07AccountTwin } from "./stages/research";
import { fillGaps } from "@/lib/research/intake";
import { s08BuyingGroup, s09Enrichment } from "./stages/people";
import { s10Readiness, s11DraftReview } from "./stages/outreach";
import { escalateOverdue, recomputeAccount, sendApproved, tickSequences } from "./stages/engagement";
import { maybeGenerateInsights } from "@/lib/brain/insights";
import { publish } from "@/lib/brain/bus";
import { decide } from "@/lib/brain/decisions";
import { readIntent } from "@/lib/brain/intent";
import { latestBrief } from "@/lib/brain/strategist";
import { ensureSellerPacks, loadSeller, sellerContext, withSeller } from "@/lib/seller";
import { isTriggerKey } from "@/lib/research/keys";
import { evidenceQuality } from "./gates";
import { liveEvidence } from "./stages/research";
import { recordError } from "@/lib/admin/errors";
import { validatedConclusions } from "@/lib/brain/investigate";

type StageFn = (a: Account, ctx: RunContext) => Promise<Account>;

const LINEAR: [number, StageFn][] = [
  // Stage 2 includes the intake gap fill: research what the import left out before fit and identity run.
  [2, async (a, ctx) => fillGaps(await s02CleanNormalize(a, ctx), ctx, gapSearch)],
  [3, s03FitTier],
  [4, s04Identity],
  [5, (a, ctx) => s05ResearchPlan(a, ctx, "initial")],
  [6, (a, ctx) => s06AccountResearch(a, ctx, { pass: "main" })],
  [7, (a, ctx) => s07AccountTwin(a, ctx)],
  [8, s08BuyingGroup],
  [9, s09Enrichment],
];

export interface RunResult {
  accountId: string;
  status: "done" | "blocked" | "error" | "skipped";
  reachedStage: number;
  reason: string;
  runId: string;
}

const LOCK_TTL_MS = 10 * 60_000;

/** Automatic retries for temporary failures: at most this many, with growing waits. */
export const RETRY = { max: 3, baseMs: 15 * 60_000 };

/** Rate limits, provider outages, timeouts and dropped connections pass on their own; anything else needs a person. */
export function isTransient(message: string): boolean {
  return /\b(429|50[0-9])\b|rate.?limit|too many requests|timed? ?out|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|fetch failed|socket hang up|network|overloaded|temporarily unavailable/i.test(message);
}

/** Wait before retry n (1-based): 15 min, 30 min, 60 min… with ±20% jitter so retries don't bunch up. */
export function retryDelayMs(n: number, rand = Math.random()): number {
  return Math.round(RETRY.baseMs * 2 ** (n - 1) * (0.8 + 0.4 * rand));
}

/**
 * Re-research a company from scratch: bad news found earlier is set aside (kept, flagged, for
 * the record) and asked again under the current rules; a rule-out that came from bad news is
 * lifted, and the company is queued from the research plan.
 */
export async function prepareReResearch(accountId: string, now = new Date()): Promise<boolean> {
  const a = await db.account.findUnique({ where: { id: accountId }, select: { id: true, stage: true, disqualifyReason: true } });
  if (!a) return false;
  return unscoped(async () => {
    await db.evidence.updateMany({ where: { accountId, isNegative: true, flagged: false }, data: { flagged: true, flagReason: "Set aside: re-researched under the current rules" } });
    await db.reviewItem.updateMany({ where: { accountId, status: "open", type: { in: ["possible_blocker", "proposed_rejection"] } }, data: { status: "resolved", resolution: "Re-researched", resolvedAt: now } });
    // A rule-out (or a pending proposal) that came from bad news is lifted with it.
    const fromBadNews = Boolean(a.disqualifyReason?.startsWith("Negative evidence"));
    const lift = (a.stage === "DISQUALIFIED" && fromBadNews) || a.stage === "WATCH";
    if (a.stage === "WATCH") await db.watchlistEntry.updateMany({ where: { accountId, status: { in: ["waiting", "due"] } }, data: { status: "cancelled" } });
    await db.account.update({
      where: { id: accountId },
      // From the identity check: people's emails are re-checked too, then the research plan.
      data: { pipelineStatus: "queued", queuedFromStage: 4, nextRetryAt: null, retryCount: 0, lastError: null, followupUsed: false, ...(lift ? { stage: "UNAWARE", disqualifyReason: null } : fromBadNews ? { disqualifyReason: null } : {}) },
    });
    return true;
  });
}

/**
 * A run cut off by the host's time limit leaves its company marked "running" with nobody on it.
 * Once its lock has expired, put it back in the queue from the step after the last one it
 * finished; steps are idempotent, so nothing is done twice.
 */
export async function recoverStuckRuns(ctx: RunContext): Promise<number> {
  const stuck = await db.account.findMany({ where: { pipelineStatus: "running", mergedIntoId: null, OR: [{ lastRunAt: null }, { lastRunAt: { lt: new Date(ctx.now.getTime() - LOCK_TTL_MS) } }] }, select: { id: true, pipelineStage: true } });
  for (const a of stuck) {
    const from = Math.max(2, a.pipelineStage + 1);
    const r = await db.account.updateMany({ where: { id: a.id, pipelineStatus: "running" }, data: { pipelineStatus: "queued", queuedFromStage: from, nextRetryAt: null } });
    if (r.count) await logEvent(ctx, { accountId: a.id, stage: from, step: "orchestrator.recover", outcome: "info", reason: `Run was cut off; resuming from step ${from}` });
  }
  return stuck.length;
}

async function acquireLock(accountId: string, now: Date): Promise<boolean> {
  const r = await db.account.updateMany({
    where: { id: accountId, mergedIntoId: null, OR: [{ pipelineStatus: { not: "running" } }, { lastRunAt: { lt: new Date(now.getTime() - LOCK_TTL_MS) } }] },
    data: { pipelineStatus: "running", lastRunAt: now, queuedFromStage: null },
  });
  return r.count === 1;
}

/**
 * Run one account from `fromStage` (default: the stage after the last completed
 * one) through drafting. Re-running a finished account is a no-op unless
 * `fromStage` is given.
 */
export async function runAccount(accountId: string, opts: { fromStage?: number; ctx?: RunContext; reason?: "initial" | "refresh" | "intent_surge" } = {}): Promise<RunResult> {
  // The viewer must be able to see the company; the run itself is background work across the workspace.
  const found = await db.account.findUnique({ where: { id: accountId }, select: { sellerId: true } });
  if (!found) return { accountId, status: "error", reachedStage: 0, reason: "Account not found", runId: (opts.ctx ?? newContext()).runId };
  return unscoped(() => runAccountUnscoped(accountId, found, opts));
}

async function runAccountUnscoped(accountId: string, found: { sellerId: string }, opts: { fromStage?: number; ctx?: RunContext; reason?: "initial" | "refresh" | "intent_surge" }): Promise<RunResult> {
  const ctx = opts.ctx ?? newContext();
  // Seller context module: the account's seller pack becomes the brain's identity for the whole run.
  let sellerOk = true;
  await ensureSellerPacks();
  try {
    loadSeller(found.sellerId);
  } catch (e) {
    sellerOk = false;
    await logEvent(ctx, { accountId, stage: 1, step: "seller.context", outcome: "error", reason: e instanceof Error ? e.message : String(e) });
  }
  if (!sellerOk) return { accountId, status: "error", reachedStage: 0, reason: `Seller pack "${found.sellerId}" missing or invalid`, runId: ctx.runId };
  return withSeller(found.sellerId, () => runWithSeller(accountId, opts, ctx));
}

/** Main brain: plans the run, runs the modules in order, resolves conflicts, enforces loop caps and budget. */
async function runWithSeller(accountId: string, opts: { fromStage?: number; reason?: "initial" | "refresh" | "intent_surge" }, ctx: RunContext): Promise<RunResult> {
  let account = await db.account.findUnique({ where: { id: accountId } });
  if (!account) return { accountId, status: "error", reachedStage: 0, reason: "Account not found", runId: ctx.runId };
  if (account.mergedIntoId) return { accountId, status: "skipped", reachedStage: account.pipelineStage, reason: "Merged into another account", runId: ctx.runId };
  if (["CUSTOMER", "OPPORTUNITY"].includes(account.stage) && !opts.fromStage)
    return { accountId, status: "skipped", reachedStage: account.pipelineStage, reason: `Account is ${account.stage.toLowerCase()}`, runId: ctx.runId };

  const from = opts.fromStage ?? Math.max(2, account.pipelineStage + 1);
  if (from > 11) return { accountId, status: "skipped", reachedStage: account.pipelineStage, reason: "Already through drafting", runId: ctx.runId };
  if (!(await acquireLock(accountId, ctx.now))) return { accountId, status: "skipped", reachedStage: account.pipelineStage, reason: "Already running", runId: ctx.runId };

  let stage = from;
  const sc = sellerContext();
  await publish(ctx, { type: "seller.context", module: "seller_context", accountId, payload: { sellerId: sc.pack.id, version: sc.version, seller: sc.pack.name } });
  await publish(ctx, {
    type: "run.planned", module: "main_brain", accountId,
    payload: { fromStage: from, modules: LINEAR.filter(([n]) => n >= from).map(([n]) => MODULE_OF[n]).concat(from <= 11 ? ["readiness_gate", "writer", "critic_panel", "rewriter"] : []), budgetUsd: budgetFor(account.tier), loopCaps: CONFIG.loops, reason: opts.reason ?? "initial" },
  });
  try {
    for (const [n, fn] of LINEAR) {
      if (n < from) continue;
      stage = n;
      account = n === 5 && opts.reason ? await s05ResearchPlan(account, ctx, opts.reason) : await fn(account, ctx);
      account = await db.account.update({ where: { id: accountId }, data: { pipelineStage: n } });
      account = await afterModule(n, account, ctx);
    }

    if (from <= 10) {
      stage = 10;
      let r = await s10Readiness(account, ctx);
      await publish(ctx, { type: "readiness.decided", module: "readiness_gate", accountId, payload: { ready: r.ready, reResearch: r.reResearch } });
      if (r.reResearch) {
        // Loop 1: one targeted re-research pass on the trigger question, then decide again.
        account = await db.account.update({ where: { id: accountId }, data: { followupUsed: true } });
        await s06AccountResearch(account, ctx, { pass: "followup", keys: ["trigger"] });
        account = await s07AccountTwin(account, ctx, { allowReopen: false, investigate: false });
        r = await s10Readiness(account, ctx);
        if (r.reResearch) throw new StopRun("Evidence still weak after re-research");
      }
      account = await db.account.update({ where: { id: accountId }, data: { pipelineStage: 10 } });
    }

    stage = 11;
    account = await s11DraftReview(account, ctx);
    account = await db.account.update({ where: { id: accountId }, data: { pipelineStage: 11, pipelineStatus: "done", retryCount: 0, nextRetryAt: null, lastError: null } });
    await recomputeAccount(accountId, ctx);
    await publish(ctx, { type: "run.finished", module: "main_brain", accountId, payload: { status: "done", reachedStage: 11 } });
    return { accountId, status: "done", reachedStage: 11, reason: "Drafts queued", runId: ctx.runId };
  } catch (e) {
    await publish(ctx, { type: "run.finished", module: "main_brain", accountId, payload: { status: e instanceof StopRun || e instanceof BudgetExceeded ? "blocked" : "error", reachedStage: stage, reason: e instanceof Error ? e.message.slice(0, 200) : e instanceof StopRun ? e.reason : String(e) } }).catch(() => undefined);
    if (e instanceof StopRun) {
      await db.account.update({ where: { id: accountId }, data: { pipelineStatus: "blocked", pipelineStage: Math.max(stage - 1, 1) } });
      await logEvent(ctx, { accountId, stage, step: "orchestrator.stop", outcome: "block", reason: e.reason });
      return { accountId, status: "blocked", reachedStage: stage, reason: e.reason, runId: ctx.runId };
    }
    if (e instanceof BudgetExceeded) {
      await db.account.update({ where: { id: accountId }, data: { pipelineStatus: "blocked", pipelineStage: Math.max(stage - 1, 1) } });
      await openReview({ type: "budget_exceeded", stage, accountId, reason: e.message, payload: { spentUsd: e.spentUsd, capUsd: e.capUsd } });
      await logEvent(ctx, { accountId, stage, step: "orchestrator.budget", outcome: "block", reason: e.message });
      return { accountId, status: "blocked", reachedStage: stage, reason: e.message, runId: ctx.runId };
    }
    const msg = e instanceof Error ? e.message : String(e);
    await recordError(`pipeline stage ${stage}`, e, `company ${accountId}`);
    const done = Math.max(stage - 1, 1);
    const tries = account?.retryCount ?? 0;
    if (isTransient(msg) && tries < RETRY.max) {
      // Temporary failure: queue the company to resume at the failed stage after a wait.
      const n = tries + 1;
      const at = new Date(ctx.now.getTime() + retryDelayMs(n));
      await db.account.update({ where: { id: accountId }, data: { pipelineStatus: "queued", queuedFromStage: stage, pipelineStage: done, retryCount: n, nextRetryAt: at, lastError: msg.slice(0, 500) } });
      await logEvent(ctx, { accountId, stage, step: "orchestrator.retry", outcome: "info", reason: `Temporary failure (${msg.slice(0, 200)}) — retry ${n} of ${RETRY.max} from stage ${stage} after ${at.toISOString()}` });
      return { accountId, status: "error", reachedStage: stage, reason: `Retrying: ${msg}`, runId: ctx.runId };
    }
    await db.account.update({ where: { id: accountId }, data: { pipelineStatus: "error", pipelineStage: done, nextRetryAt: null, lastError: msg.slice(0, 500) } });
    await logEvent(ctx, { accountId, stage, step: "orchestrator.error", outcome: "error", reason: msg.slice(0, 500) });
    if (isTransient(msg)) {
      await openReview({ type: "retry_exhausted", stage, accountId, reason: `Still failing after ${RETRY.max} automatic retries at stage ${stage}: ${msg.slice(0, 200)}`, payload: { retries: tries } });
    }
    return { accountId, status: "error", reachedStage: stage, reason: msg, runId: ctx.runId };
  }
}

const MODULE_OF: Record<number, string> = { 2: "intake", 3: "fit", 4: "contact_verifier", 5: "planner", 6: "search_router+extractor", 7: "evidence_judge+account_twin+strategist", 8: "buying_group", 9: "contact_verifier" };

/** What each module reports on the bus, and the main brain's conflict rule after the strategist. */
async function afterModule(n: number, account: Account, ctx: RunContext): Promise<Account> {
  if (n === 3) await publish(ctx, { type: "fit.scored", module: "fit", accountId: account.id, payload: { fit: account.fitScore, tier: account.tier } });
  if (n === 6) await publish(ctx, { type: "research.done", module: "search_router", accountId: account.id, payload: { facts: await db.evidence.count({ where: { accountId: account.id, supersededById: null, flagged: false } }) } });
  if (n !== 7) return account;
  const evidence = await liveEvidence(account.id);
  const triggers = evidence.filter((e) => isTriggerKey(e.key));
  const q = evidenceQuality(triggers.map((t) => ({ status: t.status, publishedAt: t.publishedAt, sourceUrl: t.sourceUrl, fingerprint: t.fingerprint })), ctx.now, (await validatedConclusions(account.id)).length);
  let intent = await readIntent(account.id, ctx.now);
  // Hot buying signals upgrade the tier to T1 and earn the deep dive now (once per run).
  if (intent.level === "hot" && account.tier !== "T1" && !account.tierLocked) {
    const from = account.tier;
    account = await db.account.update({ where: { id: account.id }, data: { tier: "T1" } });
    await logEvent(ctx, { accountId: account.id, stage: 7, step: "fit_tier.intent_upgrade", outcome: "pass", reason: `Upgraded ${from ?? "—"} → T1: buying intent is hot (${intent.score}: ${intent.families.join(", ")})` });
    await decide(ctx, { module: "main_brain", question: `Should ${account.name} get T1 attention?`, choice: `Upgrade ${from} → T1 and run the deep dive`, caseFor: intent.whyNow ?? intent.explain, caseAgainst: `Company size alone put it at ${from}`, evidenceFor: intent.signals.flatMap((s) => s.refs).slice(0, 10), confidence: Math.min(0.95, intent.score / 100), autonomy: "acted", accountId: account.id });
    account = await s05ResearchPlan(account, ctx, "refresh");
    account = await s06AccountResearch(account, ctx, { pass: "main" });
    account = await s07AccountTwin(account, ctx);
    intent = await readIntent(account.id, ctx.now);
  }
  await publish(ctx, { type: "intent.scored", module: "intent_engine", accountId: account.id, payload: { score: intent.score, level: intent.level, families: intent.families, whyNow: intent.whyNow } });
  await publish(ctx, { type: "evidence.judged", module: "evidence_judge", accountId: account.id, payload: { strong: q.strong, verified: q.verified, usable: q.usable } });
  const brief = await latestBrief(account.id);
  if (!brief) return account;
  await publish(ctx, { type: "brief.ready", module: "strategist", accountId: account.id, payload: { verdict: brief.verdict, painPoints: brief.painPoints.length } });
  // Conflict: the strategist is upbeat but the evidence judge is not. The weaker verdict wins until re-research.
  if (brief.verdict === "strong" && !q.strong) {
    await publish(ctx, { type: "verdict.conflict", module: "main_brain", accountId: account.id, payload: { strategist: "strong", evidenceJudge: "weak", winner: "evidence_judge" } });
    await decide(ctx, {
      module: "main_brain", question: `Is ${account.name} ready for outreach?`, choice: "Not yet — the weaker verdict (evidence) wins until re-research",
      caseFor: `Strategist: ${brief.verdictWhy}`, caseAgainst: `Evidence judge: only ${q.verified} verified / ${q.usable} usable trigger(s) in ${CONFIG.readiness.triggerWindowDays} days`,
      evidenceFor: brief.whyNow?.factIds ?? [], evidenceAgainst: triggers.map((t) => t.id), confidence: 0.6, autonomy: "acted", accountId: account.id,
    });
  }
  return account;
}

export async function runBatch(accountIds: string[], ctx: RunContext = newContext()) {
  const results: RunResult[] = [];
  for (const id of accountIds) results.push(await runAccount(id, { ctx }));
  return results;
}

/** Due watchlist entries go back to stage 5 with loop counters reset. */
export async function processWatchlist(ctx: RunContext = newContext()) {
  // Re-checks only for clients with live research on; the others wait on the watchlist.
  const on = await (await import("@/lib/admin/research-clients")).researchOnIds();
  const due = await db.watchlistEntry.findMany({ where: { status: { in: ["waiting", "due"] }, recheckAt: { lte: ctx.now }, account: { sellerId: { in: on } } } });
  const results: RunResult[] = [];
  for (const w of due) {
    await db.watchlistEntry.update({ where: { id: w.id }, data: { status: "processed" } });
    await db.account.update({ where: { id: w.accountId }, data: { followupUsed: false, reopenUsed: false, stage: "RECYCLED", pipelineStatus: "idle" } });
    await logEvent(ctx, { accountId: w.accountId, stage: 5, step: "research_plan.refresh_trigger", outcome: "info", reason: `Watchlist re-check due: ${w.reason}` });
    results.push(await runAccount(w.accountId, { fromStage: 5, ctx, reason: "refresh" }));
  }
  return results;
}

/** Intent surge on a watched account pulls it back into research early. */
export async function processIntent(ctx: RunContext = newContext()) {
  // No real intent provider: no scores, no surges, no re-runs.
  if (ctx.adapters.intent.connected === false) return [];
  const on = await (await import("@/lib/admin/research-clients")).researchOnIds();
  const watched = await db.account.findMany({ where: { stage: { in: ["WATCH", "RECYCLED"] }, mergedIntoId: null, domain: { not: null }, sellerId: { in: on } } });
  const results: RunResult[] = [];
  for (const a of watched) {
    const i = await ctx.adapters.intent.intent(a.domain!);
    await db.account.update({ where: { id: a.id }, data: { intentScore: i.score } });
    if (i.score >= CONFIG.intent.surgeThreshold) {
      // Negative-evidence watches (layoffs) are not overridden by intent.
      const negativeWatch = await db.watchlistEntry.findFirst({ where: { accountId: a.id, status: "waiting", reason: { contains: "layoffs" } } });
      if (negativeWatch) continue;
      await db.signal.create({ data: { accountId: a.id, type: "intent_surge", points: CONFIG.engagement.points.intent_surge, anonymous: true, source: "intent_provider", detail: i.topics.join(", ") } });
      await db.watchlistEntry.updateMany({ where: { accountId: a.id, status: "waiting" }, data: { status: "cancelled" } });
      await db.account.update({ where: { id: a.id }, data: { followupUsed: false, reopenUsed: false, pipelineStatus: "idle" } });
      await logEvent(ctx, { accountId: a.id, stage: 5, step: "research_plan.refresh_trigger", outcome: "info", reason: `Intent surge ${i.score} (${i.topics.join(", ") || "category"}) — re-researching early` });
      results.push(await runAccount(a.id, { fromStage: 5, ctx, reason: "intent_surge" }));
    }
  }
  return results;
}

/**
 * Work through accounts queued by imports, within a time budget so it fits a
 * serverless request. Call repeatedly until `remaining` is 0. Accounts sales
 * already owns (opportunity / customer) are updated but not re-run.
 */
export async function processQueue(opts: { batchId?: string; budgetMs?: number; max?: number; ctx?: RunContext } = {}) {
  return unscoped(() => processQueueUnscoped(opts));
}

async function processQueueUnscoped(opts: { batchId?: string; budgetMs?: number; max?: number; ctx?: RunContext }) {
  const ctx = opts.ctx ?? newContext();
  // AI paused by a Super Admin: leave everything queued, run nothing.
  const { aiPause } = await import("@/lib/admin/ai-pause");
  if (await aiPause()) return { processed: 0, results: [] as RunResult[], remaining: await db.account.count({ where: { pipelineStatus: "queued", mergedIntoId: null } }), paused: true };
  await recoverStuckRuns(ctx);
  // Companies stopped only because research couldn't run (AI or search down) go back in the queue once a day.
  if (!opts.batchId) {
    const waiting = await db.account.findMany({
      where: { mergedIntoId: null, sellerId: { in: await (await import("@/lib/admin/research-clients")).researchOnIds() }, pipelineStatus: { notIn: ["queued", "running"] }, disqualifyReason: { contains: "research couldn't run" }, updatedAt: { lte: new Date(ctx.now.getTime() - 86_400_000) } },
      select: { id: true }, take: 50, orderBy: { updatedAt: "asc" },
    });
    if (waiting.length) await db.account.updateMany({ where: { id: { in: waiting.map((w) => w.id) } }, data: { pipelineStatus: "queued", queuedFromStage: 2, nextRetryAt: null, retryCount: 0 } });
  }
  const deadline = Date.now() + (opts.budgetMs ?? 40_000);
  // Companies waiting out a retry delay are skipped until their time comes.
  // Companies of a paused or archived client stay queued until it is active again.
  const { stoppedClientIds } = await import("@/lib/admin/client-status");
  const stopped = await stoppedClientIds();
  // Only clients with live research on are worked; the others' companies stay queued, untouched.
  const { researchOnIds } = await import("@/lib/admin/research-clients");
  const on = (await researchOnIds()).filter((id) => !stopped.includes(id));
  const where = { pipelineStatus: "queued", mergedIntoId: null, OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: ctx.now } }], sellerId: { in: on }, ...(opts.batchId ? { lastImportBatchId: opts.batchId } : {}) };
  const results: RunResult[] = [];
  while (Date.now() < deadline && results.length < (opts.max ?? 500)) {
    const next = await db.account.findFirst({ where, orderBy: { updatedAt: "asc" } });
    if (!next) break;
    if (["CUSTOMER", "OPPORTUNITY"].includes(next.stage)) {
      await db.account.update({ where: { id: next.id }, data: { pipelineStatus: "done", queuedFromStage: null } });
      await logEvent(ctx, { accountId: next.id, stage: 1, step: "data_input.queue", outcome: "info", reason: `Updated by import; not re-run because the account is ${next.stage.toLowerCase()} (sales owns it)` });
      results.push({ accountId: next.id, status: "skipped", reachedStage: next.pipelineStage, reason: "Owned by sales", runId: ctx.runId });
      continue;
    }
    const r = await runAccount(next.id, { fromStage: next.queuedFromStage ?? 2, ctx });
    if (r.status === "skipped" && r.reason === "Already running") {
      // Another worker has it; don't spin on the same account.
      await db.account.updateMany({ where: { id: next.id, pipelineStatus: "queued" }, data: { updatedAt: new Date() } });
    }
    results.push(r);
  }
  const remaining = await db.account.count({ where });
  if (opts.batchId) {
    const batch = await db.importBatch.findUnique({ where: { id: opts.batchId } });
    if (batch) {
      await db.importBatch.update({
        where: { id: batch.id },
        data: { processed: Math.max(0, batch.toProcess - remaining), ...(remaining === 0 && batch.status === "processing" ? { status: "done", finishedAt: new Date() } : {}) },
      });
    }
  } else if (remaining === 0) {
    await db.importBatch.updateMany({ where: { status: "processing" }, data: { status: "done", finishedAt: new Date() } });
  }
  return { processed: results.length, remaining, results };
}

/** The scheduler's job: what a cron would run every few minutes. */
export async function tick(ctx: RunContext = newContext()) {
  return unscoped(() => tickUnscoped(ctx));
}

async function tickUnscoped(ctx: RunContext) {
  await ensureSellerPacks();
  const queue = await processQueue({ ctx, budgetMs: 30_000 });
  const sequences = await tickSequences(ctx);
  const sent = await sendApproved(ctx);
  const { aiPause } = await import("@/lib/admin/ai-pause");
  const paused = Boolean(await aiPause());
  // Re-runs, insights and the market scan use the AI: skipped while it is paused.
  const watch = paused ? [] : await processWatchlist(ctx);
  const escalated = await escalateOverdue(ctx);
  const insights = paused ? false : await maybeGenerateInsights(ctx);
  // Daily prospecting for every client with live research on (news scan, careers job lists,
  // re-checks), ranked into "Recommended today". Replaces the scan that only ran for the default client.
  const market = paused ? false : await (await import("@/lib/discover/daily")).runDailyProspecting(ctx).catch(() => false);
  const visitors = await (await import("@/lib/web/apollo-sync")).dailyVisitorPull(ctx);
  return { queue: { processed: queue.processed, remaining: queue.remaining }, sequences, sent, watchlist: watch.length, escalated, insights, market, visitors };
}

/**
 * The daily check split into steps that each fit well inside one request (the single run
 * timed out at 300s on busy days). The tick route runs one step, then calls itself for the next.
 */
export const TICK_STEPS = ["core", "intel", "intent", "market", "agent"] as const;
export type TickStep = (typeof TICK_STEPS)[number];

export async function tickStep(step: TickStep, ctx: RunContext = newContext()) {
  return unscoped(async () => {
    const { aiPause } = await import("@/lib/admin/ai-pause");
    const paused = Boolean(await aiPause());
    if (step === "core") {
      await ensureSellerPacks();
      const queue = await processQueue({ ctx, budgetMs: 30_000 });
      const sequences = await tickSequences(ctx);
      const sent = await sendApproved(ctx);
      const escalated = await escalateOverdue(ctx);
      const visitors = await (await import("@/lib/web/apollo-sync")).dailyVisitorPull(ctx);
      // Emails Apollo's sequences sent: read and recorded (never sent from here), at most hourly.
      const apolloEmails = await (await import("@/lib/email/apollo-emails")).scheduledApolloEmailSync(ctx);
      return { queue: { processed: queue.processed, remaining: queue.remaining }, sequences, sent, escalated, visitors, apolloEmails };
    }
    if (step === "intel") {
      const watch = paused ? [] : await processWatchlist(ctx);
      const insights = paused ? false : await maybeGenerateInsights(ctx);
      return { watchlist: watch.length, insights };
    }
    if (step === "intent") return { intentReruns: (await processIntent(ctx)).length };
    if (step === "agent") {
      // Vega Level 1, for clients that switched it on.
      const reports = await (await import("@/lib/agent/loop")).runLoop(ctx.now);
      return { vega: reports.map((r) => ({ client: r.sellerId, ran: r.ran.length, skipped: r.skipped ?? null })) };
    }
    const market = paused ? false : await (await import("@/lib/discover/daily")).runDailyProspecting(ctx).catch(() => false);
    return { market };
  });
}

export async function budgetSummary(account: Account) {
  return { spentUsd: await spentUsd(account.id), capUsd: budgetFor(account.tier) };
}
