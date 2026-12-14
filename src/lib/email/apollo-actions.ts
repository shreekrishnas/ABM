// What the app does when Apollo reports something new about an email it sent: opens, clicks and
// replies become engagement signals (intent, timeline, "Why now"), and replies become work for the
// account owner (a hand-off, a task, or a stop). Nothing here sends email or uses AI.
// Each event type is acted on once per email: the caller passes only events created in this sync.

import type { ApolloEmail } from "@prisma/client";
import { baseDb } from "@/lib/db-base";
import { logEvent, type RunContext } from "@/lib/pipeline/context";
import { recordSignal, quickHandoff } from "@/lib/pipeline/stages/engagement";
import { HOT_REPLY, REPLY_CLASS_LABEL } from "./apollo-emails";

const DAY = 86_400_000;
/** Older replies (e.g. the first sync reading months of history) are recorded as signals only, not turned into tasks. */
export const ACT_WITHIN_DAYS = 14;


export type ApolloEventType = "opened" | "clicked" | "replied" | "unsubscribed" | "bounced";

export interface ReplyPlan {
  handoff: boolean;
  task: { title: string; body: string; dueInDays: number } | null;
  suppress: boolean;
}

/** What a reply of a given Apollo class should lead to. Pure, so it can be tested. */
export function replyPlan(cls: string | null, who: string, company: string, where: string): ReplyPlan {
  const label = cls ? REPLY_CLASS_LABEL[cls] ?? cls : null;
  switch (cls) {
    case "willing_to_meet":
      return { handoff: true, suppress: false, task: { title: `Book a meeting with ${who} (${company})`, body: `${who} replied "${label}" to ${where} in Apollo. Answer within 24 hours.`, dueInDays: 1 } };
    case "follow_up_question":
      return { handoff: true, suppress: false, task: { title: `Answer ${who}'s question (${company})`, body: `${who} asked a follow-up question in reply to ${where} in Apollo. Answer within 24 hours.`, dueInDays: 1 } };
    case "person_referral":
      return { handoff: false, suppress: false, task: { title: `Contact the person ${who} referred you to (${company})`, body: `${who} pointed to someone else in reply to ${where}. Read the reply in Apollo and add that person.`, dueInDays: 2 } };
    case "already_left_company_or_not_right_person":
      return { handoff: false, suppress: false, task: { title: `Find the right contact at ${company}`, body: `${who} has left or is not the right person (reply to ${where}). Find who now owns this area.`, dueInDays: 3 } };
    case "out_of_office":
      return { handoff: false, suppress: false, task: { title: `Follow up with ${who} after their leave (${company})`, body: `${who} is out of office (reply to ${where}). Check the return date in Apollo before following up.`, dueInDays: 7 } };
    case "not_interested":
      return { handoff: false, suppress: false, task: null };
    case "unsubscribe":
      return { handoff: false, suppress: true, task: null };
    default:
      // A reply Apollo has not classified (or classed as "other"): someone should read it.
      return { handoff: false, suppress: false, task: { title: `Read ${who}'s reply (${company})`, body: `${who} replied to ${where} in Apollo${label ? ` (${label})` : ""}. Read it and decide the next step.`, dueInDays: 1 } };
  }
}

const SIGNAL: Partial<Record<ApolloEventType, "email_open" | "email_click" | "email_reply">> = { opened: "email_open", clicked: "email_click", replied: "email_reply" };

/** Act on the new events of one Apollo email. Never throws into the sync. */
export async function actOnApolloEmail(ctx: RunContext, row: ApolloEmail, fresh: Set<string>): Promise<{ signals: number; tasks: number; handoffs: number; suppressed: number }> {
  const out = { signals: 0, tasks: 0, handoffs: 0, suppressed: 0 };
  if (!row.accountId || !fresh.size) return out;
  try {
    const where = `${row.sequenceName ? `"${row.sequenceName}"` : "an Apollo sequence"}${row.stepNumber ? ` step ${row.stepNumber}` : ""}`;
    const detail = `Apollo: ${row.sequenceName ?? "sequence"}${row.stepNumber ? ` step ${row.stepNumber}` : ""}`;
    const at: Record<string, Date | null> = { opened: row.openedAt, clicked: row.clickedAt, replied: row.repliedAt };
    const recentReply = fresh.has("replied") && (!row.repliedAt || ctx.now.getTime() - row.repliedAt.getTime() <= ACT_WITHIN_DAYS * DAY);
    const hot = recentReply && HOT_REPLY.has(row.replyClass ?? "");
    const account = await baseDb.account.findUnique({ where: { id: row.accountId } });
    if (!account) return out;
    const contact = row.contactId ? await baseDb.contact.findUnique({ where: { id: row.contactId }, select: { id: true, fullName: true, titleNormalized: true, title: true } }) : null;
    const who = contact?.fullName ?? row.toName ?? row.toEmail;

    // A hot reply opens the hand-off first, so the score step below doesn't open a second one.
    if (hot) {
      const open = await baseDb.handoff.findFirst({ where: { accountId: account.id, acknowledgedAt: null } });
      if (!open) {
        await quickHandoff(account, "positive_reply", `${who} replied "${REPLY_CLASS_LABEL[row.replyClass!] ?? row.replyClass}" to ${where} in Apollo`, ctx,
          contact ? [{ name: contact.fullName, title: contact.titleNormalized ?? contact.title, signals: ["email_reply"] }] : []);
        out.handoffs++;
      }
    }

    // Engagement signals (feed intent, the timeline and "Why now")
    for (const t of ["opened", "clicked", "replied"] as const) {
      if (!fresh.has(t)) continue;
      // An unsubscribe is a reply too, but not one that shows interest.
      if (t === "replied" && row.replyClass === "unsubscribe") continue;
      await recordSignal({ accountId: account.id, contactId: row.contactId, type: SIGNAL[t]!, source: "email_provider", detail, occurredAt: at[t] ?? ctx.now }, ctx,
        { noAi: true, whyNow: `${who} ${t === "replied" ? "replied to" : t === "clicked" ? "clicked a link in" : "opened"} ${where} in Apollo` });
      out.signals++;
    }

    // Work for the owner
    if (recentReply) {
      const plan = replyPlan(row.replyClass, who, account.name, where);
      if (plan.task) {
        await baseDb.task.create({ data: { title: plan.task.title, body: plan.task.body, accountId: account.id, contactId: row.contactId, assigneeId: account.ownerId, dueAt: new Date(ctx.now.getTime() + plan.task.dueInDays * DAY), origin: "reply" } });
        out.tasks++;
      }
      if (row.contactId && !plan.suppress && !fresh.has("unsubscribed")) {
        await baseDb.enrollment.updateMany({ where: { contactId: row.contactId, status: "active" }, data: { status: "paused", pausedReason: "replied in Apollo" } });
        if (!hot) await baseDb.contact.updateMany({ where: { id: row.contactId, state: { in: ["new", "selected", "ready", "in_sequence"] } }, data: { state: "replied" } });
      }
    }
    // Opt-outs and bounces apply however old they are.
    if (fresh.has("unsubscribed") || fresh.has("bounced") || (fresh.has("replied") && row.replyClass === "unsubscribe")) out.suppressed += await suppress(row, account.id, ctx, fresh.has("bounced") ? "hard_bounce" : "unsubscribe");

    if (out.signals || out.tasks || out.handoffs) await logEvent(ctx, { accountId: account.id, contactId: row.contactId, stage: 12, step: "apollo.actions", outcome: "info", reason: `${[...fresh].join(", ")}: ${out.signals} signal(s), ${out.tasks} task(s), ${out.handoffs} hand-off(s)${out.suppressed ? ", stopped outreach" : ""}` });
  } catch (e) {
    await logEvent(ctx, { accountId: row.accountId, contactId: row.contactId, stage: 12, step: "apollo.actions", outcome: "error", reason: e instanceof Error ? e.message.slice(0, 300) : String(e) }).catch(() => undefined);
  }
  return out;
}

/** Stop all outreach to this address from the app: suppression list, sequences, contact state. */
async function suppress(row: ApolloEmail, accountId: string, ctx: RunContext, reason: "unsubscribe" | "hard_bounce" = "unsubscribe"): Promise<number> {
  const value = row.toEmail.toLowerCase();
  await baseDb.suppression.upsert({ where: { value }, create: { value, reason }, update: {} });
  if (row.contactId) {
    await baseDb.enrollment.updateMany({ where: { contactId: row.contactId, status: "active" }, data: { status: "stopped", pausedReason: reason === "hard_bounce" ? "email bounced in Apollo" : "unsubscribed in Apollo" } });
    await baseDb.contact.update({ where: { id: row.contactId }, data: { state: "suppressed" } });
  }
  await logEvent(ctx, { accountId, contactId: row.contactId, stage: 12, step: "apollo.suppress", outcome: "pass", reason: reason === "hard_bounce" ? "Email bounced in Apollo: address suppressed" : "Unsubscribed in Apollo: address suppressed" });
  return 1;
}
