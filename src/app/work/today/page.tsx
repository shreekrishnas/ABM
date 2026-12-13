import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { ArrowRight, Check, Upload } from "lucide-react";
import { db } from "@/lib/db";
import { getMe } from "@/lib/me";
import { nextAction } from "@/lib/journey/engine";
import { STAGE_INFO } from "@/lib/journey/stages";
import { ActionButton } from "@/components/client";
import { Avatar } from "@/components/ui";
import { FamilyChip, type IntentLevel } from "@/components/v2";
import { Badge, EmptyState } from "@/components/kit";
import { Page, PageHead, Seg } from "@/components/layout/frame";
import { DECISION_FILTER_HELP, openDecisions, waitingNote } from "@/lib/decisions";
import { atLeast } from "@/lib/roles";
import { defaultMine, whoAmIHere } from "@/lib/my-role";
import { runAllAction, setTaskStatusAction } from "../../actions";
import { TopOpportunities } from "./top-opportunities";
import { whyNowReasons } from "@/lib/why-now";

export const metadata = { title: "Today" };

type Reading = { score: number; level: IntentLevel; whyNow: string | null; families: string[] };

const REPLY_STAGES = ["details_requested", "interested", "replied_neutral", "referred"] as const;
const REPLY_ACTION: Record<string, string> = { details_requested: "Send the details", interested: "Book the call", replied_neutral: "Reply with context", referred: "Reach the referral" };
const DAY = 86_400_000;
const PILES = ["replies", "approvals", "followups", "tasks", "decisions", "hot"] as const;
type Pile = (typeof PILES)[number];

/** One step of the "Do next" plan. */
type Step = { key: string; tone: "rose" | "jade" | "lilac" | "olive"; kind: string; title: string; sub?: string; href: string; act: string; inline?: React.ReactNode; at: number };

/**
 * Today: the seller's plan. "Do next" ranks the work from every pile (overdue first, then replies,
 * hand-offs, emails to approve, follow-ups, tasks, then the oldest decisions); the piles below are
 * the same work one kind at a time. Decisions are made in Approvals; Today links to each one.
 */
export default async function Today({ searchParams }: { searchParams: Promise<{ q?: string; who?: string; all?: string }> }) {
  const sp = await searchParams;
  const here = await whoAmIHere();
  const mine = sp.who === "mine" || (sp.who !== "all" && defaultMine(here));
  const meId = here.id;
  const owned = mine && meId ? { account: { ownerId: meId } } : {};
  const ownedContact = mine && meId ? { contact: { mergedIntoId: null, account: { ownerId: meId } } } : { contact: { mergedIntoId: null } };
  const now = new Date();
  const week = new Date(now.getTime() - 7 * DAY);
  const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59, 999);
  const me = await getMe();
  // Tasks: Mine = assigned to me or to nobody (as before); Everyone = every open task due by tonight.
  const taskWhere: Prisma.TaskWhereInput = { status: { in: ["todo", "in_progress"] }, dueAt: { lte: endOfDay }, ...(mine && me ? { OR: [{ assigneeId: me.id }, { assigneeId: null }] } : {}) };

  const [replies, repliesCount, approvalRefs, hotRaw, hotCount, followCandidates, tasks, tasksCount, handoffs, center, sentWeek, repliesWeek, liveConversations] = await Promise.all([
    db.journey.findMany({ where: { stage: { in: [...REPLY_STAGES] }, ...ownedContact }, orderBy: { lastEngagementAt: "desc" }, take: 8, include: { contact: { include: { account: { select: { name: true } } } }, sender: { select: { name: true } }, events: { where: { type: "reply" }, orderBy: { occurredAt: "desc" }, take: 1 } } }),
    db.journey.count({ where: { stage: { in: [...REPLY_STAGES] }, ...ownedContact } }),
    // The email drafts behind open draft-approval items: exactly what Approvals lists as "Emails to approve".
    db.reviewItem.findMany({ where: { status: "open", type: "draft_approval", draftId: { not: null }, ...owned }, orderBy: { createdAt: "asc" }, take: 8, select: { id: true, draftId: true, createdAt: true } }),
    db.account.findMany({ where: { mergedIntoId: null, stage: { notIn: ["CUSTOMER", "DISQUALIFIED"] }, intentReading: { path: ["level"], equals: "hot" }, ...(mine && meId ? { ownerId: meId } : {}) }, select: { id: true, name: true, tier: true, intentReading: true }, take: 30 }),
    db.account.count({ where: { mergedIntoId: null, stage: { notIn: ["CUSTOMER", "DISQUALIFIED"] }, intentReading: { path: ["level"], equals: "hot" }, ...(mine && meId ? { ownerId: meId } : {}) } }),
    db.journey.findMany({ where: { stage: { in: ["connection_accepted", "follow_up_sent", "details_shared", "connection_sent"] }, ...ownedContact }, orderBy: { lastEngagementAt: "asc" }, take: 60, include: { contact: { include: { account: { select: { name: true, stage: true, disqualifyReason: true } } } }, sender: { select: { name: true } } } }),
    db.task.findMany({ where: taskWhere, orderBy: { dueAt: "asc" }, take: 12, include: { account: { select: { id: true, name: true } }, contact: { select: { id: true, fullName: true } } } }),
    db.task.count({ where: taskWhere }),
    db.handoff.findMany({ where: { status: "open", blocked: false, acknowledgedAt: null, ...(mine && meId ? { ownerId: meId } : {}) }, orderBy: [{ ackDueAt: { sort: "asc", nulls: "last" } }], take: 5, include: { account: { select: { id: true, name: true } } } }),
    // Decisions are shared by the team: the same total as the menu badge, Home and Approvals.
    openDecisions("all", 3),
    db.message.count({ where: { sentAt: { gte: week } } }),
    db.journeyEvent.count({ where: { type: "reply", occurredAt: { gte: week } } }),
    db.journey.count({ where: { stage: { in: ["replied_neutral", "details_requested", "details_shared", "interested", "call_scheduled", "demo_scheduled"] } } }),
  ]);
  const approvalDrafts = await db.draft.findMany({ where: { id: { in: approvalRefs.map((r) => r.draftId!) } }, include: { contact: { include: { account: { select: { name: true, tier: true } } } } } });
  const approvals = approvalRefs.flatMap((r) => { const d = approvalDrafts.find((x) => x.id === r.draftId); return d ? [{ ...d, reviewId: r.id, waitingSince: r.createdAt }] : []; });
  const emailsCount = mine ? await db.reviewItem.count({ where: { status: "open", type: "draft_approval", ...owned } }) : center.waiting.emails;
  const hot = hotRaw.map((a) => ({ ...a, r: a.intentReading as unknown as Reading })).sort((x, y) => y.r.score - x.r.score).slice(0, 8);
  const dueFollowUps = followCandidates
    .map((j) => ({ j, n: nextAction({ stage: j.stage, followUpCount: j.followUpCount, replyCount: j.replyCount, lastEngagementAt: j.lastEngagementAt, lastEngagement: j.lastEngagement }, now, { disqualifyReason: j.contact.account.stage === "DISQUALIFIED" ? j.contact.account.disqualifyReason : null }) }))
    .filter((x) => x.n.dueAt && x.n.dueAt <= now && !x.n.text.startsWith("No outreach"));
  const w = center.waiting;

  // ── Do next: one ranked list across every pile ──
  const doneTask = (id: string) => <ActionButton action={setTaskStatusAction.bind(null, id, "done")} className="btn btn-secondary btn-sm" title="Mark this task done"><Check size={14} /> Done</ActionButton>;
  const steps: Step[] = [
    ...tasks.filter((t) => t.dueAt && t.dueAt < now).map((t): Step => ({ key: `t${t.id}`, tone: "rose", kind: "Task overdue", title: t.title, sub: [[t.contact?.fullName, t.account?.name].filter(Boolean).join(" · ") || "General", t.dueAt ? `due ${t.dueAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""].filter(Boolean).join(" · "), href: t.account ? `/accounts/${t.account.id}` : t.contact ? `/people/${t.contact.id}` : "/crm/tasks", act: "Open", inline: doneTask(t.id), at: 0 })),
    ...replies.map((j): Step => ({ key: `r${j.id}`, tone: "jade", kind: `Reply · ${STAGE_INFO[j.stage].label}`, title: `${j.contact.fullName} · ${j.contact.account.name}`, sub: j.events[0]?.detail ? `“${j.events[0].detail.split(" · ")[0].slice(0, 120)}”` : `${STAGE_INFO[j.stage].label} on LinkedIn`, href: `/people/${j.contactId}`, act: REPLY_ACTION[j.stage] ?? "Answer", at: 1 })),
    ...handoffs.map((h): Step => ({ key: `h${h.id}`, tone: h.ackDueAt && h.ackDueAt.getTime() - now.getTime() < 4 * 3_600_000 ? "rose" : "lilac", kind: "Hand-off to accept", title: h.account.name, sub: h.ackDueAt ? (h.ackDueAt < now ? "past its accept-by time" : `accept by ${h.ackDueAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`) : undefined, href: "/handoffs", act: "Open", at: 2 })),
    ...approvals.map((d): Step => ({ key: `a${d.id}`, tone: "jade", kind: "Email to approve", title: `${d.contact.fullName} · ${d.contact.account.name}`, sub: `“${d.subject}”`, href: `/review?type=draft_approval&pick=${d.reviewId}`, act: "Review", at: 3 })),
    ...dueFollowUps.slice(0, 8).map(({ j, n }): Step => ({ key: `f${j.id}`, tone: "lilac", kind: "Follow-up due", title: `${j.contact.fullName} · ${j.contact.account.name}`, sub: `${n.text} · ${j.sender.name}`, href: `/people/${j.contactId}`, act: "Do it", at: 4 })),
    ...tasks.filter((t) => !t.dueAt || t.dueAt >= now).map((t): Step => ({ key: `t${t.id}`, tone: "olive", kind: "Task due today", title: t.title, sub: [t.contact?.fullName, t.account?.name].filter(Boolean).join(" · ") || "General", href: t.account ? `/accounts/${t.account.id}` : t.contact ? `/people/${t.contact.id}` : "/crm/tasks", act: "Open", inline: doneTask(t.id), at: 5 })),
    ...center.items.map((d): Step => ({ key: `d${d.id}`, tone: d.kind === "exception" ? "rose" : "lilac", kind: d.label, title: d.title, sub: d.description ?? undefined, href: d.href, act: "Decide", at: 6 })),
  ];
  // Up to three of each kind first, in priority order, so one big pile can't hide the rest; then everything else in order.
  const ranked = [...steps.filter((s, i) => steps.slice(0, i).filter((x) => x.at === s.at).length < 3), ...steps.filter((s, i) => steps.slice(0, i).filter((x) => x.at === s.at).length >= 3)];
  const showAll = sp.all === "1";
  const plan = showAll ? ranked : ranked.slice(0, 10);
  const overdue = tasks.filter((t) => t.dueAt && t.dueAt < now).length;
  const myCount = repliesCount + emailsCount + dueFollowUps.length + tasksCount + handoffs.length;

  const piles: { key: Pile; label: string; n: number; title?: string }[] = [
    { key: "replies", label: "Replies", n: repliesCount },
    { key: "approvals", label: "Emails to approve", n: emailsCount },
    { key: "followups", label: "Follow-ups", n: dueFollowUps.length },
    { key: "tasks", label: "Tasks", n: tasksCount },
    { key: "decisions", label: "Decisions", n: center.counts.all, title: "Shared by the team; decided in Approvals" },
    { key: "hot", label: "Hot", n: hotCount },
  ];
  const pile: Pile | null = (PILES as readonly string[]).includes(sp.q ?? "") ? (sp.q as Pile) : null;
  const q = (patch: Record<string, string | undefined>) => {
    const base: Record<string, string | undefined> = { who: sp.who, q: pile ?? undefined, ...patch };
    const s = new URLSearchParams(Object.entries(base).filter(([, v]) => v) as [string, string][]).toString();
    return `/work/today${s ? `?${s}` : ""}`;
  };
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata" }).format(now));
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = me?.name.split(/\s+/)[0];
  const day = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const manager = atLeast(here.role, "manager");

  return (
    <Page className="td4">
      <PageHead eyebrow="Engage" title={<>Today <span className="td3-date">· {day}</span></>}
        sub={<>{greet}{firstName ? `, ${firstName}` : ""}. {steps.length ? <><b className="tnum">{myCount}</b> thing{myCount === 1 ? "" : "s"} for {mine ? "you" : "the team"}{overdue ? <>, <b className="tnum">{overdue}</b> overdue</> : ""}{w.total ? <> · <span className="tnum">{w.total}</span> decision{w.total === 1 ? "" : "s"} waiting in Approvals</> : ""}.</> : "Nothing needs you right now."}</>}
        actions={<Seg label="Whose work" items={[{ key: "mine", label: "Mine", href: q({ who: "mine" }), on: mine }, { key: "all", label: "Everyone", href: q({ who: "all" }), on: !mine }]} />}
        more={manager ? (
          <>
            <ActionButton action={runAllAction} className="btn">Process new companies</ActionButton>
            <Link href="/import"><Upload size={14} /> Import companies</Link>
          </>
        ) : undefined} />

      <div className="td4-split">
        <div className="td4-main">
          <section className="td4-plan" aria-labelledby="td4-plan-h">
            <header>
              <h2 id="td4-plan-h">Do next</h2>
              <span className="muted">Overdue tasks, replies, hand-offs, emails, follow-ups, tasks, decisions: up to three of each first.</span>
            </header>
            {plan.length === 0 ? <EmptyState title={mine ? "Nothing for you right now" : "Nothing waiting"} text={mine ? "Switch to Everyone to see the team's work." : "New replies, follow-ups and decisions appear here."} /> : (
              <ol>
                {plan.map((s) => (
                  <li key={s.key} className={`td4-step ${s.tone}`}>
                    <Link href={s.href} className="td4-step-main">
                      <span className="td4-k">{s.kind}</span>
                      <span className="td4-t">{s.title}</span>
                      {s.sub && <span className="td4-s">{s.sub}</span>}
                    </Link>
                    <span className="td4-act">
                      {s.inline}
                      <Link href={s.href} className="btn btn-ghost btn-sm">{s.act} <ArrowRight size={13} /></Link>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {steps.length > 10 && <Link href={q({ all: showAll ? undefined : "1" })} scroll={false} className="td3-more">{showAll ? "Show the top 10" : `Show all ${steps.length}`} <ArrowRight size={14} /></Link>}
          </section>

          <section className="td3-queue td4-piles" aria-label="Piles">
            <nav className="tabs td3-tabs" aria-label="Piles">
              {piles.map((t) => (
                <Link key={t.key} href={q({ q: t.key, all: undefined })} scroll={false} className={`tab${pile === t.key ? " active" : ""}`} aria-current={pile === t.key ? "page" : undefined} title={t.title}>
                  {t.label}<span className={`td3-n tnum${t.n ? " on" : ""}`}>{t.n}</span>
                </Link>
              ))}
            </nav>
            {!pile ? <p className="td4-pick">Pick a pile to work through one kind at a time.</p> : (
              <div className="td3-panel">
                {pile === "decisions" && (<>
                  <p className="td4-note">{waitingNote(w) ? `${waitingNote(w)[0].toUpperCase()}${waitingNote(w).slice(1)}.` : ""} {DECISION_FILTER_HELP.all} The three oldest are below; decide them in Approvals.</p>
                  {center.items.length === 0 ? <EmptyState title="Nothing waiting for a decision" /> : center.items.map((d) => (
                    <Row key={d.id} href={d.href} title={d.title} sub={d.description ?? undefined} tags={<Badge tone={d.kind === "exception" ? "danger" : "accent"}>{d.label}</Badge>} action="Decide" />
                  ))}
                  {center.counts.all > center.items.length && <Link href="/review" className="td3-more">All {center.counts.all} in Approvals <ArrowRight size={14} /></Link>}
                </>)}
                {pile === "replies" && (replies.length === 0 ? <EmptyState title="No open replies" /> : replies.map((j) => (
                  <Row key={j.id} href={`/people/${j.contactId}`} lead={<Avatar name={j.contact.fullName} id={j.contactId} size={32} round />}
                    title={`${j.contact.fullName} · ${j.contact.account.name}`}
                    sub={j.events[0]?.detail ? `“${j.events[0].detail.split(" · ")[0].slice(0, 140)}”` : `${STAGE_INFO[j.stage].label} on LinkedIn`}
                    tags={<><Badge tone="success">{STAGE_INFO[j.stage].label}</Badge><Badge>{j.sender.name}</Badge></>}
                    action={REPLY_ACTION[j.stage] ?? "Open"} />
                )))}
                {pile === "approvals" && (approvals.length === 0 ? <EmptyState title="Nothing to approve" /> : <>
                  {approvals.map((d) => (
                    <Row key={d.id} href={`/review?type=draft_approval&pick=${d.reviewId}`} title={`${d.contact.fullName} · ${d.contact.account.name}`} sub={`“${d.subject}”${d.painPoint ? ` — ${d.painPoint}` : ""}`}
                      tags={d.rewrites ? <Badge tone="accent">Rewritten {d.rewrites}× by the brain</Badge> : undefined} action="Review" />
                  ))}
                  {emailsCount > approvals.length && <Link href="/review?type=draft_approval" className="td3-more">All {emailsCount} emails to approve <ArrowRight size={14} /></Link>}
                </>)}
                {pile === "followups" && (dueFollowUps.length === 0 ? <EmptyState title="No follow-ups due" /> : dueFollowUps.slice(0, 20).map(({ j, n }) => (
                  <Row key={j.id} href={`/people/${j.contactId}`} title={`${j.contact.fullName} · ${j.contact.account.name}`} sub={`${n.text} · ${j.sender.name}`} action="Do it" />
                )))}
                {pile === "tasks" && (tasks.length === 0 ? <EmptyState title="No tasks due" text="Add one from any company, person or signal." /> : (
                  <ul className="td2-tasks">
                    {tasks.map((t) => (
                      <li key={t.id}>
                        <ActionButton action={setTaskStatusAction.bind(null, t.id, "done")} className="btn btn-ghost btn-icon btn-sm" title="Mark done"><Check size={16} /></ActionButton>
                        <div className="min-w-0 flex-1">
                          <div className="td2-t">{t.title}</div>
                          <div className="td2-s">{[t.contact?.fullName, t.account?.name].filter(Boolean).join(" · ") || "General"}{t.dueAt && t.dueAt < now ? " · overdue" : ""}</div>
                        </div>
                        {t.account && <Link href={`/accounts/${t.account.id}`} className="td2-link">Open</Link>}
                      </li>
                    ))}
                  </ul>
                ))}
                {pile === "hot" && (hot.length === 0 ? <EmptyState title="No company is hot yet" text="Hot needs at least two independent signals agreeing." /> : hot.map((a) => (
                  <Row key={a.id} href={`/accounts/${a.id}`} lead={<Avatar name={a.name} id={a.id} size={32} />}
                    title={<span className="inline-flex items-center gap-2">{a.name} <Badge tone="danger">Hot · {Math.round(a.r.score)}</Badge></span>}
                    sub={whyNowReasons(a.r.whyNow).join(" · ") || undefined} tags={a.r.families.slice(0, 4).map((f) => <FamilyChip key={f} family={f} />)} action="Open" />
                )))}
              </div>
            )}
          </section>
        </div>

        <aside className="td4-rail" aria-label="Context">
          <TopOpportunities now={now} compact />
          <section className="pf-rail">
            <header><h2>This week</h2></header>
            <div className="pf-rr"><span>Emails sent</span><span><Link href="/outreach">{sentWeek}</Link></span></div>
            <div className="pf-rr"><span>Replies back</span><span>{repliesWeek}</span></div>
            <div className="pf-rr"><span>Conversations under way</span><span><Link href="/people">{liveConversations}</Link></span></div>
            <div className="pf-rr"><span>Hand-offs to accept</span><span><Link href="/handoffs">{handoffs.length}</Link></span></div>
            <div className="pf-rr"><span>Hot companies</span><span><Link href={q({ q: "hot" })}>{hotCount}</Link></span></div>
          </section>
        </aside>
      </div>
    </Page>
  );
}

/** One item in a pile, with the one action to take. */
function Row({ href, lead, title, sub, tags, action }: { href: string; lead?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; tags?: React.ReactNode; action: string }) {
  return (
    <Link href={href} className="td2-row">
      {lead}
      <span className="min-w-0 flex-1">
        <span className="td2-t">{title}</span>
        {sub && <span className="td2-s">{sub}</span>}
        {tags && <span className="td2-tags">{tags}</span>}
      </span>
      <span className="td2-act">{action}<ArrowRight size={14} /></span>
    </Link>
  );
}

