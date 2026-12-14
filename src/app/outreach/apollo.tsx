import Link from "next/link";
import { RefreshCw } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ActionButton } from "@/components/client";
import { Avatar, Badge, ago } from "@/components/ui";
import { EmptyNote, Seg, Tile, Tiles, Toolbar, ViewTabs } from "@/components/layout/frame";
import { Card, HelpTip } from "@/components/ui";
import { EVENT_LABEL, REPLY_CLASS_LABEL, STATUS_LABEL, lastSync, syncRunning, type EmailStatus, type EventType } from "@/lib/email/apollo-emails";
import { syncApolloEmailsAction } from "./actions";

type SP = { view?: string; s?: string; st?: string; seq?: string; e?: string; pg?: string };
const PER = 50;

const FILTERS = [
  { key: "all", label: "All" },
  { key: "scheduled", label: "Scheduled" },
  { key: "delivered", label: "Delivered" },
  { key: "opened", label: "Opened" },
  { key: "replied", label: "Replied" },
  { key: "bounced", label: "Bounced" },
  { key: "failed", label: "Not sent" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

function filterWhere(f: Filter): Prisma.ApolloEmailWhereInput {
  switch (f) {
    case "scheduled": return { status: "scheduled" };
    case "delivered": return { status: "delivered" };
    case "opened": return { openedAt: { not: null } };
    case "replied": return { repliedAt: { not: null } };
    case "bounced": return { status: "bounced" };
    case "failed": return { status: "failed" };
    default: return {};
  }
}

const TONE: Record<EmailStatus, string> = {
  delivered: "var(--jade-2)", scheduled: "var(--olive-ink)", sending: "var(--olive-ink)", bounced: "var(--rose-ink)", failed: "var(--rose-ink)", paused: "var(--muted)", draft: "var(--muted)", other: "var(--muted)",
};

/** What a row shows as its latest state: the furthest thing that happened. */
function latest(e: { status: string; repliedAt: Date | null; clickedAt: Date | null; openedAt: Date | null; unsubscribedAt: Date | null; replyClass: string | null }) {
  if (e.unsubscribedAt) return { label: "Unsubscribed", tone: "var(--rose-ink)" };
  if (e.repliedAt) return { label: e.replyClass ? `Replied · ${REPLY_CLASS_LABEL[e.replyClass] ?? e.replyClass}` : "Replied", tone: "var(--jade-3)" };
  if (e.clickedAt) return { label: "Clicked", tone: "var(--jade-2)" };
  if (e.openedAt && e.status === "delivered") return { label: "Opened", tone: "var(--jade-2)" };
  const s = (e.status in STATUS_LABEL ? e.status : "other") as EmailStatus;
  return { label: STATUS_LABEL[s], tone: TONE[s] };
}

const fmt = (d: Date | null | undefined) => (d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export async function ApolloEmails({ sp, sellerId }: { sp: SP; sellerId: string | null }) {
  const href = (patch: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, view: "apollo", ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/outreach?${p}`;
  };
  const sub = sp.s === "sequences" ? "sequences" : "emails";
  const filter = (FILTERS.some((f) => f.key === sp.st) ? sp.st : "all") as Filter;
  const seqWhere: Prisma.ApolloEmailWhereInput = sp.seq ? { sequenceId: sp.seq } : {};

  const [total, delivered, opened, replied, bounced, scheduled, failed, sequences, sync] = await Promise.all([
    db.apolloEmail.count({ where: seqWhere }),
    db.apolloEmail.count({ where: { ...seqWhere, status: { in: ["delivered", "bounced"] } } }),
    db.apolloEmail.count({ where: { ...seqWhere, openedAt: { not: null } } }),
    db.apolloEmail.count({ where: { ...seqWhere, repliedAt: { not: null } } }),
    db.apolloEmail.count({ where: { ...seqWhere, status: "bounced" } }),
    db.apolloEmail.count({ where: { ...seqWhere, status: "scheduled" } }),
    db.apolloEmail.count({ where: { ...seqWhere, status: "failed" } }),
    db.apolloSequence.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    sellerId ? lastSync(sellerId) : null,
  ]);
  const running = await syncRunning(sellerId);
  const counts: Record<Filter, number> = { all: total, scheduled, delivered: delivered - bounced, opened, replied, bounced, failed };

  const syncLine = (
    <span className="ap-sync">
      {running ? <b className="ap-run">Syncing now</b> : sync ? <>{sync.outcome === "error" ? <b className="ap-bad">Last sync failed</b> : "Synced"} {ago(sync.createdAt)}{sync.outcome === "error" && sync.reason ? <HelpTip text={sync.reason} /> : null}</> : "Not synced yet"}
      <ActionButton action={syncApolloEmailsAction} className="btn btn-secondary btn-sm" disabled={running}><RefreshCw size={13} /> Sync now</ActionButton>
    </span>
  );

  const head = (
    <Tiles label="Apollo emails">
      <Tile label="Sent" value={delivered.toLocaleString()} note={scheduled ? `${scheduled} scheduled` : undefined} href={href({ st: "delivered", e: undefined, pg: undefined })} on={filter === "delivered"} tone="jade" />
      <Tile label="Opened" value={pct(opened, delivered)} note={`${opened} email${opened === 1 ? "" : "s"}`} href={href({ st: "opened", e: undefined, pg: undefined })} on={filter === "opened"} tone="jade" />
      <Tile label="Replied" value={pct(replied, delivered)} note={`${replied} email${replied === 1 ? "" : "s"}`} href={href({ st: "replied", e: undefined, pg: undefined })} on={filter === "replied"} tone="olive" />
      <Tile label="Bounced" value={pct(bounced, delivered)} note={`${bounced} email${bounced === 1 ? "" : "s"}`} href={href({ st: "bounced", e: undefined, pg: undefined })} on={filter === "bounced"} tone="rose" />
    </Tiles>
  );

  const subTabs = (
    <Seg label="Apollo view" items={[
      { key: "emails", label: "Emails", href: href({ s: undefined, e: undefined }), on: sub === "emails" },
      { key: "sequences", label: `Sequences · ${sequences.length}`, href: href({ s: "sequences", e: undefined, st: undefined, pg: undefined }), on: sub === "sequences" },
    ]} />
  );

  if (sub === "sequences") {
    return (
      <>
        {head}
        <Toolbar sticky={false} views={subTabs}>{syncLine}</Toolbar>
        <div className="pf-table">
          {sequences.length === 0 ? <EmptyNote title="No sequences yet" /> : (
            <div className="table-scroll">
              <table className="dir-table">
                <thead><tr><th>Sequence</th><th>Status</th><th className="num">Steps</th><th className="num">Delivered</th><th className="num">Opened</th><th className="num">Replied</th><th className="num">Bounced</th><th className="num">Scheduled</th></tr></thead>
                <tbody>
                  {sequences.map((q) => {
                    const st = (q.stats ?? {}) as Record<string, number>;
                    return (
                      <tr key={q.id}>
                        <td><Link href={href({ s: undefined, seq: q.apolloId, st: undefined, e: undefined, pg: undefined })} scroll={false}><b>{q.name}</b></Link></td>
                        <td><Badge color={q.archived ? "var(--muted)" : q.active ? "var(--jade-2)" : "var(--olive-ink)"}>{q.archived ? "Archived" : q.active ? "Active" : "Paused"}</Badge></td>
                        <td className="num tnum">{q.steps ?? "—"}</td>
                        <td className="num tnum">{st.delivered ?? "—"}</td>
                        <td className="num tnum">{st.opened ?? "—"}</td>
                        <td className="num tnum">{st.replied ?? "—"}</td>
                        <td className="num tnum">{st.bounced ?? "—"}</td>
                        <td className="num tnum">{st.scheduled ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>
    );
  }

  const page = Math.max(1, Number(sp.pg) || 1);
  const where: Prisma.ApolloEmailWhereInput = { ...seqWhere, ...filterWhere(filter) };
  const [rows, shown] = await Promise.all([
    db.apolloEmail.findMany({
      where, orderBy: [{ lastEventAt: { sort: "desc", nulls: "last" } }, { firstSeenAt: "desc" }], skip: (page - 1) * PER, take: PER,
      select: { id: true, toEmail: true, toName: true, contactId: true, accountId: true, sequenceName: true, stepNumber: true, subject: true, status: true, openedAt: true, clickedAt: true, repliedAt: true, unsubscribedAt: true, replyClass: true, lastEventAt: true, sentAt: true, dueAt: true, contact: { select: { fullName: true, account: { select: { name: true } } } } },
    }),
    db.apolloEmail.count({ where }),
  ]);
  const sel = sp.e
    ? await db.apolloEmail.findFirst({ where: { id: sp.e }, include: { events: { orderBy: { at: "asc" } }, contact: { select: { fullName: true, title: true, account: { select: { id: true, name: true } } } } } })
    : null;
  const seqName = sp.seq ? sequences.find((q) => q.apolloId === sp.seq)?.name ?? "Sequence" : null;

  const statusTabs = (
    <ViewTabs label="Email status" items={FILTERS.map((f) => ({ key: f.key, label: f.label, n: counts[f.key], href: href({ st: f.key === "all" ? undefined : f.key, e: undefined, pg: undefined }), on: filter === f.key }))} />
  );

  return (
    <>
      {head}
      <Toolbar sticky={false} views={subTabs}>{syncLine}</Toolbar>
      {seqName && <p className="ap-scope">Sequence <b>{seqName}</b> <Link href={href({ seq: undefined, e: undefined, pg: undefined })} scroll={false}>Show all sequences</Link></p>}
      {statusTabs}
      <div className={`ap-split${sel ? " has-sel" : ""}`}>
        <div className="pf-table">
          {rows.length === 0 ? (
            <EmptyNote title={total ? "No emails match" : "No Apollo emails yet"} text={total ? undefined : "Emails your Apollo sequences send appear here after a sync."} />
          ) : (
            <div className="table-scroll">
              <table className="dir-table ap-table">
                <thead><tr><th>Recipient</th><th>Sequence</th><th>Subject</th><th>Status</th><th>Last activity</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const l = latest(r);
                    const name = r.contact?.fullName ?? r.toName ?? r.toEmail;
                    return (
                      <tr key={r.id} className={sel?.id === r.id ? "on" : undefined}>
                        <td>
                          <Link href={href({ e: r.id })} scroll={false} className="dir-co">
                            <Avatar name={name} id={r.contactId ?? r.toEmail} size={28} round />
                            <span className="min-w-0"><b>{name}</b><small>{r.contact?.account.name ?? r.toEmail}</small></span>
                          </Link>
                        </td>
                        <td className="ap-seq">{r.sequenceName ?? "—"}{r.stepNumber ? <small>Step {r.stepNumber}</small> : null}</td>
                        <td className="em-subj">{r.subject ?? "—"}</td>
                        <td><Badge color={l.tone}>{l.label}</Badge></td>
                        <td className="muted nowrap">{r.status === "scheduled" && r.dueAt ? `Due ${fmt(r.dueAt)}` : ago(r.lastEventAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {shown > PER && (
            <div className="ap-pager tnum">
              {(page - 1) * PER + 1}–{Math.min(page * PER, shown)} of {shown}
              {page > 1 && <Link href={href({ pg: String(page - 1), e: undefined })} scroll={false}>Previous</Link>}
              {page * PER < shown && <Link href={href({ pg: String(page + 1), e: undefined })} scroll={false}>Next</Link>}
            </div>
          )}
        </div>

        {sel && (
          <aside className="ap-detail" aria-label="Email detail">
            <div className="ap-d-head">
              <div className="min-w-0">
                <b>{sel.contact?.fullName ?? sel.toName ?? sel.toEmail}</b>
                <small>{[sel.contact?.title, sel.contact?.account.name].filter(Boolean).join(" · ") || sel.toEmail}</small>
              </div>
              <Link href={href({ e: undefined })} scroll={false} className="ap-close" aria-label="Close">×</Link>
            </div>
            <div className="ap-d-badges">
              <Badge color={latest(sel).tone}>{latest(sel).label}</Badge>
              {sel.contactId ? <Link href={`/people/${sel.contactId}`}>Open person</Link> : <span className="muted">Not in this app yet</span>}
            </div>
            <dl className="ap-kv">
              <dt>To</dt><dd>{sel.toEmail}</dd>
              <dt>From</dt><dd>{[sel.fromName, sel.fromEmail].filter(Boolean).join(" · ") || "—"}</dd>
              <dt>Sequence</dt><dd>{sel.sequenceName ?? "—"}{sel.stepNumber ? ` · step ${sel.stepNumber}` : ""}</dd>
              <dt>Apollo status</dt><dd>{sel.apolloStatus ?? "—"}</dd>
              {sel.notSentReason && <><dt>Not sent</dt><dd className="ap-bad">{sel.notSentReason}</dd></>}
              {(sel.opens > 0 || sel.clicks > 0) && <><dt>Opens · clicks</dt><dd className="tnum">{sel.opens} · {sel.clicks}</dd></>}
            </dl>
            <h3 className="ap-h">Timeline</h3>
            <ol className="ap-tl">
              {sel.events.length === 0 && <li className="muted">Nothing recorded yet</li>}
              {sel.events.map((ev) => (
                <li key={ev.id} className={`t-${ev.type}`}>
                  <i aria-hidden />
                  <span><b>{EVENT_LABEL[ev.type as EventType] ?? ev.type}</b>{ev.type === "replied" && ev.detail ? ` · ${REPLY_CLASS_LABEL[ev.detail] ?? ev.detail}` : ev.type === "failed" && ev.detail ? ` · ${ev.detail}` : ""}</span>
                  <small>{fmt(ev.at)}</small>
                </li>
              ))}
            </ol>
            <h3 className="ap-h">{sel.subject ?? "No subject"}</h3>
            {sel.bodyText ? <p className="ap-body">{sel.bodyText}</p> : <p className="muted">Apollo didn&apos;t send the email text.</p>}
          </aside>
        )}
      </div>
    </>
  );
}

/** A person's Apollo emails, newest first: for the person record. */
export async function PersonApolloEmails({ contactId }: { contactId: string }) {
  const rows = await db.apolloEmail.findMany({ where: { contactId }, orderBy: [{ lastEventAt: { sort: "desc", nulls: "last" } }], take: 20, select: { id: true, subject: true, sequenceName: true, stepNumber: true, status: true, openedAt: true, clickedAt: true, repliedAt: true, unsubscribedAt: true, replyClass: true, lastEventAt: true, dueAt: true } });
  if (!rows.length) return null;
  return (
    <Card title="Apollo emails" action={<Link href="/outreach?view=apollo" className="text-sm">All</Link>}>
    <ul className="ap-person">
      {rows.map((r) => {
        const l = latest(r);
        return (
          <li key={r.id}>
            <Link href={`/outreach?view=apollo&e=${r.id}`} className="min-w-0"><b>{r.subject ?? "No subject"}</b><small>{r.sequenceName ?? "Apollo"}{r.stepNumber ? ` · step ${r.stepNumber}` : ""}</small></Link>
            <Badge color={l.tone}>{l.label}</Badge>
            <small className="muted nowrap">{r.status === "scheduled" && r.dueAt ? `Due ${fmt(r.dueAt)}` : ago(r.lastEventAt)}</small>
          </li>
        );
      })}
    </ul>
    </Card>
  );
}
