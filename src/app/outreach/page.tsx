import { humanize } from "@/lib/labels";
import Link from "next/link";
import { PeekPanel, closeHref, peekHref } from "@/components/peek/panel";
import { Mail, MessageSquareReply, Phone, Send, ShieldAlert, ShieldCheck, Timer, UserPlus as Linkedin } from "lucide-react";
import { EmailThreads, THREAD_FILTERS, threadWhere, type ThreadFilter } from "./threads";
import { db } from "@/lib/db";
import { CONFIG } from "@/lib/config";
import { breakerState } from "@/lib/pipeline/stages/engagement";
import { ActionButton, ActionForm, Modal, SubmitButton } from "@/components/client";
import { Avatar, Badge, Meter, TierBadge, ago } from "@/components/ui";
import { GroupedBars, daily } from "@/components/viz/cards";
import { SearchField } from "@/components/layout/client";
import { EmptyNote, Page, PageHead, Tile, Tiles, Toolbar, ViewTabs } from "@/components/layout/frame";
import { QuickSelect } from "@/components/layout/client";
import { peopleInView } from "@/lib/people";
import { defaultMine, whoAmIHere } from "@/lib/my-role";
import { recordReplyAction, sendApprovedAction, tickAction } from "../actions";
import { ApolloEmails } from "./apollo";
import { activeSellerId } from "@/lib/scope";

export const metadata = { title: "Emails" };

const CH = { email: Mail, linkedin: Linkedin, call: Phone, task: Timer };

type SP = { tab?: string; view?: string; c?: string; peek?: string; f?: string; owner?: string; s?: string; st?: string; seq?: string; e?: string; pg?: string; q?: string };

/** Emails (docs/design/redesign/01-engage.md §3): conversations for sellers, sending health for managers. */
export default async function OutreachPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const health = sp.view === "overview";
  const apollo = sp.view === "apollo";
  const keep = { view: sp.view, tab: sp.tab };
  const href = (patch: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, peek: undefined, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/outreach${p.size ? `?${p}` : ""}`;
  };

  // ── The header line (was four tiles and a chart) ──
  const now = new Date();
  const since = new Date(now.getTime() - 14 * 86_400_000), wk = new Date(now.getTime() - 7 * 86_400_000);
  const [sent14, replies14, bounced14, threads, breaker] = await Promise.all([
    db.message.findMany({ where: { sentAt: { gte: since } }, select: { sentAt: true } }),
    db.reply.findMany({ where: { receivedAt: { gte: since } }, select: { receivedAt: true, class: true } }),
    db.message.count({ where: { status: "bounced", sentAt: { gte: since } } }),
    db.contact.count({ where: threadWhere("all") }),
    breakerState(),
  ]);
  const apolloCount = await db.apolloEmail.count();
  // Apollo emails stay current on their own: opening Emails starts a background sync when the last is over 30 minutes old.
  await (await import("@/lib/email/apollo-emails")).autoSyncIfStale(await activeSellerId().catch(() => null)).catch(() => false);
  const sentWk = sent14.filter((m) => m.sentAt! >= wk).length;
  const repWk = replies14.filter((r) => r.receivedAt >= wk).length;
  const rate = sent14.length ? Math.round((replies14.filter((r) => r.class !== "out_of_office").length / sent14.length) * 100) : 0;
  const line = (
    <span className="pp-line tnum">
      This week <b>{sentWk}</b> sent · <b>{repWk}</b> {repWk === 1 ? "reply" : "replies"} · 14 days <b>{rate}%</b> reply rate · <b>{bounced14}</b> bounced
    </span>
  );

  const tabs = (
    <ViewTabs label="Emails" items={[
      { key: "threads", label: "Conversations", n: threads, href: href({ view: undefined, tab: undefined }), on: !health && !apollo },
      { key: "apollo", label: "Sent via Apollo", n: apolloCount, href: "/outreach?view=apollo", on: apollo },
      { key: "health", label: <><i className={`em-dot ${breaker.pass ? "ok" : "bad"}`} aria-hidden />Sending health</>, href: href({ view: "overview", c: undefined, f: undefined, owner: undefined }), on: health, title: breaker.pass ? "Bounce breaker OK" : "Bounce breaker tripped: sending is stopped" },
    ]} />
  );

  if (apollo) {
    return (
      <Page className="em-page">
        <PageHead eyebrow="Engage" title="Emails" />
        <Toolbar sticky={false} views={tabs} />
        <ApolloEmails sp={sp} sellerId={await activeSellerId().catch(() => null)} />
      </Page>
    );
  }

  if (!health) {
    const here = await whoAmIHere();
    const ownerEff = sp.owner === "any" ? undefined : sp.owner ?? (defaultMine(here) ? here.id ?? undefined : undefined);
    const owners = await peopleInView();
    const meId = here.id;
    const filter = (THREAD_FILTERS.some((t) => t.key === sp.f) ? sp.f : "all") as ThreadFilter;
    return (
      <Page className="em-page">
        <PeekPanel peek={sp.peek} close={closeHref("/outreach", keep)} />
        <PageHead eyebrow="Engage" title="Emails" sub={line} />
        <Toolbar sticky={false} views={tabs}>
          <QuickSelect f={{ key: "owner", label: "Owner", any: "Anyone", options: [...(meId ? [{ value: meId, label: "Mine" }] : []), { value: "none", label: "No owner" }, ...owners.filter((u) => u.id !== meId).map((u) => ({ value: u.id, label: u.name }))] }} value={sp.owner ?? ownerEff ?? ""} anyValue={defaultMine(here) ? "any" : ""} />
        </Toolbar>
        <div className="pf-bar2 em7-bar">
          <SearchField placeholder="Search conversations" />
          {sp.q && <span className="pf-bar2-r"><Link href={href({ q: undefined, c: undefined })} className="co7-reset">Reset</Link></span>}
        </div>
        <EmailThreads selected={sp.c} filter={filter} owner={ownerEff} q={sp.q?.trim() || undefined} href={(patch) => href(patch)} />
      </Page>
    );
  }

  // ── Sending health ──
  const tab = sp.tab ?? "sends";
  const today = new Date(new Date().toISOString().slice(0, 10));
  const [sequences, mailboxes, sentToday, draftCounts, messages, replies, contactsInSeq, enrollStats] = await Promise.all([
    db.sequence.findMany({ include: { steps: { orderBy: { order: "asc" } }, _count: { select: { enrollments: true } } }, orderBy: { name: "asc" } }),
    db.mailbox.findMany({ orderBy: { address: "asc" } }),
    db.message.groupBy({ by: ["mailbox"], where: { sentAt: { gte: today } }, _count: true }),
    db.draft.groupBy({ by: ["status"], _count: true }),
    db.message.findMany({ orderBy: { sentAt: "desc" }, take: 40, include: { contact: { include: { account: true } }, draft: true } }),
    db.reply.findMany({ orderBy: { receivedAt: "desc" }, take: 40, include: { contact: { include: { account: true } } } }),
    db.contact.findMany({ where: { messages: { some: { status: "delivered" } } }, select: { id: true, fullName: true, account: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
    db.enrollment.groupBy({ by: ["status"], _count: true }),
  ]);
  const D = (s: string) => draftCounts.find((d) => d.status === s)?._count ?? 0;
  const E = (s: string) => enrollStats.find((e) => e.status === s)?._count ?? 0;

  return (
    <Page className="em-page">
      <PageHead
        eyebrow="Engage"
        title="Emails"
        sub={line}
        more={<ActionButton action={tickAction} className="btn"><Timer size={14} /> Advance sequences now</ActionButton>}
      />
      <Toolbar sticky={false} views={tabs} />

      {/* The one number that can stop all sending: quiet when OK, loud when tripped. */}
      <div className={`em-breaker ${breaker.pass ? "ok" : "bad"}`} role={breaker.pass ? "status" : "alert"}>
        {breaker.pass ? <ShieldCheck size={16} aria-hidden /> : <ShieldAlert size={16} aria-hidden />}
        <span><b>Bounce breaker: {breaker.pass ? "OK" : "tripped, sending is stopped"}</b> · {breaker.hard} hard bounce{breaker.hard === 1 ? "" : "s"} in {breaker.sent} sends (7 days) · trips above {CONFIG.sending.bounceBreakerPct}%</span>
      </div>

      <Tiles label="Sending">
        <Tile tone="lilac" label="Approved, unsent" value={D("approved")} note={<span className="em-tile-a">Sends on the next run · <ActionButton action={sendApprovedAction} className="em-link"><Send size={12} /> Send now</ActionButton></span>} />
        <Tile tone="lilac" label="Pending approval" value={D("pending_review")} note="Open in Approvals" href="/review?type=draft_approval" />
        <Tile tone="jade" label="Sent" value={D("sent")} note={`${D("rejected")} rejected · ${D("blocked")} blocked`} />
        <Tile tone="olive" label="Active enrollments" value={E("active")} note={`${E("paused")} paused · ${E("completed")} completed`} />
      </Tiles>

      <div className="em-two">
        <section className="pf-rail em-card">
          <header><h2>Sent and replies</h2><small>Last 14 days</small></header>
          <GroupedBars categories={Array.from({ length: 14 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13 + i).toLocaleDateString("en-GB", { day: "numeric", month: "short" }))} series={[{ name: "Emails sent", values: daily(sent14.map((m) => m.sentAt!), 14, now) }, { name: "Replies", values: daily(replies14.map((r) => r.receivedAt), 14, now) }]} height={180} empty="No emails sent in the last 14 days." />
        </section>
        <section className="pf-rail em-card">
          <header><h2>Mailboxes</h2><small>Per-mailbox cap · global {CONFIG.sending.globalDailyCap}/day</small></header>
          <ul className="em-mbx">
            {mailboxes.map((m) => {
              const n = sentToday.find((s) => s.mailbox === m.address)?._count ?? 0;
              return (
                <li key={m.id}>
                  <div><span className="mono">{m.address}</span><b className="tnum">{n}/{m.dailyCap}</b></div>
                  <Meter value={n} max={m.dailyCap} color={n / m.dailyCap > 0.85 ? "var(--olive)" : undefined} />
                  <small>{m.warmedUp ? "Warmed up" : "Warming up"} · {m.active ? "active" : "paused"}</small>
                </li>
              );
            })}
            {mailboxes.length === 0 && <li><small>No mailboxes connected.</small></li>}
          </ul>
        </section>
      </div>

      <section className="pf-rail em-card">
        <header><h2>Sequences</h2><small>Tier picks the sequence</small></header>
        <div className="em-seqs">
          {sequences.map((s) => (
            <div key={s.id} className="em-seq">
              <div className="em-seq-h"><b>{s.name}</b><TierBadge tier={s.tier} /></div>
              <small>{s._count.enrollments} enrolled</small>
              <ol>
                {s.steps.map((st) => {
                  const Icon = CH[st.channel];
                  return <li key={st.id}><span className="em-ch"><Icon size={13} /></span><span><b>Day {st.dayOffset}</b> · {st.instruction}</span></li>;
                })}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <Toolbar sticky={false} views={
        <ViewTabs label="Sending log" items={[
          { key: "sends", label: "Sends", n: messages.length, href: href({ tab: undefined }), on: tab === "sends" },
          { key: "replies", label: "Replies", n: replies.length, href: href({ tab: "replies" }), on: tab === "replies" },
        ]} />
      }>
        {tab === "replies" && (
          <Modal trigger={<><MessageSquareReply size={14} /> Log a reply manually</>} title="Log a reply" eyebrow="Until the inbox integration is connected" triggerClass="btn btn-secondary btn-sm">
            <p className="muted mb-3 text-sm">Classified and routed like a reply from the inbox.</p>
            <ActionForm action={recordReplyAction} className="grid gap-3">
              <div><label className="field-label" htmlFor="rc">Contact</label>
                <select id="rc" name="contactId" className="glass-select" required defaultValue=""><option value="" disabled>Choose a contacted person</option>{contactsInSeq.map((c) => <option key={c.id} value={c.id}>{c.fullName} · {c.account.name}</option>)}</select>
              </div>
              <div><label className="field-label" htmlFor="rb">Reply text</label><textarea id="rb" name="body" className="glass-textarea" required placeholder="Thanks — can we talk next week?" /></div>
              <div className="flex justify-end"><SubmitButton>Classify &amp; route</SubmitButton></div>
            </ActionForm>
          </Modal>
        )}
      </Toolbar>

      {tab === "sends" && (
        <div className="pf-table">
          {messages.length === 0 ? <EmptyNote title="Nothing sent yet" text="Approve drafts in Approvals, then send." /> : (
            <div className="table-scroll">
              <table className="dir-table">
                <thead><tr><th>Recipient</th><th>Subject</th><th>Step</th><th>Mailbox</th><th>Status</th><th>Sent</th></tr></thead>
                <tbody>
                  {messages.map((m) => (
                    <tr key={m.id}>
                      <td><span className="dir-co"><Avatar name={m.contact.fullName} id={m.contactId} size={28} round /><span className="min-w-0"><Link href={peekHref("/outreach", keep, "p", m.contactId)} scroll={false}><b>{m.contact.fullName}</b></Link><small><Link href={peekHref("/outreach", keep, "a", m.contact.accountId)} scroll={false}>{m.contact.account.name}</Link></small></span></span></td>
                      <td className="em-subj">{m.draft.subject}</td>
                      <td className="tnum">{m.draft.stepOrder}</td>
                      <td className="mono">{m.mailbox}</td>
                      <td><Badge color={m.status === "delivered" ? "var(--jade-2)" : m.status === "bounced" ? "var(--rose-ink)" : "var(--muted)"}>{m.status}{m.bounceType ? ` (${m.bounceType})` : ""}</Badge></td>
                      <td className="muted nowrap">{ago(m.sentAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {tab === "replies" && (
        <div className="pf-table">
          {replies.length === 0 ? <EmptyNote title="No replies yet" /> : (
            <div className="table-scroll">
              <table className="dir-table">
                <thead><tr><th>From</th><th>Reply</th><th>Class</th><th>What happened next</th><th>When</th></tr></thead>
                <tbody>
                  {replies.map((r) => (
                    <tr key={r.id}>
                      <td className="nowrap"><span className="dir-co"><span className="min-w-0"><Link href={peekHref("/outreach", keep, "p", r.contactId)} scroll={false}><b>{r.contact.fullName}</b></Link><small>{r.contact.account.name}</small></span></span></td>
                      <td className="em-body"><span>{r.body}</span></td>
                      <td><Badge color={r.class === "positive" ? "var(--jade-2)" : r.class === "unsubscribe" ? "var(--rose-ink)" : r.class === "needs_human" ? "var(--lilac-ink)" : "var(--olive-ink)"}>{humanize(r.class)}</Badge></td>
                      <td className="em-route">{r.route}</td>
                      <td className="muted nowrap">{ago(r.receivedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Page>
  );
}
