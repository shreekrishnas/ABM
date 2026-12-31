import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ArrowRight, Mail, MessageSquareText } from "lucide-react";
import { db } from "@/lib/db";
import { humanize } from "@/lib/labels";
import { Avatar, ago, date } from "@/components/ui";
import { EmptyNote } from "@/components/layout/frame";

const DRAFT_STATE: Record<string, { label: string; tone: string }> = {
  pending_review: { label: "Waiting for approval", tone: "lilac" },
  approved: { label: "Approved, waiting to send", tone: "lilac" },
  sent: { label: "Sent", tone: "jade" },
  blocked: { label: "Held by checks", tone: "rose" },
  rejected: { label: "Rejected", tone: "muted" },
};

type Bubble = { at: Date; dir: "out" | "in"; channel: "email" | "linkedin"; title?: string; body: string; state?: { label: string; tone: string } };

/** Thread filters at the top of the list. */
export const THREAD_FILTERS = [
  { key: "all", label: "All", title: "Everyone the brain has written to" },
  { key: "replied", label: "Replied", title: "They wrote back" },
  { key: "waiting", label: "Waiting", title: "Sent, no reply yet: waiting on them" },
  { key: "bounced", label: "Bounced", title: "An email to them bounced" },
] as const;
export type ThreadFilter = (typeof THREAD_FILTERS)[number]["key"];

/** Who is in the conversation list: everyone the brain has drafted for, narrowed by filter and owner. */
export function threadWhere(f: ThreadFilter, owner?: string, q?: string): Prisma.ContactWhereInput {
  const and: Prisma.ContactWhereInput[] = [{ mergedIntoId: null, drafts: { some: {} } }];
  if (f === "replied") and.push({ replies: { some: {} } });
  if (f === "waiting") and.push({ messages: { some: { sentAt: { not: null } } }, replies: { none: {} } });
  if (f === "bounced") and.push({ messages: { some: { status: "bounced" } } });
  if (owner === "none") and.push({ account: { ownerId: null } });
  else if (owner) and.push({ account: { ownerId: owner } });
  if (q) and.push({ OR: [{ fullName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { account: { name: { contains: q, mode: "insensitive" } } }] });
  return { AND: and };
}

/** Emails as conversations: everyone we are writing to on the left, the whole thread on the right. */
export async function EmailThreads({ selected, filter, owner, q, href }: { selected?: string; filter: ThreadFilter; owner?: string; q?: string; href: (patch: Record<string, string | undefined>) => string }) {
  const [people, counts] = await Promise.all([
    db.contact.findMany({
      where: threadWhere(filter, owner, q),
      include: { account: { select: { name: true } }, drafts: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, status: true, subject: true } }, _count: { select: { replies: true } } },
      orderBy: { updatedAt: "desc" },
      take: 80,
    }),
    Promise.all(THREAD_FILTERS.map((t) => db.contact.count({ where: threadWhere(t.key, owner, q) }))),
  ]);

  const filters = (
    <nav className="em-filters" aria-label="Show conversations">
      {THREAD_FILTERS.map((t, i) => (
        <Link key={t.key} href={href({ f: t.key === "all" ? undefined : t.key, c: undefined })} scroll={false} title={t.title} className={filter === t.key ? "on" : undefined} aria-current={filter === t.key ? "true" : undefined}>
          {t.label} <span className="tnum">{counts[i]}</span>
        </Link>
      ))}
    </nav>
  );

  if (people.length === 0) {
    if (filter !== "all" || owner || q) {
      return (
        <div className="em-grid">
          <nav className="em-list" aria-label="Conversations">{filters}</nav>
          <section className="em-thread"><EmptyNote title="No conversations here" text="Try another filter above, or show everyone's." action={<Link href={href({ f: undefined, owner: "any", c: undefined })} className="btn btn-secondary btn-sm">Show all conversations</Link>} /></section>
        </div>
      );
    }
    // Say what is holding drafts back, so the empty page points to the next step.
    const [decisions, held, notReady] = await Promise.all([
      db.reviewItem.count({ where: { status: "open", type: { notIn: ["draft_approval"] } } }),
      db.draft.count({ where: { status: "blocked" } }),
      db.contact.count({ where: { mergedIntoId: null, readiness: { in: ["human_review", "targeted_re_research", "watch"] } } }),
    ]);
    const why = [decisions && `${decisions} decision${decisions === 1 ? "" : "s"} waiting for a person`, held && `${held} draft${held === 1 ? "" : "s"} held by the checks`, notReady && `${notReady} ${notReady === 1 ? "person" : "people"} not yet ready to contact`].filter(Boolean).join(" · ");
    return (
      <div className="pf-table">
        <EmptyNote title="No conversations yet" text={why ? `Drafts held: ${why}.` : undefined} action={decisions > 0 ? <Link href="/review" className="btn btn-secondary btn-sm">Open decisions</Link> : undefined} />
      </div>
    );
  }

  const current = people.find((p) => p.id === selected) ?? people[0];
  const c = await db.contact.findUniqueOrThrow({
    where: { id: current.id },
    include: { account: { select: { id: true, name: true } }, drafts: { orderBy: { createdAt: "asc" }, include: { message: true } }, replies: { orderBy: { receivedAt: "asc" } }, journeys: { include: { sender: { select: { name: true } }, events: { where: { type: { in: ["reply", "follow_up_sent", "connection_accepted"] } }, orderBy: { occurredAt: "asc" } } } } },
  });
  const bubbles: Bubble[] = [
    ...c.drafts.map((d) => ({ at: d.message?.sentAt ?? d.createdAt, dir: "out" as const, channel: "email" as const, title: d.subject, body: d.body.split("\n\n").slice(0, 6).join("\n\n"), state: DRAFT_STATE[d.status] })),
    ...c.replies.map((r) => ({ at: r.receivedAt, dir: "in" as const, channel: "email" as const, body: r.body })),
    ...c.journeys.flatMap((j) => j.events.map((e) => ({ at: e.occurredAt, dir: e.type === "reply" ? ("in" as const) : ("out" as const), channel: "linkedin" as const, body: e.type === "reply" ? (e.detail?.split(" · ")[0] ?? "Replied") : e.type === "connection_accepted" ? `Accepted the connection (${j.sender.name})` : `Follow-up sent by ${j.sender.name}` }))),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  // What happens next: the latest reply's classification and the route it took; otherwise the latest draft's state.
  const lastReply = c.replies.at(-1);
  const lastDraft = c.drafts.at(-1);
  const bounced = c.drafts.some((d) => d.message?.status === "bounced");
  const next = lastReply
    ? { tone: lastReply.class === "positive" ? "jade" : lastReply.class === "unsubscribe" ? "rose" : lastReply.class === "needs_human" ? "lilac" : "olive", label: humanize(lastReply.class), text: lastReply.route }
    : bounced ? { tone: "rose", label: "Bounced", text: "The address bounced. Check the email before anything else is sent." }
    : lastDraft?.status === "pending_review" ? { tone: "lilac", label: "Waiting for approval", text: "Sends after a person approves it in Approvals." }
    : lastDraft?.status === "approved" ? { tone: "lilac", label: "Approved", text: "Sends on the next sending run." }
    : lastDraft?.status === "blocked" ? { tone: "rose", label: "Held by checks", text: "A check held this draft; it isn't sent until that is resolved." }
    : lastDraft?.status === "sent" ? { tone: "jade", label: "Waiting on them", text: "No reply yet. The sequence continues on schedule." }
    : null;

  return (
    <div className="em-grid">
      <nav className="em-list" aria-label="Conversations">
        {filters}
        <ul>
          {people.map((p) => {
            const on = p.id === current.id;
            const st = p.drafts[0] ? DRAFT_STATE[p.drafts[0].status] : null;
            return (
              <li key={p.id}>
                <Link href={href({ c: p.id })} scroll={false} aria-current={on ? "true" : undefined} className={`em-item${on ? " on" : ""}`}>
                  <Avatar name={p.fullName} id={p.id} size={30} round />
                  <span className="min-w-0">
                    <span className="em-top"><b>{p.fullName}</b><small>{ago(p.drafts[0]?.createdAt)}</small></span>
                    <small className="em-co">{p.account.name}</small>
                    {st && <span className={`em-st ${st.tone}`}><i />{st.label}{p._count.replies ? ` · ${p._count.replies} repl${p._count.replies > 1 ? "ies" : "y"}` : ""}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <section className="em-thread" aria-label={`Conversation with ${c.fullName}`}>
        <header className="em-th">
          <Avatar name={c.fullName} id={c.id} size={36} round />
          <div className="min-w-0">
            <Link href={`/people/${c.id}`} className="em-name">{c.fullName}</Link>
            <small>{[c.titleNormalized ?? c.title, c.account.name].filter(Boolean).join(" · ")} · {c.email ?? "no email"}</small>
          </div>
          <span className="em-th-a">
            <Link href={`/people/${c.id}`} className="btn btn-secondary btn-sm">Full journey</Link>
            <Link href={`/accounts/${c.account.id}`} className="btn btn-secondary btn-sm">Open company</Link>
          </span>
        </header>
        {next && (
          <div className={`em-next ${next.tone}`} role="status">
            <ArrowRight size={14} aria-hidden />
            <span><b>What happens next</b> · {next.label}: {next.text}</span>
          </div>
        )}
        <ol className="em-msgs">
          {bubbles.map((b, i) => (
            <li key={i} className={b.dir}>
              <div className="em-meta">
                {b.channel === "linkedin" ? <MessageSquareText size={11} /> : <Mail size={11} />}{b.channel === "linkedin" ? "LinkedIn" : "Email"} · {date(b.at)}
                {b.state && <span className={`em-st ${b.state.tone}`}>· {b.state.label}</span>}
              </div>
              <div className={`em-bub ${b.dir} ${b.channel}`}>
                {b.title && <b>{b.title}</b>}
                <span>{b.body}</span>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
