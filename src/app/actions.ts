"use server";

// Server actions used by the UI. Every input is validated with zod; every
// mutation revalidates the pages that show it.

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { baseDb } from "@/lib/db-base";
import { requireClientId } from "@/lib/scope";
import { finishBatch, importChunk, ingestRows, startBatch, type BatchStats } from "@/lib/pipeline/ingest";
import { analyzeMapping } from "@/lib/import/fields";
import { prepareReResearch, runAccount, tick, processIntent, processQueue } from "@/lib/pipeline/orchestrator";
import { newContext } from "@/lib/pipeline/context";
import { acknowledgeHandoff, recordOutcome, recordReply, recordSignal, s13Handoff, sendApproved, stopAccountAutomation } from "@/lib/pipeline/stages/engagement";
import { eraseContact } from "@/lib/pipeline/gdpr";
import { decider, refresh, requestOrigin, startBackgroundQueue, str, logAction } from "@/lib/action-utils";
import { kickDrain, queueStatus, requeueCutOffRuns } from "@/lib/queue/drain";

export type ActionState = { ok: boolean; message: string } | null;

/** The signed-in person's email, for "added by" and "started by" records. */
async function whoAmI(): Promise<string | null> {
  const { getMe } = await import("@/lib/me");
  return (await getMe())?.email ?? null;
}


// ── Pipeline ──

/** Run the pipeline for one company in the background: the button answers at once, the top bar follows it. */
export async function runAccountAction(accountId: string, fromStage?: number): Promise<ActionState> {
  await logAction("company.run", { accountId });
  // The scoped read is the access check.
  const a = await db.account.findUnique({ where: { id: accountId }, select: { name: true, sellerId: true } });
  if (!a) return { ok: false, message: "Company not found" };
  const { researchAllowed } = await import("@/lib/admin/research-clients");
  if (a.sellerId !== "test" && !(await researchAllowed(a.sellerId))) return { ok: false, message: "Live research is not available for this account right now." };
  const { startJob } = await import("@/lib/jobs");
  return startJob("run_account", { sellerId: a.sellerId, accountId, label: `Run pipeline: ${a.name}`, params: fromStage != null ? { fromStage } : {}, createdBy: await decider() });
}

/** Re-research one company, or every company, from scratch in the background. */
export async function reResearchAction(accountId?: string): Promise<ActionState> {
  await logAction("company.re_research", { accountId: accountId ?? null, detail: accountId ? null : "every company" });
  const ids = accountId ? [accountId] : (await db.account.findMany({ where: { mergedIntoId: null, stage: { notIn: ["CUSTOMER", "OPPORTUNITY"] } }, select: { id: true } })).map((a) => a.id);
  let n = 0;
  for (const id of ids) if (await prepareReResearch(id)) n++;
  if (n) await startBackgroundQueue();
  refresh("/", "/accounts", "/pipeline", "/review", ...(accountId ? [`/accounts/${accountId}`] : []));
  return { ok: n > 0, message: n ? `Re-researching ${n} compan${n === 1 ? "y" : "ies"} in the background; results appear in a few minutes` : "Company not found" };
}

/** Bulk: re-research the companies ticked in a list. */
/** One bulk change to the ticked companies: owner, priority, outreach pause, or relationship. */
export async function bulkCompaniesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const op = str(fd, "op") ?? "";
  const ids = fd.getAll("ids").filter((v): v is string => typeof v === "string").slice(0, 500);
  if (op === "research") return reResearchSelectedAction(_, fd);
  await logAction(`company.bulk_${op || "update"}`, { detail: `${ids.length} companies` });
  if (!ids.length) return { ok: false, message: "Tick at least one company" };
  const where = { id: { in: ids } };
  let r: { count: number };
  if (op === "owner") {
    const owner = str(fd, "ownerId");
    r = await db.account.updateMany({ where, data: { ownerId: owner && owner !== "none" ? owner : null } });
  } else if (op === "priority") {
    const t = str(fd, "tier");
    if (t === "auto") r = await db.account.updateMany({ where, data: { tierLocked: false } });
    else if (t === "T1" || t === "T2" || t === "T3") r = await db.account.updateMany({ where, data: { tier: t, tierLocked: true } });
    else return { ok: false, message: "Pick a priority" };
  } else if (op === "pause") {
    r = await db.account.updateMany({ where, data: { outreachPausedUntil: new Date(Date.now() + 3650 * 86_400_000), outreachPauseReason: "Paused by hand" } });
  } else if (op === "resume") {
    r = await db.account.updateMany({ where, data: { outreachPausedUntil: null, outreachPauseReason: null } });
  } else if (op === "customer" || op === "competitor" || op === "prospect") {
    r = await db.account.updateMany({ where, data: { relationship: op } });
  } else return { ok: false, message: "Choose what to do with the ticked companies" };
  refresh("/accounts", "/");
  const what: Record<string, string> = { owner: "owner set", priority: "priority set", pause: "outreach paused", resume: "outreach resumed", customer: "marked as customers", competitor: "marked as competitors", prospect: "marked as prospects" };
  return { ok: true, message: `${r.count} compan${r.count === 1 ? "y" : "ies"}: ${what[op]}` };
}

export async function reResearchSelectedAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ids = fd.getAll("ids").filter((v): v is string => typeof v === "string").slice(0, 200);
  if (!ids.length) return { ok: false, message: "Tick at least one company" };
  let n = 0;
  for (const id of ids) if (await prepareReResearch(id)) n++;
  if (n) await startBackgroundQueue();
  refresh("/companies", "/accounts", "/");
  return { ok: true, message: `Re-researching ${n} compan${n === 1 ? "y" : "ies"} in the background` };
}

export async function reResearchAllAction(): Promise<ActionState> {
  await logAction("company.re_research_all", {});
  return reResearchAction();
}

export async function runAllAction(): Promise<ActionState> {
  await logAction("pipeline.run_all", {});
  // Queue them for the background worker: a long list would time out in one request.
  const accounts = await db.account.findMany({ where: { mergedIntoId: null, pipelineStage: { lt: 11 }, pipelineStatus: { in: ["idle", "error"] } }, select: { id: true, pipelineStage: true } });
  for (const a of accounts) {
    await db.account.update({ where: { id: a.id }, data: { pipelineStatus: "queued", queuedFromStage: Math.max(2, a.pipelineStage + 1) } });
  }
  if (accounts.length) await startBackgroundQueue();
  refresh("/accounts", "/pipeline", "/import");
  return { ok: true, message: accounts.length ? `Queued ${accounts.length} account(s); they run in the background` : "Nothing to run: every account is through drafting or already queued" };
}

export async function tickAction(): Promise<ActionState> {
  const ctx = newContext();
  let t: Awaited<ReturnType<typeof tick>>, intent: Awaited<ReturnType<typeof processIntent>>;
  try {
    t = await tick(ctx);
    intent = await processIntent(ctx);
  } catch (e) {
    const { BudgetExceeded } = await import("@/lib/budget");
    if (e instanceof BudgetExceeded) return { ok: false, message: e.message };
    throw e;
  }
  refresh("/outreach", "/pipeline", "/review", "/handoffs", "/crm/tasks");
  return { ok: true, message: `Sent ${t.sent.sent} (held ${t.sent.held}) · ${t.sequences.drafts} new drafts · ${t.sequences.tasks} rep tasks · ${t.watchlist} watchlist re-checks · ${intent.length} intent re-runs · ${t.escalated} escalations` };
}

export async function sendApprovedAction(): Promise<ActionState> {
  await logAction("email.send_approved", {});
  const r = await sendApproved();
  refresh("/outreach", "/review");
  return { ok: true, message: `Sent ${r.sent}, held ${r.held}${r.reasons.length ? ` — ${r.reasons.slice(0, 2).join("; ")}` : ""}` };
}

// ── Review ──

import { recordDraftDecision } from "@/lib/agent/approvals";
import { batchResult, decisionFits, type GroupDecision } from "@/lib/review-groups";
export async function reviewDraftAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("email.review", { draftId: str(fd, "draftId"), detail: str(fd, "decision") });
  const p = z.object({ draftId: z.string(), decision: z.enum(["approve", "reject"]), subject: z.string().min(1).max(200), body: z.string().min(1).max(5000), note: z.string().max(500).optional() }).safeParse({
    draftId: str(fd, "draftId"), decision: str(fd, "decision"), subject: str(fd, "subject"), body: str(fd, "body"), note: str(fd, "note"),
  });
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Invalid input" };
  const d = await db.draft.findUnique({ where: { id: p.data.draftId } });
  if (!d || d.status !== "pending_review") return { ok: false, message: "Draft is no longer pending" };
  // Browsers submit textarea line breaks as CRLF; compare normalized text.
  const norm = (t: string) => t.replace(/\r\n?/g, "\n").trim();
  p.data.body = norm(p.data.body);
  p.data.subject = norm(p.data.subject);
  const edited = norm(d.body) !== p.data.body || norm(d.subject) !== p.data.subject;
  // Claim match: each claim against its saved quote. A claim with no source blocks approval; a
  // reworded one needs the reviewer's confirm (the form sends how many they confirmed), and the
  // decision note records it.
  let rewordedNote: string | null = null;
  if (p.data.decision === "approve") {
    const { claimMatches, noSourceText, rewordedNote: noteFor, rewordedText } = await import("@/lib/outreach/claim-match");
    const claims = (Array.isArray(d.claims) ? d.claims : []) as unknown as { text: string; factIds: string[] }[];
    const factIds = [...new Set(claims.flatMap((c) => c.factIds ?? []))];
    const facts = factIds.length ? await db.evidence.findMany({ where: { id: { in: factIds } }, select: { id: true, quote: true } }) : [];
    const quoteById = new Map(facts.map((f) => [f.id, f.quote]));
    const m = claimMatches(claims, (id) => quoteById.get(id));
    if (m.noSource > 0) return { ok: false, message: `Can't approve: ${noSourceText(m.noSource)}.` };
    if (m.reworded > 0) {
      if (str(fd, "rewordedAck") !== String(m.reworded)) return { ok: false, message: `Not approved: ${rewordedText(m.reworded)}. Check it on Approvals and confirm to approve anyway.` };
      rewordedNote = noteFor(m.reworded);
    }
  }
  if (p.data.decision === "approve") {
    // Freshness gate: facts can go stale or be retired while a draft waits for approval.
    const { checkDraftEvidence, markNeedsRefresh } = await import("@/lib/pipeline/freshness");
    const fresh = await checkDraftEvidence(d);
    if (!fresh.ok) {
      const { newContext } = await import("@/lib/pipeline/context");
      await markNeedsRefresh(d.id, fresh.reason, newContext(), "approval");
      refresh("/review", "/outreach");
      return { ok: false, message: `Not approved: ${fresh.reason}. The company is being re-researched and a fresh version will come back for review.` };
    }
  }
  if (edited && p.data.decision === "approve") {
    // Edited drafts must still carry the compliance footer.
    const { complianceGate } = await import("@/lib/pipeline/gates");
    const g = complianceGate(p.data.body);
    if (!g.pass) return { ok: false, message: `Can't approve: ${g.reason}` };
  }
  await db.draft.update({
    where: { id: d.id },
    data: {
      status: p.data.decision === "approve" ? "approved" : "rejected", subject: p.data.subject, body: p.data.body, reviewedAt: new Date(),
      reviewerNote: [edited ? "Edited by reviewer" : null, rewordedNote, p.data.note].filter(Boolean).join(" · ") || null,
    },
  });
  await db.reviewItem.updateMany({ where: { draftId: d.id, status: "open" }, data: { status: "resolved", resolution: p.data.decision === "approve" ? (edited ? "approved with edits" : "approved") : "rejected", resolvedAt: new Date() } });
  // Vega keeps each decision next to what it would have recommended (Level 3 learning; never blocks).
  await recordDraftDecision(d, p.data.decision, edited).catch(() => undefined);
  // The writer learns from what the team changed or rejected (never blocks the review).
  if (edited || p.data.decision === "reject" || p.data.note) {
    try {
      const { learnFromReview } = await import("@/lib/knowledge/rag/learn");
      const c = await db.contact.findUnique({ where: { id: d.contactId }, select: { titleNormalized: true, title: true } });
      await learnFromReview(
        { id: d.id, sellerId: d.sellerId, stepOrder: d.stepOrder, useCase: d.useCase, knowledge: d.knowledge, contactTitle: c?.titleNormalized ?? c?.title ?? null },
        { decision: p.data.decision, edited, note: p.data.note ?? null, before: { subject: d.subject, body: d.body }, after: { subject: p.data.subject, body: p.data.body } },
      );
    } catch (e) {
      console.error("learnFromReview", e);
    }
  }
  refresh("/review", "/outreach");
  return { ok: true, message: p.data.decision === "approve" ? "Approved — it will send on the next run" : "Rejected — it will never be sent" };
}

export async function resolveReviewAction(id: string, resolution: "resolved" | "dismissed", note?: string): Promise<ActionState> {
  // Only items in the person's own clients (platform-wide items: full Super Admins only); the
  // update below carries the same filter, this just says so plainly instead of failing.
  if (!(await db.reviewItem.findFirst({ where: { id }, select: { id: true } }))) return { ok: false, message: "That item isn't in your workspace." };
  await logAction("decision.resolve", { reviewId: id, detail: resolution });
  await db.reviewItem.update({ where: { id }, data: { status: resolution, resolution: note ?? resolution, resolvedAt: new Date() } });
  refresh("/review");
  return { ok: true, message: resolution === "resolved" ? "Marked resolved" : "Dismissed" };
}

/** Human decision on an identity conflict: confirm the person (fields become verified) or drop them. */
export async function resolveIdentityAction(reviewId: string, decision: "confirm" | "drop", note?: string): Promise<ActionState> {
  await logAction("person.identity", { reviewId, detail: note ? `${decision} · ${note}` : decision });
  const r = await db.reviewItem.findUnique({ where: { id: reviewId } });
  if (!r?.contactId) return { ok: false, message: "Review item has no contact" };
  if (decision === "confirm") {
    await db.fieldState.updateMany({ where: { contactId: r.contactId, field: { in: ["title", "company", "email"] }, status: { in: ["conflicting", "stale", "unknown"] } }, data: { status: "verified", source: "human_review" } });
    await db.contact.update({ where: { id: r.contactId }, data: { identityConfidence: 1 } });
  } else {
    await db.contact.update({ where: { id: r.contactId }, data: { state: "do_not_contact" } });
  }
  await db.reviewItem.update({ where: { id: reviewId }, data: { status: "resolved", resolution: `${decision === "confirm" ? "Identity confirmed by reviewer" : "Contact dropped"}${note ? ` · ${note}` : ""}`, resolvedAt: new Date() } });
  if (r.accountId && decision === "confirm") {
    // The company carries on from the people step with this person (roles, email check, readiness, drafting).
    await db.account.updateMany({ where: { id: r.accountId, pipelineStatus: { notIn: ["running", "queued"] } }, data: { pipelineStatus: "queued", queuedFromStage: 8, nextRetryAt: null } });
    await db.contact.update({ where: { id: r.contactId }, data: { readiness: null, readinessReasons: [] } });
  }
  refresh("/review", r.accountId ? `/accounts/${r.accountId}` : "/accounts");
  return { ok: true, message: decision === "confirm" ? "Confirmed: the company continues from the people step with this person" : "Contact dropped" };
}

/**
 * Re-check everyone waiting on "Is this the right person?" for the clients in view, with today's
 * rules and only saved data (no lookups, no AI). Confirmed people leave the queue; the rest stay.
 */
export async function recheckWaitingPeopleAction(): Promise<ActionState> {
  await logAction("person.identity_recheck", {});
  const { resolveScope } = await import("@/lib/scope");
  const { recheckWaitingPeople } = await import("@/lib/admin/cleanup");
  const scope = await resolveScope();
  const clients = scope?.ids ?? [undefined];
  if (!clients.length) return { ok: false, message: "Pick a client at the top of the menu first" };
  let confirmed = 0, still = 0, companies = 0;
  for (const id of clients) {
    const r = await recheckWaitingPeople(id);
    confirmed += r.confirmed.length;
    still += r.stillWaiting.length;
    companies += r.companies;
  }
  refresh("/review", "/accounts");
  if (!confirmed) return { ok: true, message: still ? `Checked: all ${still} still need a person (title really differs, or no email yet)` : "Nobody is waiting on this" };
  return { ok: true, message: `${confirmed} confirmed and moved on${companies ? ` (${companies} compan${companies === 1 ? "y" : "ies"} continue from the people step)` : ""}${still ? ` · ${still} still need you` : ""}` };
}

// ── Signals & replies ──

const SIGNAL_TYPES = ["email_open", "email_click", "email_reply", "site_visit", "pricing_visit", "intent_surge", "job_change", "event_attended", "content_download"] as const;

export async function recordSignalAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const p = z.object({ accountId: z.string().min(1), contactId: z.string().optional(), type: z.enum(SIGNAL_TYPES), detail: z.string().max(200).optional() }).safeParse({
    accountId: str(fd, "accountId"), contactId: str(fd, "contactId"), type: str(fd, "type"), detail: str(fd, "detail"),
  });
  if (!p.success) return { ok: false, message: "Choose an account and a signal type" };
  const a = await recordSignal({ ...p.data, source: "manual" });
  refresh("/signals", `/accounts/${p.data.accountId}`, "/handoffs");
  return { ok: true, message: `Recorded. ${a.name} is now ${a.stage} (score ${a.engagementScore})` };
}

export async function recordReplyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const p = z.object({ contactId: z.string().min(1), body: z.string().min(2).max(5000) }).safeParse({ contactId: str(fd, "contactId"), body: str(fd, "body") });
  if (!p.success) return { ok: false, message: "Choose a contact and paste the reply" };
  const cls = await recordReply(p.data.contactId, p.data.body);
  await (await import("@/lib/agent/events")).processEvents().catch(() => undefined);
  refresh("/outreach", "/review", "/handoffs", "/signals");
  return { ok: true, message: `Classified as ${cls.replace("_", " ")} and routed` };
}

// ── Handoffs ──

/** Sales accepts a hand-off, or sends it back to nurture with a reason (form: handoffId, decision, reason, recheckDays). */
export async function decideHandoffAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("handoff.decide", { handoffId: str(fd, "handoffId"), detail: str(fd, "decision") });
  const id = str(fd, "handoffId");
  const decision = str(fd, "decision") === "sent_back" ? "sent_back" : "accepted";
  const reason = str(fd, "reason")?.slice(0, 300) || null;
  if (decision === "sent_back" && !reason) return { ok: false, message: "Say why it's not ready, so marketing can learn from it" };
  const { getMe } = await import("@/lib/me");
  const me = await getMe();
  const { decideHandoff } = await import("@/lib/pipeline/stages/engagement");
  try {
    const r = await decideHandoff(id!, { decision, reason, by: me?.email ?? "a team member", recheckDays: Number(str(fd, "recheckDays")) || 30 });
    refresh("/handoffs", "/accounts");
    return { ok: true, message: decision === "accepted" ? `${r.account} accepted: it's yours now` : `${r.account} sent back to nurture; it will be re-checked later` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't save the decision" };
  }
}

export async function ackHandoffAction(id: string): Promise<ActionState> {
  await acknowledgeHandoff(id);
  refresh("/handoffs");
  return { ok: true, message: "Acknowledged" };
}

export async function manualHandoffAction(accountId: string): Promise<ActionState> {
  await logAction("handoff.manual", { accountId });
  const a = await db.account.findUniqueOrThrow({ where: { id: accountId } });
  await s13Handoff(a, "manual");
  refresh("/handoffs", `/accounts/${accountId}`);
  return { ok: true, message: "Handed off to the account owner" };
}

// ── CRM ──

export async function createAccountAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const name = str(fd, "name");
  if (!name) return { ok: false, message: "Company name is required" };
  const res = await ingestRows([{ company: name, domain: str(fd, "domain"), industry: str(fd, "industry"), employees: str(fd, "employees"), country: str(fd, "country") }], { source: "manual", createdBy: await whoAmI() });
  if (res.rejected) return { ok: false, message: res.errors[0]?.error ?? "Could not create" };
  const owner = str(fd, "ownerId");
  if (owner) await db.account.update({ where: { id: res.accountIds[0] }, data: { ownerId: owner } });
  refresh("/accounts");
  redirect(`/accounts/${res.accountIds[0]}`);
}

export async function updateAccountAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("company.update", { accountId: str(fd, "id") });
  const p = z.object({
    id: z.string(), relationship: z.enum(["prospect", "customer", "competitor", "partner"]), ownerId: z.string().optional(),
    tier: z.enum(["T1", "T2", "T3", "auto"]).optional(), doNotContact: z.boolean(),
  }).safeParse({ id: str(fd, "id"), relationship: str(fd, "relationship"), ownerId: str(fd, "ownerId"), tier: str(fd, "tier"), doNotContact: fd.get("doNotContact") === "on" });
  if (!p.success) return { ok: false, message: "Invalid input" };
  await db.account.update({
    where: { id: p.data.id },
    data: {
      relationship: p.data.relationship, ownerId: p.data.ownerId ?? null, doNotContact: p.data.doNotContact,
      // A hand-picked tier is locked; "automatic" lets the fit score decide again.
      ...(p.data.tier && p.data.tier !== "auto" ? { tier: p.data.tier, tierLocked: true } : { tierLocked: false }),
      ...(p.data.relationship === "customer" ? { stage: "CUSTOMER" } : {}),
    },
  });
  if (p.data.relationship !== "prospect" || p.data.doNotContact) await stopAccountAutomation(p.data.id, p.data.doNotContact ? "marked do-not-contact" : `relationship changed to ${p.data.relationship}`);
  refresh(`/accounts/${p.data.id}`, "/accounts");
  return { ok: true, message: "Saved" };
}

export async function createContactAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const accountId = str(fd, "accountId");
  const fullName = str(fd, "fullName");
  if (!accountId || !fullName) return { ok: false, message: "Account and name are required" };
  const account = await db.account.findUnique({ where: { id: accountId } });
  if (!account) return { ok: false, message: "Account not found" };
  await ingestRows([{ company: account.name, domain: account.domain, contactName: fullName, email: str(fd, "email"), title: str(fd, "title"), phone: str(fd, "phone"), linkedinUrl: str(fd, "linkedinUrl") }], { source: "manual" });
  await db.account.update({ where: { id: accountId }, data: { pipelineStatus: "idle", pipelineStage: Math.min(account.pipelineStage, 1) } });
  refresh("/crm/contacts", `/accounts/${accountId}`);
  return { ok: true, message: `${fullName} added — run the pipeline to verify them` };
}

export async function createOpportunityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("deal.create", { accountId: str(fd, "accountId"), detail: str(fd, "name") });
  const p = z.object({ accountId: z.string().min(1), name: z.string().min(1).max(200), amountUsd: z.coerce.number().int().min(0).max(100_000_000), stage: z.enum(["discovery", "qualification", "proposal", "negotiation"]), closeDate: z.string().optional() }).safeParse({
    accountId: str(fd, "accountId"), name: str(fd, "name"), amountUsd: str(fd, "amountUsd") ?? "0", stage: str(fd, "stage") ?? "discovery", closeDate: str(fd, "closeDate"),
  });
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Invalid input" };
  const a = await db.account.findUniqueOrThrow({ where: { id: p.data.accountId } });
  await db.opportunity.create({ data: { ...p.data, closeDate: p.data.closeDate ? new Date(p.data.closeDate) : null, ownerId: a.ownerId, source: a.pipelineStage > 0 ? "abm" : "outbound" } });
  // An open deal means sales owns the account: stop automation.
  await db.account.update({ where: { id: a.id }, data: { stage: "OPPORTUNITY" } });
  await stopAccountAutomation(a.id, "opportunity opened");
  refresh("/crm/opportunities", `/accounts/${a.id}`);
  return { ok: true, message: "Opportunity created; automated outreach paused" };
}

/** Set or change a deal's expected close date (and owner) from the board. */
export async function setDealDetailsAction(id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("deal.update", { opportunityId: id });
  const close = str(fd, "closeDate");
  const owner = str(fd, "ownerId");
  const data: { closeDate?: Date | null; ownerId?: string | null } = {};
  if (close !== undefined) data.closeDate = close ? new Date(close) : null;
  if (owner !== undefined) data.ownerId = owner || null;
  if (data.closeDate && Number.isNaN(data.closeDate.getTime())) return { ok: false, message: "Pick a valid date" };
  await db.opportunity.update({ where: { id }, data });
  refresh("/crm/opportunities");
  return { ok: true, message: "Deal updated" };
}

export async function moveOpportunityAction(id: string, stage: "discovery" | "qualification" | "proposal" | "negotiation" | "won" | "lost", lostReason?: string): Promise<ActionState> {
  await logAction("deal.move", { opportunityId: id, detail: stage });
  if (stage === "won" || stage === "lost") await recordOutcome(id, stage, lostReason);
  else await db.opportunity.update({ where: { id }, data: { stage } });
  refresh("/crm/opportunities", "/analytics");
  return { ok: true, message: `Moved to ${stage}` };
}

export async function createTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const title = str(fd, "title");
  if (!title) return { ok: false, message: "Title is required" };
  const due = str(fd, "dueAt");
  const contactId = str(fd, "contactId") ?? null;
  // A task about a person belongs to that person's company too.
  const accountId = str(fd, "accountId") ?? (contactId ? (await db.contact.findUnique({ where: { id: contactId }, select: { accountId: true } }))?.accountId ?? null : null);
  const origin = ["manual", "signal", "email", "note", "handoff", "palette"].includes(str(fd, "origin") ?? "") ? str(fd, "origin")! : "manual";
  const { getMe } = await import("@/lib/me");
  const me = await getMe();
  const assigneeId = str(fd, "assigneeId") ?? me?.id ?? null;
  await db.task.create({ data: { title: title.slice(0, 200), body: str(fd, "body")?.slice(0, 2000), accountId, contactId, assigneeId, origin, dueAt: due ? new Date(due) : null } });
  refresh("/crm/tasks", "/work/today", ...(accountId ? [`/accounts/${accountId}`] : []));
  return { ok: true, message: `Task added${due ? ` for ${new Date(due).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}` };
}

/** Make the signed-in user the owner of a company. */
export async function assignToMeAction(accountId: string): Promise<ActionState> {
  const { getMe } = await import("@/lib/me");
  const me = await getMe();
  if (!me) return { ok: false, message: "Sign in first" };
  const a = await db.account.update({ where: { id: accountId }, data: { ownerId: me.id } });
  refresh("/accounts", `/accounts/${accountId}`);
  return { ok: true, message: `You now own ${a.name}` };
}

export async function setTaskStatusAction(id: string, status: "todo" | "in_progress" | "done"): Promise<ActionState> {
  await db.task.update({ where: { id }, data: { status, completedAt: status === "done" ? new Date() : null } });
  refresh("/crm/tasks", "/work/today");
  return { ok: true, message: "Updated" };
}

/** Mark every ticked task done at once. */
export async function completeTasksAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("task.complete_many", {});
  const ids = fd.getAll("ids").filter((v): v is string => typeof v === "string").slice(0, 500);
  if (!ids.length) return { ok: false, message: "Tick the tasks to mark done first" };
  const r = await db.task.updateMany({ where: { id: { in: ids }, status: { not: "done" } }, data: { status: "done", completedAt: new Date() } });
  refresh("/crm/tasks", "/work/today");
  return { ok: true, message: `${r.count} task${r.count === 1 ? "" : "s"} marked done` };
}

export async function addNoteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const body = str(fd, "body");
  const accountId = str(fd, "accountId");
  if (!body || !accountId) return { ok: false, message: "Write a note first" };
  await db.note.create({ data: { body: body.slice(0, 5000), accountId, contactId: str(fd, "contactId") ?? null } });
  refresh(`/accounts/${accountId}`);
  return { ok: true, message: "Note added" };
}

export async function eraseContactAction(contactId: string): Promise<ActionState> {
  await logAction("person.erase", { contactId });
  const r = await eraseContact(contactId, "admin");
  refresh("/crm/contacts");
  return { ok: r.erased, message: r.reason };
}

// ── Import ──

// Upload flow (driven by the import page):
//   startImportAction → importChunkAction × N (250 rows each) → finishImportAction
//   → processImportAction repeatedly until nothing is left in the queue.
// Chunking keeps every request small and inside serverless time limits, so a
// weekly file of any size goes through.

const CHUNK_MAX = 500;

export async function startImportAction(input: { filename: string; rows: number; headers: string[]; mapping: Record<string, string>; campaignId: string; senderId: string }): Promise<{ ok: true; batchId: string } | { ok: false; message: string }> {
  const p = z.object({
    filename: z.string().min(1).max(200), rows: z.number().int().min(1).max(100_000), headers: z.array(z.string().max(200)).max(200),
    mapping: z.record(z.string(), z.string()), campaignId: z.string().min(1, "Choose a campaign"), senderId: z.string().min(1, "Choose a sender profile"),
  }).safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Invalid file" };
  const analysis = analyzeMapping(p.data.headers, p.data.mapping);
  if (analysis.missingRequired.length) return { ok: false, message: `Map the required field(s): ${analysis.missingRequired.map((f) => f.label).join(", ")}` };
  const clientId = await requireClientId();
  const { claimForClient } = await import("@/lib/journey/service");
  const [campaign, sender] = await Promise.all([claimForClient("campaign", p.data.campaignId, clientId), claimForClient("sender", p.data.senderId, clientId)]);
  if (!campaign || !sender) return { ok: false, message: "Campaign or sender profile not found for this client" };
  const batch = await startBatch({ filename: p.data.filename, source: "csv", rows: p.data.rows, ignoredColumns: [...analysis.ignored, ...analysis.duplicates], campaignId: campaign.id, senderId: sender.id, mapping: analysis.mapping, createdBy: await whoAmI() });
  return { ok: true, batchId: batch.id };
}

export async function importChunkAction(batchId: string, rows: Record<string, string>[], rowOffset: number) {
  if (!Array.isArray(rows) || rows.length > CHUNK_MAX) return { ok: false as const, message: `Chunks are limited to ${CHUNK_MAX} rows` };
  const res = await importChunk(batchId, rows, rowOffset);
  return { ok: true as const, accepted: res.accepted, rejected: res.rejected, errors: res.errors.slice(0, 50) };
}

/** Preview: which companies, people and sender journeys already exist (nothing is written). */
export async function previewMatchesAction(input: {
  companies: { domain: string | null; companyLinkedin: string | null; nameKey: string; name?: string; country?: string | null; employees?: number | null }[];
  people: { linkedinUrl: string | null; email: string | null; fullName: string; company: number }[];
  campaignId: string;
  senderId: string;
}) {
  const companies = input.companies.slice(0, 5000);
  const people = input.people.slice(0, 5000);
  const domains = companies.map((c) => c.domain).filter(Boolean) as string[];
  const cLinks = companies.map((c) => c.companyLinkedin).filter(Boolean) as string[];
  const keys = companies.map((c) => c.nameKey);
  const found = await db.account.findMany({
    where: { mergedIntoId: null, OR: [{ domain: { in: domains } }, { linkedinUrl: { in: cLinks } }, { nameKey: { in: keys } }] },
    select: { id: true, domain: true, linkedinUrl: true, nameKey: true },
  });
  const companyIds = companies.map((c) => {
    const hit = (c.domain && found.find((f) => f.domain === c.domain)) || (c.companyLinkedin && found.find((f) => f.linkedinUrl === c.companyLinkedin)) || found.find((f) => f.nameKey === c.nameKey && (!c.domain || !f.domain || f.domain === c.domain));
    return hit ? hit.id : null;
  });
  const pLinks = people.map((x) => x.linkedinUrl).filter(Boolean) as string[];
  const emails = people.map((x) => x.email).filter(Boolean) as string[];
  const names = people.map((x) => x.fullName);
  const contacts = await db.contact.findMany({
    where: { mergedIntoId: null, OR: [{ linkedinUrl: { in: pLinks } }, { email: { in: emails } }, { fullName: { in: names, mode: "insensitive" }, accountId: { in: companyIds.filter(Boolean) as string[] } }] },
    select: { id: true, linkedinUrl: true, email: true, fullName: true, accountId: true, journeys: { where: { campaignId: input.campaignId, senderId: input.senderId }, select: { id: true } } },
  });
  let peopleExisting = 0;
  let journeysExisting = 0;
  for (const x of people) {
    const accountId = companyIds[x.company];
    const hit =
      (x.linkedinUrl && contacts.find((c) => c.linkedinUrl === x.linkedinUrl)) ||
      (x.email && contacts.find((c) => c.email?.toLowerCase() === x.email)) ||
      (accountId && contacts.find((c) => c.accountId === accountId && c.fullName.toLowerCase() === x.fullName.toLowerCase()));
    if (hit) {
      peopleExisting++;
      if (hit.journeys.length) journeysExisting++;
    }
  }
  const companiesExisting = companyIds.filter(Boolean).length;
  // Sort companies by the seller's targeting rule, so people see what will be used before importing.
  const { mustHaveGate } = await import("@/lib/pipeline/gates");
  const { normalizeCountry } = await import("@/lib/pipeline/normalize");
  // The client in view's own rule (never another client's), and whether its brain lets research start.
  const { activeSellerState } = await import("@/lib/scope");
  const brain = await activeSellerState();
  const mh = brain.pack.icp.mustHave;
  const rule = mh ? [mh.countries?.length ? mh.countries.join(" or ") : null, mh.minEmployees ? `more than ${(mh.minEmployees - 1).toLocaleString()} employees` : null].filter(Boolean).join(", ") : null;
  let fit = 0, outside = 0, missing = 0;
  const outsideReasons: Record<string, string[]> = {};
  const missingNames: string[] = [];
  for (const c of companies) {
    const g = mustHaveGate({ country: normalizeCountry(c.country ?? null), employees: c.employees ?? null }, mh ?? {}); // {} = no rule (undefined would fall back to the default seller)
    if (g.pass) fit++;
    else if (g.unknown) {
      missing++;
      if (missingNames.length < 6 && c.name) missingNames.push(c.name);
    } else {
      outside++;
      const why = g.reason.startsWith("Too small") ? "Too small" : g.reason.startsWith("Outside target countries") ? "Outside your countries" : g.reason;
      outsideReasons[why] = [...(outsideReasons[why] ?? []), ...(c.name ? [c.name] : [])].slice(0, 6);
    }
  }
  return { rule, brainReady: brain.ready, fit, outside, missing, outsideReasons, missingNames, companiesExisting, companiesNew: companies.length - companiesExisting, peopleExisting, peopleNew: people.length - peopleExisting, journeysExisting, journeysNew: people.length - journeysExisting };
}

/**
 * A client's campaign or sender by name: its own, else one from before owners existed (unowned) with
 * that name, which it takes over, else a new one.
 */
async function ownedByName<T extends { id: string; name: string }>(kind: "campaign" | "senderProfile", clientId: string, name: string, create: () => Promise<T>): Promise<T> {
  const model = (kind === "campaign" ? baseDb.campaign : baseDb.senderProfile) as unknown as {
    findFirst(a: { where: Record<string, unknown> }): Promise<T | null>;
    update(a: { where: { id: string }; data: { sellerId: string } }): Promise<T>;
  };
  const own = await model.findFirst({ where: { sellerId: clientId, name } });
  if (own) return own;
  const unowned = await model.findFirst({ where: { sellerId: null, name } });
  if (unowned) return model.update({ where: { id: unowned.id }, data: { sellerId: clientId } });
  return create();
}

export async function createCampaignAction(name: string, description?: string): Promise<{ ok: true; id: string; name: string } | { ok: false; message: string }> {
  const p = z.object({ name: z.string().trim().min(2, "Name is too short").max(120), description: z.string().max(500).optional() }).safeParse({ name, description });
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  // A campaign belongs to the client in view: the same name in another client is a different campaign.
  const clientId = await requireClientId();
  await logAction("campaign.create", { detail: p.data.name });
  const c = await ownedByName("campaign", clientId, p.data.name, () => db.campaign.create({ data: { sellerId: clientId, name: p.data.name, description: p.data.description } }));
  refresh("/import", "/people", "/settings");
  return { ok: true, id: c.id, name: c.name };
}

export async function createSenderAction(name: string, linkedinUrl?: string): Promise<{ ok: true; id: string; name: string } | { ok: false; message: string }> {
  const p = z.object({ name: z.string().trim().min(2, "Name is too short").max(120), linkedinUrl: z.string().max(300).optional() }).safeParse({ name, linkedinUrl });
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const clientId = await requireClientId();
  await logAction("sender.create", { detail: p.data.name });
  const s = await ownedByName("senderProfile", clientId, p.data.name, () => db.senderProfile.create({ data: { sellerId: clientId, name: p.data.name, linkedinUrl: p.data.linkedinUrl || null } }));
  refresh("/import", "/people", "/settings");
  return { ok: true, id: s.id, name: s.name };
}

export async function createCampaignFormAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await createCampaignAction(str(fd, "name") ?? "", str(fd, "description"));
  return r.ok ? { ok: true, message: `Campaign "${r.name}" ready` } : { ok: false, message: r.message };
}

export async function createSenderFormAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const r = await createSenderAction(str(fd, "name") ?? "", str(fd, "linkedinUrl"));
  return r.ok ? { ok: true, message: `Sender profile "${r.name}" ready` } : { ok: false, message: r.message };
}

export async function finishImportAction(batchId: string) {
  const b = await finishBatch(batchId);
  // The background queue does the research; the page only watches progress with short requests.
  // Holding one browser request open for a whole research run fails on slow networks ("Failed to fetch").
  const background = b.toProcess > 0 ? await kickDrain(await requestOrigin()) : false;
  refresh("/import", "/accounts");
  return { toProcess: b.toProcess, background, stats: b.stats as unknown as BatchStats };
}

/** Progress of an import's research, for the page to poll. Restarts the queue if it has stopped. */
export async function importProgressAction(batchId: string) {
  const left = { lastImportBatchId: batchId, mergedIntoId: null };
  await requeueCutOffRuns();
  const [remaining, running, q] = await Promise.all([
    db.account.count({ where: { ...left, pipelineStatus: "queued" } }),
    db.account.count({ where: { ...left, pipelineStatus: "running" } }),
    queueStatus(),
  ]);
  // A slice that was cut off leaves work queued with no worker: start another one.
  if (remaining > 0 && !q.working) await kickDrain(await requestOrigin());
  return { remaining, running };
}

/** "Process now": start the background queue; without a reachable origin, do one slice here. */
export async function processQueueNowAction(): Promise<ActionState> {
  const origin = await requestOrigin();
  if (await kickDrain(origin)) {
    refresh("/import", "/pipeline");
    return { ok: true, message: "Processing in the background; this page updates as companies finish" };
  }
  let r: Awaited<ReturnType<typeof processQueue>>;
  try {
    r = await processQueue({ budgetMs: 35_000 });
  } catch (e) {
    const { BudgetExceeded } = await import("@/lib/budget");
    if (e instanceof BudgetExceeded) return { ok: false, message: e.message };
    throw e;
  }
  refresh("/import", "/accounts", "/pipeline", "/review");
  return { ok: true, message: `Processed ${r.processed}; ${r.remaining} remaining` };
}

export async function processImportAction(batchId?: string) {
  const r = await processQueue({ batchId, budgetMs: 35_000 });
  refresh("/import", "/accounts", "/pipeline", "/review");
  return { processed: r.processed, remaining: r.remaining };
}

// ── Demo data (hosted environments) ──

export async function seedDemoAction(): Promise<ActionState> {
  const { isTestCopy } = await import("@/lib/test-copy");
  if (process.env.NODE_ENV === "production" && !isTestCopy()) return { ok: false, message: "Sample data can only be loaded on the test copy, never on the live site" };
  if (process.env.ALLOW_SEED !== "true" && !isTestCopy()) return { ok: false, message: "Seeding is disabled (set ALLOW_SEED=true to enable)" };
  const { seedDemo } = await import("@/lib/seed");
  const counts = await seedDemo(() => undefined);
  refresh("/accounts", "/pipeline", "/review", "/outreach", "/signals", "/handoffs", "/crm/contacts", "/crm/opportunities", "/crm/tasks", "/analytics", "/settings");
  return { ok: true, message: `Sample data loaded: ${counts.accounts} accounts, ${counts.contacts} contacts, ${counts.evidence} facts, ${counts.reviews} review items` };
}

// ── Fact feedback ──

export async function flagFactAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("fact.flag", { evidenceId: str(fd, "evidenceId") });
  const p = z.object({ evidenceId: z.string().min(1), reason: z.string().trim().min(3, "Say briefly what is wrong").max(300) }).safeParse({ evidenceId: str(fd, "evidenceId"), reason: str(fd, "reason") });
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const { flagFact } = await import("@/lib/brain/feedback");
  const r = await flagFact(p.data.evidenceId, p.data.reason);
  refresh(`/accounts/${r.accountId}`, "/review", "/outreach");
  return { ok: true, message: `Marked wrong — it won't be used again${r.withdrawn ? `; ${r.withdrawn} draft(s) citing it withdrawn` : ""}` };
}

export async function correctFactAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("fact.correct", { evidenceId: str(fd, "evidenceId") });
  const p = z.object({ evidenceId: z.string().min(1), claim: z.string().trim().min(5, "Write the corrected fact").max(500), sourceUrl: z.string().trim().url("Source must be a full link (https://…)").max(500).optional().or(z.literal("")) })
    .safeParse({ evidenceId: str(fd, "evidenceId"), claim: str(fd, "claim"), sourceUrl: str(fd, "sourceUrl") ?? "" });
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const { getMe } = await import("@/lib/me");
  const me = await getMe();
  const { correctFact } = await import("@/lib/brain/feedback");
  const r = await correctFact(p.data.evidenceId, { claim: p.data.claim, sourceUrl: p.data.sourceUrl || null, by: me?.email ?? "a team member" });
  refresh(`/accounts/${r.accountId}`);
  return { ok: true, message: "Fact corrected. The writer uses the new version from now on; drafts that cited the old one were withdrawn." };
}

export async function unflagFactAction(evidenceId: string): Promise<ActionState> {
  const { unflagFact } = await import("@/lib/brain/feedback");
  const r = await unflagFact(evidenceId);
  refresh(`/accounts/${r.accountId}`);
  return { ok: true, message: "Fact restored (probable until the next twin update)" };
}



// ── People journeys ──

const ACTIVITY_TYPES = ["connection_sent", "connection_accepted", "follow_up_sent", "details_shared", "call_scheduled", "demo_scheduled", "call_logged", "note"] as const;
const journeyKeys = z.object({ contactId: z.string().min(1), campaignId: z.string().min(1, "Choose a campaign"), senderId: z.string().min(1, "Choose a sender profile") });

function activityAt(fd: FormData) {
  const d = str(fd, "date");
  const at = d ? new Date(d) : new Date();
  return Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 86_400_000 ? null : at;
}

async function refreshPerson(contactId: string) {
  const c = await db.contact.findUnique({ where: { id: contactId }, select: { accountId: true } });
  refresh("/people", `/people/${contactId}`, c ? `/accounts/${c.accountId}` : "/accounts");
}

/** Single manual update: refreshes stage, last engagement, journey and next action together. */
export async function logActivityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const k = journeyKeys.safeParse({ contactId: str(fd, "contactId"), campaignId: str(fd, "campaignId"), senderId: str(fd, "senderId") });
  if (!k.success) return { ok: false, message: k.error.issues[0].message };
  const type = str(fd, "type");
  if (!type || !(ACTIVITY_TYPES as readonly string[]).includes(type)) return { ok: false, message: "Choose an activity" };
  const at = activityAt(fd);
  if (!at) return { ok: false, message: "Date must be a valid date, not in the future" };
  const text = str(fd, "detail");
  if (type === "note" && !text) return { ok: false, message: "Write the note" };
  const { ensureJourney, recordActivities } = await import("@/lib/journey/service");
  const { journey } = await ensureJourney(k.data.contactId, k.data.campaignId, k.data.senderId);
  const activity = (type === "note" ? { type, at, text: text! } : { type, at, detail: text }) as import("@/lib/journey/engine").Activity;
  const r = await recordActivities(journey.id, [activity], "manual");
  await refreshPerson(k.data.contactId);
  const { stageLabel } = await import("@/lib/journey/stages");
  return { ok: true, message: `Saved — stage: ${stageLabel(r.journey.stage, r.journey.followUpCount)}` };
}

export async function setStageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const k = journeyKeys.safeParse({ contactId: str(fd, "contactId"), campaignId: str(fd, "campaignId"), senderId: str(fd, "senderId") });
  if (!k.success) return { ok: false, message: k.error.issues[0].message };
  const { parseStage, STAGE_INFO } = await import("@/lib/journey/stages");
  const stage = parseStage(str(fd, "stage"));
  if (!stage) return { ok: false, message: "Choose a stage" };
  const { ensureJourney, recordActivities } = await import("@/lib/journey/service");
  const { journey } = await ensureJourney(k.data.contactId, k.data.campaignId, k.data.senderId);
  await recordActivities(journey.id, [{ type: "stage_set", at: new Date(), stage, detail: str(fd, "reason") }], "manual");
  await refreshPerson(k.data.contactId);
  return { ok: true, message: `Stage set to ${STAGE_INFO[stage].label}` };
}

/** Bulk update for the selected people within one campaign + sender. */
export async function bulkUpdateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await logAction("people.bulk_update", { detail: `${fd.getAll("contactIds").length} people` });
  const ids = fd.getAll("contactIds").filter((v): v is string => typeof v === "string" && v.length > 0).slice(0, 1000);
  const campaignId = str(fd, "campaignId");
  const senderId = str(fd, "senderId");
  const action = str(fd, "action");
  if (!ids.length) return { ok: false, message: "Select at least one person" };
  if (!campaignId || !senderId) return { ok: false, message: "Filter by one campaign and one sender profile first — bulk updates change that sender's journeys only" };
  if (!action) return { ok: false, message: "Choose an action" };
  const at = activityAt(fd);
  if (!at) return { ok: false, message: "Date must be a valid date, not in the future" };
  const { parseStage } = await import("@/lib/journey/stages");
  const { ensureJourney, recordActivities } = await import("@/lib/journey/service");
  type A = import("@/lib/journey/engine").Activity;
  let activity: A;
  if (action.startsWith("stage:")) {
    const stage = parseStage(action.slice(6));
    if (!stage) return { ok: false, message: "Unknown stage" };
    activity = { type: "stage_set", at, stage, detail: "Bulk update" };
  } else if ((["connection_sent", "connection_accepted", "follow_up_sent", "details_shared"] as const).includes(action as "details_shared")) {
    activity = { type: action, at } as A;
  } else return { ok: false, message: "Unknown action" };
  let n = 0;
  for (const contactId of ids) {
    const { journey } = await ensureJourney(contactId, campaignId, senderId);
    await recordActivities(journey.id, [activity], "bulk");
    n++;
  }
  refresh("/people");
  return { ok: true, message: `Updated ${n} ${n === 1 ? "person" : "people"}` };
}

/** Agent-assisted: suggest the reply's meaning, stage and next action. Nothing is saved. */
export async function suggestReplyAction(contactId: string, campaignId: string, senderId: string, text: string) {
  if (!text.trim()) return { ok: false as const, message: "Paste the reply first" };
  const c = await db.contact.findUnique({ where: { id: contactId }, include: { account: true, journeys: { where: { campaignId, senderId } } } });
  if (!c) return { ok: false as const, message: "Person not found" };
  const { suggestReplyMeaning } = await import("@/lib/journey/service");
  const s = await suggestReplyMeaning(text.slice(0, 4000), { company: c.account.name, title: c.titleNormalized ?? c.title, stage: c.journeys[0]?.stage ?? "not_contacted" });
  // Knowledge base: objection answers and proof that fit what they said.
  const { ensureSellerPacks, sellerFor } = await import("@/lib/seller");
  const { ensureIndexed } = await import("@/lib/knowledge/rag/store");
  const { retrieve } = await import("@/lib/knowledge/rag/retrieve");
  let knowledge: { title: string; text: string; kind: string }[] = [];
  try {
    await ensureSellerPacks();
    const sp = sellerFor(c.account.sellerId);
    await ensureIndexed(sp);
    const hits = await retrieve({ sellerId: sp.id, query: text.slice(0, 1000), kinds: ["objection", "case_study", "product", "competitor"], k: 2, minScore: 0.2 });
    knowledge = hits.map((h) => ({ title: h.title, kind: h.kind, text: h.text.split("\n").slice(1).join("\n").slice(0, 500) }));
  } catch {
    knowledge = [];
  }
  return { ok: true as const, ...s, knowledge };
}

/** The person confirms (or changes) the suggested stage; the reply is counted and saved. */
export async function confirmReplyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const k = journeyKeys.safeParse({ contactId: str(fd, "contactId"), campaignId: str(fd, "campaignId"), senderId: str(fd, "senderId") });
  if (!k.success) return { ok: false, message: k.error.issues[0].message };
  const text = str(fd, "text");
  if (!text) return { ok: false, message: "Paste the reply" };
  const { parseStage, STAGE_INFO } = await import("@/lib/journey/stages");
  const meaning = parseStage(str(fd, "stage"));
  if (!meaning) return { ok: false, message: "Choose the stage this reply means" };
  const at = activityAt(fd);
  if (!at) return { ok: false, message: "Date must be a valid date, not in the future" };
  const { ensureJourney, recordActivities } = await import("@/lib/journey/service");
  const { journey } = await ensureJourney(k.data.contactId, k.data.campaignId, k.data.senderId);
  const r = await recordActivities(journey.id, [{ type: "reply", at, text: text.slice(0, 4000), meaning }], str(fd, "suggestedBy") ? "agent" : "manual", str(fd, "suggestedBy") ? `meaning confirmed (suggested by ${str(fd, "suggestedBy")})` : undefined);
  await refreshPerson(k.data.contactId);
  return { ok: true, message: `Reply saved (${r.journey.replyCount} so far) — stage: ${STAGE_INFO[r.journey.stage as keyof typeof STAGE_INFO].label}` };
}

export async function updatePersonAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, "id");
  if (!id) return { ok: false, message: "Missing person" };
  const c = await db.contact.findUnique({ where: { id } });
  if (!c) return { ok: false, message: "Person not found" };
  const { isValidEmail, normalizeEmail, normalizeLinkedin, normalizePhone, standardizeTitle, inferFunction, inferSeniority } = await import("@/lib/pipeline/normalize");
  const { setContactField } = await import("@/lib/pipeline/fields");
  const firstName = str(fd, "firstName");
  if (!firstName) return { ok: false, message: "First name is required" };
  const lastName = str(fd, "lastName") ?? null;
  const email = str(fd, "email") ? normalizeEmail(str(fd, "email")!) : null;
  if (email && !isValidEmail(email)) return { ok: false, message: "Email is not valid" };
  const phone = str(fd, "phone") ? normalizePhone(str(fd, "phone")!) : null;
  if (str(fd, "phone") && !phone) return { ok: false, message: "Phone is not valid (include the country code)" };
  const linkedinUrl = str(fd, "linkedinUrl") ? normalizeLinkedin(str(fd, "linkedinUrl")!) : null;
  if (str(fd, "linkedinUrl") && !linkedinUrl) return { ok: false, message: "LinkedIn URL must be a profile URL (linkedin.com/in/…)" };
  if (linkedinUrl && linkedinUrl !== c.linkedinUrl && (await db.contact.findFirst({ where: { linkedinUrl, id: { not: id }, mergedIntoId: null } }))) return { ok: false, message: "Another person already has this LinkedIn URL" };
  const title = str(fd, "title") ?? null;
  const titleNorm = standardizeTitle(title);
  const changed: [string, string | null][] = [];
  if (email !== c.email) changed.push(["email", email]);
  if (phone !== c.phone) changed.push(["phone", phone]);
  if (title !== c.title) changed.push(["title", title]);
  if (linkedinUrl !== c.linkedinUrl) changed.push(["linkedin", linkedinUrl]);
  await db.contact.update({
    where: { id },
    data: {
      firstName, lastName, fullName: [firstName, lastName].filter(Boolean).join(" "), email, phone, linkedinUrl, title, titleNormalized: titleNorm,
      ...(title !== c.title ? { function: inferFunction(titleNorm), seniority: inferSeniority(titleNorm), buyingRole: "unknown" as const } : {}),
      department: str(fd, "department") ?? null, location: str(fd, "location") ?? null, personNotes: str(fd, "personNotes") ?? null,
      ...(changed.length ? { identityConfidence: null, readiness: null, readinessReasons: [] } : {}),
    },
  });
  // Edited identity fields are re-verified before any outreach.
  for (const [field, value] of changed) await setContactField(id, field, { value, status: "unknown", source: "manual" });
  await refreshPerson(id);
  return { ok: true, message: "Saved" };
}

export async function deletePersonAction(id: string): Promise<ActionState> {
  await logAction("person.delete", { contactId: id });
  const c = await db.contact.findUnique({ where: { id } });
  if (!c) return { ok: false, message: "Person not found" };
  await db.reviewItem.deleteMany({ where: { contactId: id } });
  await db.pipelineEvent.updateMany({ where: { contactId: id }, data: { contactId: null } });
  await db.$transaction([db.reply.deleteMany({ where: { contactId: id } }), db.message.deleteMany({ where: { contactId: id } }), db.contact.delete({ where: { id } })]);
  await db.pipelineEvent.create({ data: { accountId: c.accountId, stage: 0, step: "people.deleted", outcome: "info", reason: `${c.fullName} deleted by a user` } });
  refresh("/people", `/accounts/${c.accountId}`);
  return { ok: true, message: `${c.fullName} deleted` };
}

/** After an import has been processed: what the intake and research did for its companies. */
export async function importResearchSummaryAction(batchId: string) {
  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return null;
  const ids = (await db.account.findMany({ where: { lastImportBatchId: batchId }, select: { id: true } })).map((a) => a.id);
  const since = batch.createdAt;
  const [events, plans] = await Promise.all([
    db.pipelineEvent.findMany({ where: { accountId: { in: ids }, step: { in: ["intake.website", "intake.firmographics"] }, createdAt: { gte: since } }, select: { step: true, outcome: true, reason: true } }),
    db.researchPlan.findMany({ where: { accountId: { in: ids }, createdAt: { gte: since } }, select: { depth: true, skipped: true } }),
  ]);
  return {
    companies: ids.length,
    websitesFound: events.filter((e) => e.step === "intake.website" && e.outcome === "pass").length,
    websitesMissing: events.filter((e) => e.step === "intake.website" && e.outcome === "block").length,
    profilesFilled: events.filter((e) => e.step === "intake.firmographics" && e.outcome === "pass").length,
    deepDives: plans.filter((p) => p.depth?.startsWith("deep")).length,
    engagedDeepDives: plans.filter((p) => p.depth?.includes("engaged on LinkedIn")).length,
    skippedKnown: plans.reduce((n, p) => n + (p.skipped as { reason: string }[]).filter((x) => x.reason.startsWith("Known from import")).length, 0),
  };
}

// ── Discover ──



/** Lift a company-wide outreach pause (after an objection was handled, or to end a "not now" early). */
export async function resumeOutreachAction(accountId: string): Promise<ActionState> {
  const { resumeCompany } = await import("@/lib/pipeline/coordination");
  const { newContext } = await import("@/lib/pipeline/context");
  const { getMe } = await import("@/lib/me");
  const me = await getMe();
  const n = await resumeCompany(accountId, newContext(), `resumed by ${me?.email ?? "a team member"}`);
  refresh(`/accounts/${accountId}`, "/review", "/outreach");
  return { ok: true, message: `Outreach resumed: ${n} sequence${n === 1 ? "" : "s"} active again. Due emails are drafted on the next run.` };
}

// ── Possible blockers: a person decides (never the AI on its own) ──

/** Keep the company: the bad news is set aside (kept for the record) and research carries on from readiness. */
export async function keepCompanyAction(reviewId: string, note?: string): Promise<ActionState> {
  await logAction("company.keep", { reviewId, detail: note });
  const r = await db.reviewItem.findUnique({ where: { id: reviewId } });
  if (!r?.accountId) return { ok: false, message: "This decision has no company" };
  const me = await (await import("@/lib/me")).getMe();
  const gate = (r.payload as { gate?: string } | null)?.gate;
  // Bad news: set those reports aside and carry on from the readiness check. A rule (targeting, fit,
  // relationship): the "Kept" decision stops that rule from pausing the company again; carry on from fit.
  const badNews = r.type === "possible_blocker" || gate === "blocker";
  if (badNews) await db.evidence.updateMany({ where: { accountId: r.accountId, isNegative: true, flagged: false }, data: { flagged: true, flagReason: `Not a blocker: kept by ${me?.name ?? "a person"}` } });
  await db.reviewItem.update({ where: { id: reviewId }, data: { status: "resolved", resolution: `Kept by ${me?.email ?? "a person"}${note ? ` · ${note}` : ""}`, resolvedAt: new Date() } });
  await db.account.update({ where: { id: r.accountId }, data: { pipelineStatus: "queued", queuedFromStage: badNews ? 10 : 3, nextRetryAt: null, disqualifyReason: null } });
  await startBackgroundQueue();
  refresh("/review", "/", `/accounts/${r.accountId}`);
  return { ok: true, message: "Kept: research carries on from the readiness check" };
}

/** Approve the rejection: the company is ruled out; the record and its evidence stay. */
export async function approveRejectionAction(reviewId: string, note?: string): Promise<ActionState> {
  await logAction("company.reject", { reviewId, detail: note });
  const r = await db.reviewItem.findUnique({ where: { id: reviewId } });
  if (!r?.accountId) return { ok: false, message: "This decision has no company" };
  const me = await (await import("@/lib/me")).getMe();
  await db.account.update({ where: { id: r.accountId }, data: { stage: "DISQUALIFIED", disqualifyReason: `${r.reason.replace(/, reported by one source only, needs a person to check/, "")} (confirmed by ${me?.name ?? "a person"})`, pipelineStatus: "idle" } });
  await db.reviewItem.update({ where: { id: reviewId }, data: { status: "resolved", resolution: `Rejection approved by ${me?.email ?? "a person"}${note ? ` · ${note}` : ""}`, resolvedAt: new Date() } });
  refresh("/review", "/", `/accounts/${r.accountId}`);
  return { ok: true, message: "Ruled out. The company and its evidence are kept for the record" };
}

/** Research the company again from scratch before deciding. */
export async function moreResearchAction(reviewId: string): Promise<ActionState> {
  await logAction("company.research_again", { reviewId });
  const r = await db.reviewItem.findUnique({ where: { id: reviewId } });
  if (!r?.accountId) return { ok: false, message: "This decision has no company" };
  await prepareReResearch(r.accountId);
  await startBackgroundQueue();
  refresh("/review", `/accounts/${r.accountId}`);
  return { ok: true, message: "Researching again; a new decision appears if the blocker still stands" };
}

/**
 * Decide a whole group on Approvals (same type, same reason) by running the single-item decision
 * once per item, each noted "Batch: <reason>". Items someone already decided are skipped and named.
 */
export async function decideGroupAction(ids: string[], decision: GroupDecision, reason: string): Promise<ActionState> {
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some((id) => typeof id !== "string")) return { ok: false, message: "Nothing to decide" };
  if (!["reject", "keep", "drop", "confirm"].includes(decision)) return { ok: false, message: "Unknown decision" };
  const note = `Batch: ${String(reason ?? "").slice(0, 120)}`;
  const items = await db.reviewItem.findMany({ where: { id: { in: ids } }, select: { id: true, type: true, status: true, resolution: true } });
  const { ActionDenied } = await import("@/lib/roles");
  let done = 0, failed = 0;
  const skipped: { resolution: string | null }[] = [];
  for (const it of items) {
    if (it.status !== "open") { skipped.push(it); continue; }
    if (!decisionFits(decision, it.type)) { failed++; continue; }
    try {
      const r = decision === "reject" ? await approveRejectionAction(it.id, note)
        : decision === "keep" ? await keepCompanyAction(it.id, note)
        : await resolveIdentityAction(it.id, decision, note);
      if (r?.ok) done++; else failed++;
    } catch (e) {
      // A role that may not decide is refused on the first item: say so instead of trying the rest.
      if (!done && e instanceof ActionDenied) return { ok: false, message: e.message };
      failed++;
    }
  }
  // Who decided the skipped ones: the email in their decision text, as the person's name.
  const emails = [...new Set(skipped.flatMap((s) => s.resolution?.match(/\bby ([^\s@]+@[^\s·]+)/)?.[1] ?? []))];
  const users = emails.length ? await db.user.findMany({ where: { email: { in: emails } }, select: { name: true, email: true } }) : [];
  const deciders = emails.map((e) => users.find((u) => u.email === e)?.name || e);
  refresh("/review", "/");
  return { ok: done > 0 || failed === 0, message: batchResult(decision, { done, skipped: skipped.length, deciders, failed }) };
}
