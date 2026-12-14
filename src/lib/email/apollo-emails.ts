// Emails sent by Apollo sequences, tracked here. Apollo does the sending; this app never sends them.
// Each sync reads Apollo's sequences and sequence emails, records every email once (by Apollo's id),
// updates its status, and adds an event the first time something happens to it (sent, opened,
// clicked, replied, bounced, unsubscribed, …). Emails are matched to people here by email address.

import { baseDb } from "@/lib/db-base";
import { logEvent, type RunContext } from "@/lib/pipeline/context";
import { APOLLO_EMAIL_STATS, APOLLO_REPLY_CLASSES, apolloSequenceEmails, apolloSequences, type ApolloRawMessage, type ApolloRawSequence } from "@/lib/adapters/live/apollo";

const env = (name: string) => process.env[name]?.trim() || undefined;
const HOUR = 3_600_000;
export const SYNC_STEP = "apollo.emails";

export type EmailStatus = "scheduled" | "sending" | "delivered" | "bounced" | "failed" | "paused" | "draft" | "other";
export type EventType = "scheduled" | "sent" | "opened" | "clicked" | "replied" | "bounced" | "unsubscribed" | "spam_blocked" | "failed";

export const STATUS_LABEL: Record<EmailStatus, string> = {
  scheduled: "Scheduled", sending: "Sending", delivered: "Delivered", bounced: "Bounced", failed: "Not sent", paused: "Paused", draft: "Draft", other: "Other",
};
export const EVENT_LABEL: Record<EventType, string> = {
  scheduled: "Scheduled", sent: "Sent", opened: "Opened", clicked: "Link clicked", replied: "Replied", bounced: "Bounced", unsubscribed: "Unsubscribed", spam_blocked: "Blocked as spam", failed: "Not sent",
};
/** Apollo reply classes that mean "a person should answer now". */
export const HOT_REPLY = new Set(["willing_to_meet", "follow_up_question"]);

export const REPLY_CLASS_LABEL: Record<string, string> = {
  willing_to_meet: "Willing to meet", follow_up_question: "Follow-up question", person_referral: "Referred someone else", out_of_office: "Out of office",
  already_left_company_or_not_right_person: "Wrong person / left", not_interested: "Not interested", unsubscribe: "Asked to unsubscribe", none_of_the_above: "Other reply",
};

// ── Reading Apollo's records ──

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const when = (v: unknown) => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};
const pick = (o: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (o[k] != null && o[k] !== "") return o[k];
  return undefined;
};
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function htmlToText(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<(p|div|li|h\d)(\s[^>]*)?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "").trim();
}

/** Apollo's status word, in this app's terms. */
export function mapStatus(raw: string | null, m: { bounced?: boolean; sentAt?: Date | null }): EmailStatus {
  if (m.bounced) return "bounced";
  const s = (raw ?? "").toLowerCase();
  if (["completed", "delivered", "sent"].includes(s)) return "delivered";
  if (["scheduled", "pending", "queued", "upcoming"].includes(s)) return "scheduled";
  if (["delivering", "sending", "in_progress"].includes(s)) return "sending";
  if (["failed", "not_sent", "error", "canceled", "cancelled"].includes(s)) return "failed";
  if (s === "paused") return "paused";
  if (["drafted", "draft", "needs_approval"].includes(s)) return "draft";
  if (m.sentAt) return "delivered";
  return "other";
}

export type NormalizedEmail = {
  apolloId: string;
  sequenceId: string | null;
  stepNumber: number | null;
  apolloContactId: string | null;
  toEmail: string;
  toName: string | null;
  fromEmail: string | null;
  fromName: string | null;
  subject: string | null;
  bodyText: string | null;
  apolloStatus: string | null;
  status: EmailStatus;
  notSentReason: string | null;
  dueAt: Date | null;
  sentAt: Date | null;
  opens: number;
  clicks: number;
  openedAt: Date | null;
  clickedAt: Date | null;
  repliedAt: Date | null;
  bouncedAt: Date | null;
};

/** One Apollo sequence email in this app's terms; null when it has no id or no recipient. */
export function normalizeMessage(m: ApolloRawMessage): NormalizedEmail | null {
  const apolloId = str(m.id);
  const contact = obj(m.contact);
  const recipient = obj(Array.isArray(m.recipients) ? m.recipients[0] : undefined);
  const toEmail = str(pick(m, "to_email", "to_address")) ?? str(recipient.raw_address) ?? str(recipient.email) ?? str(contact.email);
  if (!apolloId || !toEmail) return null;
  const step = obj(m.emailer_step);
  const sentAt = when(pick(m, "completed_at", "sent_at", "delivered_at"));
  const bounced = m.bounce === true || m.bounced === true || Boolean(pick(m, "bounced_at"));
  const apolloStatus = str(m.status);
  const html = str(pick(m, "body_html"));
  const opens = num(pick(m, "num_opens", "open_count", "opens_count")) ?? 0;
  const clicks = num(pick(m, "num_clicks", "click_count", "clicks_count")) ?? 0;
  return {
    apolloId,
    sequenceId: str(pick(m, "emailer_campaign_id", "campaign_id")),
    stepNumber: num(pick(step, "position")) ?? num(pick(m, "emailer_step_position", "step_number", "step")),
    apolloContactId: str(m.contact_id) ?? str(contact.id),
    toEmail: toEmail.toLowerCase(),
    toName: str(pick(m, "to_name")) ?? str(contact.name) ?? ([str(contact.first_name), str(contact.last_name)].filter(Boolean).join(" ") || null),
    fromEmail: str(pick(m, "from_email", "from_address"))?.toLowerCase() ?? null,
    fromName: str(pick(m, "from_name")),
    subject: str(m.subject),
    bodyText: str(pick(m, "body_text")) ?? (html ? htmlToText(html) : null),
    apolloStatus,
    status: mapStatus(apolloStatus, { bounced, sentAt }),
    notSentReason: str(pick(m, "failure_reason", "not_sent_reason", "not_sent_reason_cd")),
    dueAt: when(pick(m, "due_at", "scheduled_at")),
    sentAt,
    opens,
    clicks,
    openedAt: when(pick(m, "first_opened_at", "opened_at", "last_opened_at")),
    clickedAt: when(pick(m, "first_clicked_at", "clicked_at", "last_clicked_at")),
    repliedAt: when(pick(m, "replied_at", "reply_at")),
    bouncedAt: when(pick(m, "bounced_at")),
  };
}

export function normalizeSequence(s: ApolloRawSequence) {
  const apolloId = str(s.id);
  if (!apolloId) return null;
  const stats: Record<string, number> = {};
  for (const k of ["unique_scheduled", "unique_delivered", "unique_bounced", "unique_opened", "unique_replied", "unique_clicked", "unique_unsubscribed", "unique_spam_blocked", "num_contacts", "active_count", "finished_count", "paused_count"]) {
    const v = num(s[k]);
    if (v != null) stats[k.replace(/^unique_/, "")] = v;
  }
  return {
    apolloId,
    name: str(s.name) ?? "Untitled sequence",
    active: s.active === true,
    archived: s.archived === true,
    steps: num(pick(s, "num_steps", "steps_count")) ?? (Array.isArray(s.emailer_steps) ? s.emailer_steps.length : null),
    stats,
  };
}

/** The status an email should show after what Apollo's filters said about it. */
export function settle(n: NormalizedEmail, flags: Set<string>): EmailStatus {
  if (flags.has("bounced")) return "bounced";
  return n.status;
}

// ── Sync ──

export function apolloEmailsConfigured() {
  return Boolean(env("APOLLO_API_KEY")) || process.env.ADAPTER_MODE === "mock";
}

type Source = {
  sequences: ApolloRawSequence[];
  emails: ApolloRawMessage[] & { truncated?: boolean };
  /** Apollo id → the stats Apollo's filters returned it under (opened, replied, …) */
  flags: Map<string, Set<string>>;
  /** Apollo id → reply class */
  replyClass: Map<string, string>;
};

async function readApollo(key: string): Promise<Source> {
  const [sequences, emails] = await Promise.all([apolloSequences(key), apolloSequenceEmails(key)]);
  const flags = new Map<string, Set<string>>();
  const replyClass = new Map<string, string>();
  for (const stat of APOLLO_EMAIL_STATS) {
    for (const m of await apolloSequenceEmails(key, { stat }, 5)) {
      const id = str(m.id);
      if (id) (flags.get(id) ?? flags.set(id, new Set()).get(id)!).add(stat);
    }
  }
  if (flags.size) {
    for (const cls of APOLLO_REPLY_CLASSES) {
      for (const m of await apolloSequenceEmails(key, { replyClass: cls }, 3)) {
        const id = str(m.id);
        if (id) replyClass.set(id, cls);
      }
    }
  }
  return { sequences, emails, flags, replyClass };
}

export type SyncResult = { emails: number; created: number; updated: number; events: number; sequences: number; matched: number; truncated?: boolean; skipped?: string; error?: string; signals?: number; tasks?: number; handoffs?: number };

/**
 * Read Apollo and record what happened. `sellerId`: the client the Apollo account belongs to.
 * `source` replaces the Apollo calls (sample mode and tests).
 */
export async function syncApolloEmails(ctx: RunContext, sellerId: string, opts: { source?: Source; force?: boolean; noActions?: boolean } = {}): Promise<SyncResult> {
  const empty = { emails: 0, created: 0, updated: 0, events: 0, sequences: 0, matched: 0 };
  let src = opts.source;
  if (!src) {
    const key = env("APOLLO_API_KEY");
    if (process.env.ADAPTER_MODE === "mock") src = await sampleSource(sellerId);
    else if (!key) return { ...empty, skipped: "Apollo key is not set on the server" };
    else {
      if (!opts.force) {
        const last = await baseDb.pipelineEvent.findFirst({ where: { step: SYNC_STEP, outcome: "pass", createdAt: { gte: new Date(ctx.now.getTime() - HOUR + 60_000) } }, select: { id: true } });
        if (last) return { ...empty, skipped: "synced in the last hour" };
      }
      try {
        src = await readApollo(key);
      } catch (e) {
        const msg = e instanceof Error ? e.message.slice(0, 300) : "Apollo request failed";
        await logEvent(ctx, { stage: 0, step: SYNC_STEP, outcome: "error", reason: msg, data: { sellerId } });
        return { ...empty, error: msg };
      }
    }
  }

  // Sequences
  const seqName = new Map<string, string>();
  for (const raw of src.sequences) {
    const s = normalizeSequence(raw);
    if (!s) continue;
    seqName.set(s.apolloId, s.name);
    await baseDb.apolloSequence.upsert({
      where: { sellerId_apolloId: { sellerId, apolloId: s.apolloId } },
      create: { sellerId, ...s },
      update: { name: s.name, active: s.active, archived: s.archived, steps: s.steps, stats: s.stats },
    });
  }

  // People in this client with the same email address
  const all = src.emails.map(normalizeMessage).filter((n): n is NormalizedEmail => Boolean(n));
  const addrs = [...new Set(all.map((n) => n.toEmail))];
  const people = addrs.length
    ? await baseDb.contact.findMany({ where: { email: { in: addrs, mode: "insensitive" }, account: { sellerId } }, select: { id: true, email: true, accountId: true } })
    : [];
  const byEmail = new Map(people.map((p) => [p.email!.toLowerCase(), p]));

  const existing = new Map((await baseDb.apolloEmail.findMany({ where: { sellerId, apolloId: { in: all.map((n) => n.apolloId) } } })).map((r) => [r.apolloId, r]));
  const r: SyncResult = { ...empty, emails: all.length, sequences: seqName.size, truncated: src.emails.truncated };
  const now = ctx.now;

  for (const n of all) {
    const flags = src.flags.get(n.apolloId) ?? new Set<string>();
    const cls = src.replyClass.get(n.apolloId) ?? null;
    const prev = existing.get(n.apolloId);
    const person = byEmail.get(n.toEmail);
    if (person) r.matched++;
    const status = settle(n, flags);
    // A date Apollo gave wins; otherwise the first time a sync saw it happen.
    const first = (given: Date | null, before: Date | null | undefined, happened: boolean) => given ?? before ?? (happened ? now : null);
    const openedAt = first(n.openedAt, prev?.openedAt, flags.has("opened") || n.opens > 0);
    const clickedAt = first(n.clickedAt, prev?.clickedAt, flags.has("clicked") || n.clicks > 0);
    const repliedAt = first(n.repliedAt, prev?.repliedAt, flags.has("replied") || Boolean(cls));
    const bouncedAt = first(n.bouncedAt, prev?.bouncedAt, status === "bounced");
    const unsubscribedAt = first(null, prev?.unsubscribedAt, flags.has("unsubscribed"));
    const spamBlockedAt = first(null, prev?.spamBlockedAt, flags.has("spam_blocked"));
    const times = [n.sentAt, openedAt, clickedAt, repliedAt, bouncedAt, unsubscribedAt, spamBlockedAt, n.dueAt].filter((d): d is Date => Boolean(d));
    const lastEventAt = times.length ? new Date(Math.max(...times.map((d) => d.getTime()))) : prev?.lastEventAt ?? now;
    const data = {
      sequenceId: n.sequenceId,
      sequenceName: (n.sequenceId && seqName.get(n.sequenceId)) ?? prev?.sequenceName ?? null,
      stepNumber: n.stepNumber,
      contactId: person?.id ?? prev?.contactId ?? null,
      accountId: person?.accountId ?? prev?.accountId ?? null,
      apolloContactId: n.apolloContactId,
      toEmail: n.toEmail,
      toName: n.toName,
      fromEmail: n.fromEmail,
      fromName: n.fromName,
      subject: n.subject,
      bodyText: n.bodyText ? n.bodyText.slice(0, 20_000) : null,
      status,
      apolloStatus: n.apolloStatus,
      notSentReason: n.notSentReason,
      dueAt: n.dueAt,
      sentAt: n.sentAt ?? prev?.sentAt ?? null,
      openedAt, clickedAt, repliedAt, bouncedAt, unsubscribedAt, spamBlockedAt,
      opens: Math.max(n.opens, prev?.opens ?? 0, openedAt ? 1 : 0),
      clicks: Math.max(n.clicks, prev?.clicks ?? 0, clickedAt ? 1 : 0),
      replyClass: cls ?? prev?.replyClass ?? null,
      lastEventAt,
    };
    const row = prev
      ? await baseDb.apolloEmail.update({ where: { id: prev.id }, data })
      : await baseDb.apolloEmail.create({ data: { sellerId, apolloId: n.apolloId, ...data } });
    if (prev) r.updated++;
    else r.created++;

    // Events: the first time each thing happened
    const ev: { type: EventType; at: Date | null; detail?: string | null }[] = [
      { type: "scheduled", at: status === "scheduled" ? n.dueAt ?? now : null, detail: n.dueAt ? `Due ${n.dueAt.toISOString()}` : null },
      { type: "sent", at: data.sentAt },
      { type: "opened", at: openedAt },
      { type: "clicked", at: clickedAt },
      { type: "replied", at: repliedAt, detail: cls },
      { type: "bounced", at: bouncedAt },
      { type: "unsubscribed", at: unsubscribedAt },
      { type: "spam_blocked", at: spamBlockedAt },
      { type: "failed", at: status === "failed" ? now : null, detail: n.notSentReason },
    ];
    const fresh = new Set<string>();
    for (const e of ev) {
      if (!e.at) continue;
      const made = await baseDb.apolloEmailEvent.createMany({ data: [{ emailId: row.id, type: e.type, at: e.at, detail: e.detail ?? null }], skipDuplicates: true });
      r.events += made.count;
      if (made.count) fresh.add(e.type);
    }
    // New opens, clicks, replies, bounces and unsubscribes become signals and work for the owner (once each).
    if (fresh.size && row.accountId && !opts.noActions) {
      const { actOnApolloEmail } = await import("./apollo-actions");
      const a = await actOnApolloEmail(ctx, row, fresh);
      r.signals = (r.signals ?? 0) + a.signals;
      r.tasks = (r.tasks ?? 0) + a.tasks;
      r.handoffs = (r.handoffs ?? 0) + a.handoffs;
    }
  }

  await logEvent(ctx, { stage: 0, step: SYNC_STEP, outcome: "pass", reason: `${r.emails} emails (${r.created} new), ${r.events} new events, ${r.sequences} sequences${r.tasks || r.handoffs ? `; ${r.tasks ?? 0} task(s), ${r.handoffs ?? 0} hand-off(s)` : ""}`, data: { sellerId, ...r } });
  return r;
}

/** The last sync for a client: when, and what it found or why it failed. */
export async function lastSync(sellerId: string) {
  const rows = await baseDb.pipelineEvent.findMany({ where: { step: SYNC_STEP }, orderBy: { createdAt: "desc" }, take: 20, select: { createdAt: true, outcome: true, reason: true, data: true } });
  return rows.find((e) => (e.data as { sellerId?: string } | null)?.sellerId === sellerId) ?? null;
}

/** How old the last sync may be before opening Emails starts a new one in the background. */
export const AUTO_SYNC_MINUTES = 30;

/**
 * Keeps Apollo emails current without anyone pressing a button: when the Emails page is opened and the
 * last sync (successful or not) is older than AUTO_SYNC_MINUTES, a sync starts in the background.
 * Only for the client the Apollo account belongs to; never two at once. Returns whether one started.
 */
export async function autoSyncIfStale(sellerId: string | null): Promise<boolean> {
  if (!sellerId || !apolloEmailsConfigured()) return false;
  const { apolloOwnerClient } = await import("@/lib/web/apollo-sync");
  if ((await apolloOwnerClient()) !== sellerId) return false;
  const last = await lastSync(sellerId);
  if (last && Date.now() - last.createdAt.getTime() < AUTO_SYNC_MINUTES * 60_000) return false;
  const { startJob } = await import("@/lib/jobs");
  const r = await startJob("apollo_emails", { sellerId, label: "Sync emails from Apollo", createdBy: null });
  return r.ok;
}

/** A sync running right now for this client, if any. */
export async function syncRunning(sellerId: string | null) {
  if (!sellerId) return false;
  return Boolean(await baseDb.backgroundJob.findFirst({ where: { kind: "apollo_emails", sellerId, status: { in: ["queued", "running"] }, createdAt: { gte: new Date(Date.now() - 15 * 60_000) } }, select: { id: true } }));
}

/** The scheduled sync: for the client the Apollo account belongs to, at most once an hour. */
export async function scheduledApolloEmailSync(ctx: RunContext) {
  if (!apolloEmailsConfigured()) return { skipped: "Apollo key is not set" };
  try {
    const { apolloOwnerClient } = await import("@/lib/web/apollo-sync");
    const owner = await apolloOwnerClient();
    return { client: owner, ...(await syncApolloEmails(ctx, owner)) };
  } catch (e) {
    return { error: e instanceof Error ? e.message.slice(0, 300) : String(e) };
  }
}

// ── Sample data (ADAPTER_MODE=mock only): plausible Apollo records for people already in the app ──

async function sampleSource(sellerId: string): Promise<Source> {
  const people = await baseDb.contact.findMany({ where: { email: { not: null }, account: { sellerId } }, select: { email: true, fullName: true, account: { select: { name: true } } }, orderBy: { createdAt: "asc" }, take: 14 });
  const seqs = [
    { id: "seq_ops", name: "Ops leaders · hub expansion", active: true, num_steps: 3, unique_scheduled: 6, unique_delivered: 18, unique_opened: 11, unique_replied: 3, unique_bounced: 1 },
    { id: "seq_fin", name: "Finance · vendor onboarding", active: true, num_steps: 4, unique_scheduled: 3, unique_delivered: 9, unique_opened: 5, unique_replied: 1 },
  ];
  const t = (h: number) => new Date(Date.now() - h * HOUR).toISOString();
  const emails: ApolloRawMessage[] = [];
  const flags = new Map<string, Set<string>>();
  const replyClass = new Map<string, string>();
  const plan: [string, number, string, number, string[], string?][] = [
    ["completed", 1, "seq_ops", 70, ["opened", "replied"], "willing_to_meet"],
    ["completed", 1, "seq_ops", 52, ["opened", "clicked"]],
    ["completed", 2, "seq_ops", 30, ["opened"]],
    ["completed", 1, "seq_fin", 26, []],
    ["completed", 1, "seq_fin", 20, ["bounced"]],
    ["scheduled", 2, "seq_ops", -18, []],
    ["completed", 1, "seq_ops", 9, ["opened", "replied"], "follow_up_question"],
    ["failed", 1, "seq_fin", 6, []],
    ["completed", 3, "seq_ops", 4, ["opened"]],
    ["scheduled", 2, "seq_fin", -40, []],
    ["completed", 1, "seq_ops", 2, ["replied"], "out_of_office"],
    ["completed", 2, "seq_fin", 1, ["unsubscribed"]],
  ];
  plan.forEach(([status, step, seq, hours, fl, cls], i) => {
    const p = people[i % Math.max(1, people.length)];
    if (!p?.email) return;
    const id = `sample_msg_${i + 1}`;
    const company = p.account?.name ?? "your team";
    emails.push({
      id, status, emailer_campaign_id: seq, emailer_step: { position: step }, contact_id: `sample_ct_${i + 1}`,
      to_email: p.email, to_name: p.fullName, from_email: "maya@trilliantdigital.com", from_name: "Maya Chen",
      subject: step === 1 ? `Partner onboarding at ${company}` : `Re: Partner onboarding at ${company}`,
      body_text: `Hi ${p.fullName?.split(" ")[0] ?? "there"},\n\nNoticed ${company} is growing its partner network. Onboarding checks usually become the bottleneck at that pace.\n\nWorth a 20-minute call next week?\n\nMaya`,
      due_at: t(hours), completed_at: status === "completed" ? t(hours) : null, failure_reason: status === "failed" ? "Contact email is unverified" : null,
      num_opens: fl.includes("opened") ? 2 : 0, num_clicks: fl.includes("clicked") ? 1 : 0,
    });
    if (fl.length) flags.set(id, new Set(fl));
    if (cls) replyClass.set(id, cls);
  });
  return { sequences: seqs, emails, flags, replyClass };
}
