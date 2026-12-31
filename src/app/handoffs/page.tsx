import { humanize } from "@/lib/labels";
import Link from "next/link";
import { AlertTriangle, Check, Clock, Globe, MessageSquareReply, Phone, Undo2 } from "lucide-react";
import { db } from "@/lib/db";
import { CONFIG } from "@/lib/config";
import { visitSummary } from "@/lib/web/visits";
import { latestBrief } from "@/lib/brain/strategist";
import { sellerFor } from "@/lib/seller";
import { ActionForm, SubmitButton } from "@/components/client";
import { Avatar, Badge, StageBadge, ago } from "@/components/ui";
import { SearchField } from "@/components/layout/client";
import { EmptyNote, Page, PageHead, Toolbar, ViewTabs } from "@/components/layout/frame";
import { QuickSelect } from "@/components/layout/client";
import { peopleInView } from "@/lib/people";
import { defaultMine, whoAmIHere } from "@/lib/my-role";
import { decideHandoffAction } from "../actions";
import { AddTaskButton } from "@/components/shell/QuickTask";

export const metadata = { title: "Hand-offs" };

type Brief = { whyNow: string; facts: { text: string; factId: string }[]; unknowns: string[]; engaged: { name: string; title: string | null; signals: string[] }[]; anonymousSignals?: number };

/** Why the hand-off happened, in words. */
const TRIGGER_LABEL: Record<string, string> = { positive_reply: "Positive reply", mqa_threshold: `Engagement reached ${CONFIG.engagement.stages.MQA}`, manual: "Handed off by hand" };

/** The briefing's "why now" without the company-name prefix or a trailing "Triggered by …" (the badge says that). */
const cleanWhy = (text: string, company: string) => text.replace(new RegExp(`^${company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s*`, "i"), "").replace(/\s*Triggered by [^.]*\.?$/i, "").trim();

const SEND_BACK_REASONS = ["Not ready yet", "Wrong person engaged", "No budget or timing", "Not a fit for us", "Already in talks elsewhere"];

function timer(due: Date | null, now: Date) {
  if (!due) return null;
  const h = Math.round((due.getTime() - now.getTime()) / 3_600_000);
  return h >= 0 ? { late: false, text: `Respond within ${h < 1 ? "the hour" : `${h}h`}` } : { late: true, text: `Overdue by ${-h < 24 ? `${-h}h` : `${Math.round(-h / 24)}d`}` };
}

/** Hours left to respond, as a bar: full at hand-off time, empty at the deadline; rose under 4 hours or late. */
function TimerBar({ due, now }: { due: Date | null; now: Date }) {
  const t = timer(due, now);
  if (!due || !t) return null;
  const left = (due.getTime() - now.getTime()) / 3_600_000;
  const pct = Math.max(0, Math.min(100, (left / CONFIG.handoff.ackSlaHours) * 100));
  const urgent = t.late || left < 4;
  return (
    <div className={`ho-timer${urgent ? " urgent" : ""}`} role="timer" aria-label={t.text}>
      {t.late ? <AlertTriangle size={14} aria-hidden /> : <Clock size={14} aria-hidden />}
      <b>{t.late ? t.text : `${left < 1 ? "Under an hour" : `${Math.floor(left)}h`} left to respond`}</b>
      <span className="ho-timer-bar" aria-hidden><i style={{ width: `${t.late ? 100 : pct}%` }} /></span>
    </div>
  );
}

type SP = { show?: string; owner?: string; pick?: string; q?: string };

/** Hand-offs (docs/design/redesign/01-engage.md §4): the packet for the first call, and a clear accept or send-back in time. */
export default async function HandoffsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const now = new Date();
  const here = await whoAmIHere();
  // Reps start on their own hand-offs ("Mine"); "any" in the address means everyone's.
  const ownerEff = sp.owner === "any" ? undefined : sp.owner ?? (defaultMine(here) ? here.id ?? undefined : undefined);
  const [allRaw, owners] = await Promise.all([
    db.handoff.findMany({ where: { ...(ownerEff === "none" ? { ownerId: null } : ownerEff ? { ownerId: ownerEff } : {}), ...(sp.q?.trim() ? { account: { name: { contains: sp.q.trim(), mode: "insensitive" as const } } } : {}) }, orderBy: { createdAt: "desc" }, take: 60, include: { account: true, owner: true } }),
    peopleInView(),
  ]);
  // Waiting for a decision first (most overdue on top), then held ones; decided ones in their own views.
  const rank = (h: (typeof allRaw)[number]) => (h.status === "open" && !h.blocked ? 0 : h.status === "open" ? 1 : 2);
  const handoffs = [...allRaw].sort((a, b) => rank(a) - rank(b) || (a.ackDueAt?.getTime() ?? Infinity) - (b.ackDueAt?.getTime() ?? Infinity));
  const open = handoffs.filter((h) => h.status === "open" && !h.blocked);
  const overdue = open.filter((h) => h.ackDueAt && h.ackDueAt < now);
  const decided = handoffs.filter((h) => h.status !== "open");
  const sentBack = decided.filter((h) => h.status === "sent_back");
  const accepted = decided.filter((h) => h.status === "accepted");
  const activeAll = handoffs.filter((h) => h.status === "open");

  const show = sp.show === "overdue" || sp.show === "accepted" || sp.show === "sent_back" ? sp.show : "waiting";
  const active = show === "overdue" ? overdue : show === "waiting" ? activeAll : [];
  const decidedShown = show === "accepted" ? accepted : show === "sent_back" ? sentBack : [];
  // Past three waiting, the list turns compact and the chosen one shows its whole packet.
  const compact = active.length > 3;
  const picked = compact ? active.find((h) => h.id === sp.pick) ?? active[0] : null;
  const shown = compact ? (picked ? [picked] : []) : active;

  const href = (patch: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/handoffs${p.size ? `?${p}` : ""}`;
  };
  const label = (sellerId: string, key: string) => { try { return sellerFor(sellerId).researchQuestions.find((q) => q.key === key)?.label ?? humanize(key); } catch { return humanize(key); } };
  const packets = new Map(await Promise.all(shown.map(async (h) => {
    const [visits, replies, sentApp, sentApollo, brief] = await Promise.all([
      visitSummary({ accountId: h.accountId }, now, 30),
      db.reply.findMany({ where: { contact: { accountId: h.accountId } }, orderBy: { receivedAt: "desc" }, take: 2, include: { contact: { select: { fullName: true, title: true } } } }),
      db.message.count({ where: { contact: { accountId: h.accountId }, sentAt: { not: null } } }),
      db.apolloEmail.count({ where: { accountId: h.accountId, sentAt: { not: null } } }),
      latestBrief(h.accountId),
    ]);
    return [h.id, { visits, replies, sent: sentApp + sentApollo, apollo: sentApollo, next: brief?.nextBestAction ?? null }] as const;
  })));
  const meId = here.id;

  return (
    <Page className="ho-page">
      <PageHead
        eyebrow="Engage"
        title="Hand-offs"
        sub={<span className="pp-line tnum"><b>{activeAll.length}</b> waiting{activeAll.length > open.length ? ` (${activeAll.length - open.length} held)` : ""} · <b>{overdue.length}</b> overdue · respond within <b>{CONFIG.handoff.ackSlaHours}h</b>{sentBack.length ? <> · top send-back reason: {topReason(sentBack.map((h) => h.decisionReason))}</> : null}</span>}
      />
      <Toolbar sticky={false} views={
        <ViewTabs label="Hand-offs" items={[
          { key: "waiting", label: "Waiting", n: activeAll.length, href: href({ show: undefined, pick: undefined }), on: show === "waiting" },
          { key: "overdue", label: "Overdue", n: overdue.length, href: href({ show: "overdue", pick: undefined }), on: show === "overdue" },
          { key: "accepted", label: "Accepted", n: accepted.length, href: href({ show: "accepted", pick: undefined }), on: show === "accepted" },
          { key: "sent_back", label: "Sent back", n: sentBack.length, href: href({ show: "sent_back", pick: undefined }), on: show === "sent_back" },
        ]} />
      }>
        <QuickSelect f={{ key: "owner", label: "Owner", any: "Anyone", options: [...(meId ? [{ value: meId, label: "Mine" }] : []), { value: "none", label: "Unassigned" }, ...owners.filter((u) => u.id !== meId).map((u) => ({ value: u.id, label: u.name }))] }} value={sp.owner ?? ownerEff ?? ""} anyValue={defaultMine(here) ? "any" : ""} />
      </Toolbar>
      <p className="ho-how">When an account is ready (a positive reply, or engagement of {CONFIG.engagement.stages.MQA}), its owner gets this packet and outreach pauses. Accept it, or send it back to nurture with a reason.</p>
      <div className="pf-bar2 ho7-bar">
        <SearchField placeholder="Search hand-offs" />
        <span className="pf-bar2-r"><span className="pf-count tnum">{handoffs.length} shown</span>{sp.q && <Link href={`/handoffs${sp.owner ? `?owner=${encodeURIComponent(sp.owner)}` : ""}`} className="co7-reset">Reset</Link>}</span>
      </div>

      {handoffs.length === 0 && <div className="pf-table"><EmptyNote title={sp.q ? "No hand-offs match" : "No hand-offs yet"} text={sp.q ? "Try another company name." : "They appear when an account becomes ready for sales or someone replies positively."} /></div>}
      {handoffs.length > 0 && (show === "waiting" || show === "overdue") && active.length === 0 && <p className="ho-none"><Check size={15} /> {show === "overdue" ? "Nothing overdue." : "Nothing waiting: every hand-off has been decided."}</p>}

      <div className={compact ? "ho-split" : "ho-stack"}>
        {compact && (
          <nav className="ho-list" aria-label="Waiting hand-offs">
            {active.map((h) => (
              <Link key={h.id} href={href({ pick: h.id })} scroll={false} className={`ho-li${picked?.id === h.id ? " on" : ""}`} aria-current={picked?.id === h.id ? "true" : undefined}>
                <span className="ho-li-t"><Avatar name={h.account.name} id={h.account.id} size={26} /><b>{h.account.name}</b></span>
                <small>{TRIGGER_LABEL[h.trigger] ?? humanize(h.trigger)} · to {h.owner?.name ?? "unassigned"}</small>
                {h.blocked ? <small className="ho-held">Held: briefing failed a fact check</small> : <TimerBar due={h.ackDueAt} now={now} />}
              </Link>
            ))}
          </nav>
        )}
        <div className="ho-cards">
        {shown.map((h) => {
          const b = h.briefing as unknown as Brief;
          const pk = packets.get(h.id);
          const opener = pk?.next ?? (b.engaged[0] ? `Call ${b.engaged[0].name}${b.engaged[0].title ? ` (${b.engaged[0].title})` : ""} and open with: ${cleanWhy(b.whyNow, h.account.name)}` : "Open with the why-now below.");
          return (
            <section key={h.id} className={`ho-card2${h.blocked ? " held" : ""}`}>
              <header className="ho-h">
                <Avatar name={h.account.name} id={h.account.id} size={40} />
                <div className="min-w-0">
                  <div className="ho-h-t"><Link href={`/accounts/${h.accountId}`}>{h.account.name}</Link><StageBadge a={h.account} /><span className="ho-trig">{TRIGGER_LABEL[h.trigger] ?? humanize(h.trigger)}</span></div>
                  <small>To {h.owner?.name ?? "the unassigned queue"} · {ago(h.createdAt)}{h.escalatedAt ? " · escalated to a manager" : ""}</small>
                </div>
                {h.blocked && <Badge color="var(--danger)">Held: briefing failed a fact check</Badge>}
              </header>
              {!h.blocked && <TimerBar due={h.ackDueAt} now={now} />}

              <div className="ho-open">
                <span><Phone size={13} aria-hidden /> Open the call with</span>
                <p>{opener}</p>
              </div>

              <div className="ho-grid">
                <div>
                  <div className="micro mb-1">Why now</div>
                  <p className="text-sm" style={{ color: "var(--text-primary)" }}>{cleanWhy(b.whyNow, h.account.name)}</p>
                  {b.facts.length > 0 && <><div className="micro mb-1 mt-3">Facts (each from a source)</div><ul className="grid gap-1 text-sm secondary">{b.facts.slice(0, 4).map((f) => <li key={f.factId}>· {f.text}</li>)}</ul></>}
                  {b.unknowns.length > 0 && <p className="muted mt-2 text-xs">Still unknown: {b.unknowns.map((u) => label(h.account.sellerId, u)).join(", ")}</p>}
                </div>
                <div>
                  <div className="micro mb-1">Who engaged</div>
                  {b.engaged.length ? b.engaged.slice(0, 4).map((e) => <div key={e.name} className="text-sm secondary"><b style={{ color: "var(--text-primary)" }}>{e.name}</b>{e.title ? ` · ${e.title}` : ""} <span className="muted text-xs">({e.signals.map((s) => humanize(s)).join(", ")})</span></div>) : <span className="muted text-sm">No named person yet</span>}
                  {pk && pk.visits.total > 0 && (
                    <>
                      <div className="micro mb-1 mt-3 flex items-center gap-1"><Globe size={12} /> What they read (30 days)</div>
                      <div className="flex flex-wrap gap-1">{pk.visits.topics.slice(0, 5).map((tp) => <span key={tp.key} className="chip">{tp.label} ×{tp.count}</span>)}</div>
                    </>
                  )}
                </div>
                <div>
                  <div className="micro mb-1 flex items-center gap-1"><MessageSquareReply size={12} /> Last conversation</div>
                  {pk?.replies.length ? pk.replies.map((r) => <blockquote key={r.id} className="ho-quote">“{r.body.slice(0, 160)}{r.body.length > 160 ? "…" : ""}”<cite>{r.contact.fullName} · {ago(r.receivedAt)}</cite></blockquote>) : <span className="muted text-sm">No replies yet</span>}
                  {pk && <p className="muted mt-1 text-xs">{pk.sent} email{pk.sent === 1 ? "" : "s"} sent to this account{pk.apollo ? ` (${pk.apollo} through Apollo)` : ""}</p>}
                </div>
              </div>

              {h.status === "open" && !h.blocked && (
                <div className="ho-actions">
                  <ActionForm action={decideHandoffAction}>
                    <input type="hidden" name="handoffId" value={h.id} /><input type="hidden" name="decision" value="accepted" />
                    <SubmitButton className="btn btn-primary btn-sm"><Check size={14} /> Accept: I&apos;ll take it</SubmitButton>
                  </ActionForm>
                  <AddTaskButton target={{ accountId: h.accountId, label: h.account.name, title: `First call: ${b.engaged[0]?.name ?? h.account.name}`, origin: "handoff" }} />
                  <details className="ho-back">
                    <summary className="btn btn-secondary btn-sm"><Undo2 size={14} /> Send back to nurture</summary>
                    <ActionForm action={decideHandoffAction} className="ho-back-form">
                      <input type="hidden" name="handoffId" value={h.id} /><input type="hidden" name="decision" value="sent_back" />
                      <select name="reason" className="glass-input" defaultValue={SEND_BACK_REASONS[0]} aria-label="Reason">{SEND_BACK_REASONS.map((r) => <option key={r}>{r}</option>)}</select>
                      <select name="recheckDays" className="glass-input" defaultValue="30" aria-label="Re-check in">{[14, 30, 60, 90].map((d) => <option key={d} value={d}>Re-check in {d} days</option>)}</select>
                      <SubmitButton className="btn btn-primary btn-sm">Send back</SubmitButton>
                    </ActionForm>
                  </details>
                </div>
              )}
            </section>
          );
        })}
        </div>
      </div>

      {(show === "accepted" || show === "sent_back") && (decidedShown.length === 0 ? <p className="ho-none"><Check size={15} /> {show === "accepted" ? "None accepted yet." : "None sent back."}</p> : (
        <section className="ho-done" aria-label={show === "accepted" ? "Accepted" : "Sent back"}>
          <ul>
            {decidedShown.map((h) => (
              <li key={h.id}>
                <Avatar name={h.account.name} id={h.account.id} size={28} />
                <Link href={`/accounts/${h.accountId}`} className="ho-done-co">{h.account.name}</Link>
                <span className="ho-done-meta">{TRIGGER_LABEL[h.trigger] ?? humanize(h.trigger)} · to {h.owner?.name ?? "unassigned"}</span>
                {h.status === "accepted"
                  ? <span className="ho-state ok"><Check size={13} /> Accepted{h.decidedBy ? ` by ${h.decidedBy.split("@")[0]}` : ""} · {ago(h.decidedAt ?? h.createdAt)}</span>
                  : <span className="ho-state back"><Undo2 size={13} /> Sent back: {h.decisionReason ?? "no reason"} · {ago(h.decidedAt ?? h.createdAt)}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Page>
  );
}

function topReason(reasons: (string | null)[]) {
  const c = new Map<string, number>();
  for (const r of reasons) if (r) c.set(r, (c.get(r) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
}
