import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { db } from "@/lib/db";
import { activeSellerId } from "@/lib/scope";
import { weeklyReport, type WeeklyReport } from "@/lib/reports/weekly";
import type { GlanceTone } from "@/lib/accounts/glance";
import { tierLabel } from "@/lib/tier-label";
import { Card, Empty } from "@/components/ui";
import { Page, PageHead } from "@/components/layout/frame";
import { PrintButton } from "./print-button";

export const metadata = { title: "Weekly report" };

const TONE: Record<GlanceTone, string> = { good: "jade", maybe: "olive", weak: "grey", stop: "rose", none: "grey" };
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const FACTS_SHOWN = 3;

type N = WeeklyReport["numbers"];
const STATS: { key: keyof N; label: string; upIsGood: boolean }[] = [
  { key: "added", label: "Companies added", upIsGood: true },
  { key: "researched", label: "Companies researched", upIsGood: true },
  { key: "visitors", label: "On the website", upIsGood: true },
  { key: "emailsSent", label: "Emails sent", upIsGood: true },
  { key: "replies", label: "Replies", upIsGood: true },
  { key: "draftsWaiting", label: "Drafts waiting", upIsGood: false },
];

/** "+12 vs last week" (or "same as last week"), from two counts. */
function Delta({ now, before, upIsGood }: { now: number; before: number; upIsGood: boolean }) {
  const d = now - before;
  if (d === 0) return <span className="wr2-d flat">same as last week</span>;
  const good = d > 0 === upIsGood;
  return <span className={`wr2-d ${good ? "up" : "dn"}`}>{d > 0 ? "+" : "−"}{Math.abs(d)} vs last week</span>;
}

/** The same counts for the week before (drafts waiting is a "now" number: it has no history). */
type Prev = { [K in keyof N]: number | null };
async function lastWeek(now: Date): Promise<Prev> {
  const to = new Date(now.getTime() - 7 * 86_400_000), from = new Date(now.getTime() - 14 * 86_400_000);
  const inWeek = { gte: from, lt: to };
  const [added, researched, visitors, emailsSent, replies] = await Promise.all([
    db.account.count({ where: { mergedIntoId: null, createdAt: inWeek } }),
    db.twinVersion.findMany({ where: { createdAt: inWeek, account: { mergedIntoId: null } }, select: { accountId: true }, distinct: ["accountId"] }).then((r) => r.length),
    db.webVisit.groupBy({ by: ["companyName", "companyDomain"], where: { occurredAt: inWeek, OR: [{ companyName: { not: null } }, { companyDomain: { not: null } }] } }).then((r) => r.length),
    db.message.count({ where: { sentAt: inWeek, status: { in: ["delivered", "bounced"] } } }),
    db.reply.count({ where: { receivedAt: inWeek, class: { not: "out_of_office" } } }),
  ]);
  return { added, researched, visitors, emailsSent, replies, draftsWaiting: null };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/**
 * The summary sentence: built from this week's counts and the top account, with no AI.
 * Every clause is a number on this page.
 */
function summary(r: WeeklyReport, prev: Prev): string {
  const n = r.numbers;
  const parts = [
    `${plural(n.added, "company", "companies")} added and ${plural(n.researched, "company", "companies")} researched`,
    `${plural(n.emailsSent, "email")} sent and ${plural(n.replies, "reply", "replies")} received${prev.replies != null && n.replies > prev.replies ? `, up from ${prev.replies}` : ""}`,
  ];
  const first = r.top[0];
  const lead = first ? ` ${first.name} is the top account this week. Next step: ${first.glance.next.replace(/\.$/, "")}.` : "";
  const waiting = n.draftsWaiting ? ` ${plural(n.draftsWaiting, "draft is", "drafts are")} waiting for a decision.` : "";
  return `${parts.join("; ")}.${lead}${waiting}`;
}

/** This week on one page, to read, print or send on: summary, top accounts, research, visitors, drafts. */
export default async function WeeklyReportPage() {
  const now = new Date();
  const [report, last, client] = await Promise.all([
    weeklyReport(now),
    lastWeek(now),
    activeSellerId().then((id) => db.client.findUnique({ where: { id }, select: { name: true } }).catch(() => null)),
  ]);
  const n = report.numbers;
  const period = `${day(report.from)} – ${day(report.to)} ${report.to.getFullYear()}`;

  return (
    <Page label="Weekly report" className="weekly-report">
      <PageHead
        eyebrow={client?.name ? `Weekly report · ${client.name}` : "Weekly report"}
        title={`This week: ${period}`}
        sub="The best accounts and why, what research found, who visited the website, and the drafts waiting for a decision."
        actions={<PrintButton />}
      />

      <section className="wr2-sum" aria-label="Summary">
        <p className="wr2-line">{summary(report, last)}</p>
        <dl className="wr2-stats">
          {STATS.map((s) => (
            <div key={s.key}>
              <dt>{s.label}</dt>
              <dd><b className="tnum">{n[s.key].toLocaleString()}</b>{last[s.key] != null ? <Delta now={n[s.key]} before={last[s.key]!} upIsGood={s.upIsGood} /> : <span className="wr2-d flat">now</span>}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Card title="Top accounts to work on" sub="Highest priority first: fit, buying signals, company value and timing together. Open a row for the detail." pad={false} className="wr2-sec">
        {report.top.length === 0 ? <Empty title="No scored companies yet" sub="Companies appear here once research has scored them." /> : (
          <div className="wr2-top" role="table" aria-label="Top accounts">
            <div className="wr2-th" role="row"><span role="columnheader">#</span><span role="columnheader">Company</span><span role="columnheader">Why now</span><span role="columnheader">Who to contact</span><span role="columnheader">Next step</span></div>
            {report.top.map((a, i) => (
              <details key={a.id} className="wr2-row" role="row">
                <summary>
                  <span className="wr2-rank tnum" role="cell">{i + 1}</span>
                  <span className="wr2-co" role="cell">
                    <Link href={`/accounts/${a.id}`}>{a.name}</Link>
                    <span className="wr2-meta"><i className={`wr2-dot ${TONE[a.glance.verdict.tone]}`} aria-hidden />{a.glance.verdict.label}{a.tier ? ` · ${tierLabel(a.tier)}` : ""}{a.priority != null ? ` · ${a.priority}` : ""}</span>
                  </span>
                  <span className="wr2-cell" role="cell">{a.glance.whyNow ?? <span className="wr2-none">No buying signal found yet</span>}</span>
                  <span className="wr2-cell" role="cell">{a.glance.contact ? a.glance.contact.name : <span className="wr2-none">Not found yet</span>}</span>
                  <span className="wr2-cell" role="cell">{a.glance.next}</span>
                </summary>
                <dl className="wr2-full">
                  <div><dt>Why now</dt><dd>{a.glance.whyNow ?? <span className="wr2-none">No buying signal found yet</span>}</dd></div>
                  <div><dt>Who to contact</dt><dd>{a.glance.contact ? <>{a.glance.contact.name}{a.glance.contact.title && <span className="wr2-none"> · {a.glance.contact.title}</span>}</> : <span className="wr2-none">Not found yet</span>}</dd></div>
                  <div><dt>Next step</dt><dd>{a.glance.next}</dd></div>
                </dl>
              </details>
            ))}
          </div>
        )}
      </Card>

      <Card title="Research highlights" sub={report.changes.length ? `New facts at ${plural(report.changes.length, "company", "companies")}, up to ${FACTS_SHOWN} each` : undefined} className="wr2-sec">
        {report.changes.length === 0 ? <Empty title="Nothing new this week" sub="New facts and negative news found by research show here." /> : (
          <ul className="wr2-res">
            {report.changes.map((c) => (
              <li key={c.id}>
                <Link href={`/accounts/${c.id}?tab=research`} className="wr2-rn">{c.name}</Link>
                <div>
                  {c.negatives.map((x, k) => <p key={`n${k}`} className="wr2-neg"><AlertTriangle size={13} aria-hidden /><span>{x}</span></p>)}
                  <ul className="wr2-facts">{c.items.slice(0, FACTS_SHOWN).map((x, k) => <li key={k}>{x}</li>)}</ul>
                  {c.items.length > FACTS_SHOWN && (
                    <details className="wr2-more">
                      <summary>+{c.items.length - FACTS_SHOWN} more</summary>
                      <ul className="wr2-facts">{c.items.slice(FACTS_SHOWN).map((x, k) => <li key={k}>{x}</li>)}</ul>
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="ov-two wr2-sec">
        <Card title="Companies on the website" sub={n.visitors ? `${n.visitors} this week, most visits first` : undefined} action={<Link href="/import/apollo" className="td2-link no-print">All visitors <ArrowRight size={13} aria-hidden /></Link>}>
          {report.visitors.length === 0 ? <Empty title="No identified visitors this week" /> : (
            <ul className="wr2-list">
              {report.visitors.map((v) => (
                <li key={`${v.name}|${v.domain}`}>
                  <span className="wr2-ln">
                    {v.accountId ? <Link href={`/accounts/${v.accountId}`}>{v.name}</Link> : <b>{v.name}</b>}
                    {v.domain && <small> · {v.domain}</small>}
                  </span>
                  <span className={`wr2-tag${v.accountId ? " in" : ""}`}>{v.accountId ? "In pipeline" : "Not added"}</span>
                  <span className="wr2-n tnum">{plural(v.visits, "visit")}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Drafts waiting for a decision" sub={n.draftsWaiting ? `${n.draftsWaiting} in Approvals, oldest first` : undefined} action={<Link href="/review" className="td2-link no-print">Approvals <ArrowRight size={13} aria-hidden /></Link>}>
          {report.drafts.length === 0 ? <Empty title="No drafts waiting" /> : (
            <ul className="wr2-list">
              {report.drafts.map((d) => (
                <li key={d.id} className="wr2-dr">
                  <Link href={`/accounts/${d.accountId}?tab=outreach`} className="wr2-ln">{d.subject}</Link>
                  <small>{d.person}{d.title ? `, ${d.title}` : ""} · {d.company} · since {day(d.createdAt)}</small>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <p className="wr2-foot">Made from the data in ABM on {day(report.to)} {report.to.getFullYear()}. Nothing is sent to anyone from this page.</p>
    </Page>
  );
}
