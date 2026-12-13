import { humanize } from "@/lib/labels";
import { tierLabel } from "@/lib/tier-label";
import { SPEND_KINDS, metric } from "@/lib/metrics";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { db } from "@/lib/db";
import { CONFIG } from "@/lib/config";
import { ensureSellerPacks } from "@/lib/seller";
import { activeSeller } from "@/lib/scope";
import { classifyTrigger } from "@/lib/seller/fit";
import { Donut, GroupedBars, change, dayLabels, daily } from "@/components/viz/cards";
import { STAGE_SHORT } from "@/lib/stage-docs";
import { Card, money } from "@/components/ui";
import { Page, PageHead, Seg, Tile, Tiles, Toolbar, ViewTabs } from "@/components/layout/frame";
import { BarList } from "@/components/layout/bars";
import { PERIODS, inPeriod, parsePeriod } from "@/lib/period";
import { LinkedInPerformance } from "./linkedin-card";
import { DraftingTab, pct, usd } from "./working";
import { working } from "@/lib/insights/working";

export const metadata = { title: "What's working" };

const TABS = [
  { key: "drafting", label: "Drafting quality", title: "Is the writer producing emails the team approves?" },
  { key: "outreach", label: "Outreach results", title: "Is outreach getting replies?" },
  { key: "cost", label: "Cost", title: "What does it cost?" },
] as const;
type Tab = (typeof TABS)[number]["key"];
const DAY = 86_400_000;
const KIND_WORD: Record<string, string> = { llm: "AI (research and writing)", search: "Web search", lookup: "Paid lookups", verification: "Email verification" };

/**
 * The learning loop, as three questions on three tabs: is the drafting good, is outreach working,
 * what does it cost. One period for all of them, shared with Program overview.
 */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ tab?: string; period?: string }> }) {
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "drafting";
  const period = parsePeriod(sp.period);
  const when = inPeriod(period);
  const now = new Date();
  const days = period.days ?? 3650;
  await ensureSellerPacks();

  const href = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ tab: sp.tab, period: sp.period, ...p }).filter(([, v]) => v) as [string, string][]);
    return `/analytics${q.size ? `?${q}` : ""}`;
  };
  const [w, closed] = await Promise.all([working(now, days), db.opportunity.count({ where: { stage: { in: ["won", "lost"] } } })]);

  return (
    <Page label="What's working">
      <PageHead
        eyebrow="Insights"
        title="What's working"
        sub={<>What the team approves, what gets replies and what it costs, for {period.words}. Scoring weights retune only after {CONFIG.handoff.retuneMinClosedDeals} closed deals ({closed} so far).</>}
        actions={<Seg label="Period" items={PERIODS.map((p) => ({ key: p.key, label: p.label, href: href({ period: p.key }), on: period.key === p.key }))} />}
      />
      <Toolbar sticky={false} views={<ViewTabs label="Sections" items={TABS.map((t) => ({ key: t.key, label: t.label, title: t.title, href: href({ tab: t.key === "drafting" ? undefined : t.key }), on: tab === t.key }))} />} />

      {tab === "drafting" && <DraftingTab w={w} words={period.words} />}
      {tab === "outreach" && <OutreachTab when={when} days={period.days} words={period.words} now={now} />}
      {tab === "cost" && <CostTab when={when} words={period.words} perApproved={w.cost.perApproved} perResearched={w.cost.perResearched} />}
    </Page>
  );
}

/** Emails and replies, reply types, reply rate by angle (→ Brain triggers), LinkedIn, results by tier. */
async function OutreachTab({ when, days, words, now }: { when: { gte: Date } | undefined; days: number | null; words: string; now: Date }) {
  const [messages, replies, evidence, oppsByTier, accountsByTier] = await Promise.all([
    db.message.findMany({ where: { status: { in: ["delivered", "bounced"] }, ...(when ? { sentAt: when } : {}) }, select: { sentAt: true, status: true, draft: { select: { angle: true, leadEvidenceId: true } }, contact: { select: { account: { select: { tier: true } } } } } }),
    db.reply.findMany({ where: when ? { receivedAt: when } : {}, select: { class: true, receivedAt: true, message: { select: { draft: { select: { angle: true, leadEvidenceId: true } } } }, contact: { select: { account: { select: { tier: true } } } } } }),
    db.evidence.findMany({ where: { key: "trigger" }, select: { id: true, claim: true } }),
    db.opportunity.findMany({ select: { stage: true, amountUsd: true, account: { select: { tier: true } } } }),
    db.account.groupBy({ by: ["tier"], where: { mergedIntoId: null, tier: { not: null } }, _count: true }),
  ]);

  // Leading indicator: reply rate by the angle (the seller's trigger type) the draft led with.
  const seller = await activeSeller();
  const leadClaim = new Map(evidence.map((e) => [e.id, e.claim]));
  const angle = (d: { angle: string | null; leadEvidenceId: string | null }) => {
    const byKey = d.angle ? seller.triggers.find((t) => t.key === d.angle) : undefined;
    if (byKey) return byKey.label;
    const c = d.leadEvidenceId ? leadClaim.get(d.leadEvidenceId) : null;
    return (c && classifyTrigger(c, seller)?.label) || "Other";
  };
  const angleStats = new Map<string, { sent: number; replied: number; positive: number }>();
  const bump = (k: string) => angleStats.get(k) ?? { sent: 0, replied: 0, positive: 0 };
  for (const m of messages) { const s = bump(angle(m.draft)); s.sent++; angleStats.set(angle(m.draft), s); }
  for (const r of replies) {
    if (!r.message || r.class === "out_of_office") continue;
    const k = angle(r.message.draft); const s = bump(k);
    s.replied++; if (r.class === "positive") s.positive++;
    angleStats.set(k, s);
  }
  const real = replies.filter((r) => r.class !== "out_of_office");
  const positive = replies.filter((r) => r.class === "positive").length;
  const replyClasses = Object.entries(replies.reduce<Record<string, number>>((a, r) => ({ ...a, [r.class]: (a[r.class] ?? 0) + 1 }), {})).map(([label, value]) => ({ label: humanize(label), value }));
  const tierRows = (["T1", "T2", "T3"] as const).map((t) => {
    const sent = messages.filter((m) => m.contact.account.tier === t).length;
    const rep = real.filter((r) => r.contact.account.tier === t).length;
    const opps = oppsByTier.filter((o) => o.account.tier === t);
    return { tier: t, accounts: accountsByTier.find((a) => a.tier === t)?._count ?? 0, sent, rate: sent ? Math.round((rep / sent) * 100) : 0, pipeline: opps.filter((o) => !["won", "lost"].includes(o.stage)).reduce((a, o) => a + o.amountUsd, 0), won: opps.filter((o) => o.stage === "won").reduce((a, o) => a + o.amountUsd, 0) };
  });
  // The daily chart shows up to 14 days, so the bars and dates stay readable.
  const chartDays = Math.min(14, days ?? 14);
  const sentDates = messages.map((m) => m.sentAt).filter((d): d is Date => Boolean(d));
  const since7 = new Date(now.getTime() - 7 * DAY), since14 = new Date(now.getTime() - 14 * DAY);
  const sentWeek = sentDates.filter((d) => d >= since7).length, sentPrev = sentDates.filter((d) => d >= since14 && d < since7).length;

  return (
    <>
      <Tiles label="Outreach results">
        <Tile label="Emails sent" value={messages.length} note={`in ${words}`} change={{ pct: change(sentWeek, sentPrev) }} href="/outreach?view=overview" />
        <Tile label="Reply rate" value={pct(real.length, messages.length)} note={`${real.length} replies, out-of-office left out`} href="/outreach?f=replied" />
        <Tile label="Positive replies" value={positive} tone={positive ? "jade" : undefined} note={`of ${real.length} replies`} />
        <Tile label="Bounced" value={messages.filter((m) => m.status === "bounced").length} note="Not delivered" href="/outreach?f=bounced" />
      </Tiles>
      <div className="ov-two wide">
        <Card title={`Emails and replies, last ${chartDays} days`} sub="Per day">
          <GroupedBars categories={dayLabels(chartDays, now)} series={[{ name: "Emails sent", values: daily(sentDates, chartDays, now) }, { name: "Replies", values: daily(replies.map((r) => r.receivedAt), chartDays, now) }]} empty="No emails sent in this period." />
        </Card>
        <Card title="Reply types" sub="How replies were routed">
          <Donut data={replyClasses} center="of replies" empty="No replies yet. This fills once emails are sent." />
        </Card>
      </div>
      <Card title="Reply rate by angle" sub="Which buying trigger, used as the lead, gets answers" pad={false} action={<Link href="/brain?s=triggers" className="td2-link">Buying triggers in the Brain <ArrowRight size={13} /></Link>}>
        <div className="table-scroll">
          <table className="dir-table wk-table">
            <thead><tr><th>Angle</th><th className="r">Sent</th><th className="r">Replied</th><th className="r">Positive</th><th className="r">Reply rate</th><th aria-label="Adjust" /></tr></thead>
            <tbody>
              {[...angleStats.entries()].sort((a, b) => b[1].sent - a[1].sent).map(([k, s]) => (
                <tr key={k}>
                  <td className="wk-name">{k}</td><td className="r tnum">{s.sent}</td><td className="r tnum">{s.replied}</td><td className="r tnum">{s.positive}</td>
                  <td className="r tnum wk-rate">{pct(s.replied, s.sent)}</td>
                  <td className="r">{k !== "Other" && <Link href="/brain?s=triggers" className="wk-adj" title={`Adjust “${k}” in the Account Brain`}>Adjust ▸</Link>}</td>
                </tr>
              ))}
              {angleStats.size === 0 && <tr><td colSpan={6} className="wk-none">No sends in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      <LinkedInPerformance days={days ?? 3650} words={words} />
      <div>
        <Card title="Results by priority" sub="Is one-to-one effort paying off against one-to-many? Pipeline and won are now." pad={false}>
          <div className="table-scroll">
            <table className="dir-table wk-table">
              <thead><tr><th>Priority</th><th className="r">Companies</th><th className="r">Sends</th><th className="r">Reply rate</th><th className="r">Open pipeline</th><th className="r">Won</th><th className="r" title="Research budget per company">Budget</th></tr></thead>
              <tbody>
                {tierRows.map((r) => (
                  <tr key={r.tier}>
                    <td className="wk-name"><Link href={`/accounts?owner=any&tier=${r.tier}`}>{tierLabel(r.tier)}</Link></td>
                    <td className="r tnum">{r.accounts}</td><td className="r tnum">{r.sent}</td><td className="r tnum">{r.rate}%</td>
                    <td className="r tnum">{money(r.pipeline)}</td><td className="r tnum">{money(r.won)}</td><td className="r tnum">${CONFIG.budgetsUsd[r.tier].toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}

/** Spend: total and by kind (with the week-on-week change), per approved email and company, and by stage. */
async function CostTab({ when, words, perApproved, perResearched }: { when: { gte: Date } | undefined; words: string; perApproved: number | null; perResearched: number | null }) {
  const now = Date.now();
  const wk = new Date(now - 7 * DAY), wk2 = new Date(now - 14 * DAY);
  const [byKind, byStage, thisWeek, lastWeek] = await Promise.all([
    db.ledgerEntry.groupBy({ by: ["kind"], where: when ? { createdAt: when } : {}, _sum: { amountMicros: true }, _count: true }),
    db.ledgerEntry.groupBy({ by: ["stage"], where: { kind: { in: [...SPEND_KINDS] }, ...(when ? { createdAt: when } : {}) }, _sum: { amountMicros: true } }),
    db.ledgerEntry.groupBy({ by: ["kind"], where: { createdAt: { gte: wk } }, _sum: { amountMicros: true } }),
    db.ledgerEntry.groupBy({ by: ["kind"], where: { createdAt: { gte: wk2, lt: wk } }, _sum: { amountMicros: true } }),
  ]);
  const sum = (rows: { kind: string; _sum: { amountMicros: number | null } }[], k?: string) => rows.filter((r) => (k ? r.kind === k : (SPEND_KINDS as readonly string[]).includes(r.kind))).reduce((t, r) => t + (r._sum.amountMicros ?? 0), 0) / 1e6;
  const count = (k: string) => byKind.find((l) => l.kind === k)?._count ?? 0;
  // One definition everywhere: every cost recorded (AI, web search, paid lookups, verification).
  const total = sum(byKind);
  const stages = [...byStage].sort((a, b) => a.stage - b.stage).map((s) => ({ key: String(s.stage), label: STAGE_SHORT[s.stage] ?? `Stage ${s.stage}`, cents: Math.round(((s._sum.amountMicros ?? 0) / 1e6) * 100) }));
  const kinds = SPEND_KINDS.map((k) => ({ k, usd: sum(byKind, k), n: count(k), pct: change(sum(thisWeek, k), sum(lastWeek, k)) })).filter((x) => x.usd > 0 || x.n > 0);

  return (
    <>
      <Tiles label="Cost">
        <Tile label={metric("spend_total").label.replace(" to date", "")} value={`$${total.toFixed(2)}`} note={words} change={{ pct: change(sum(thisWeek), sum(lastWeek)), upIsGood: false }} />
        <Tile label="AI (research and writing)" value={`$${sum(byKind, "llm").toFixed(2)}`} note={`${count("llm")} calls`} />
        <Tile label="Web search" value={`$${sum(byKind, "search").toFixed(2)}`} note={`${count("search")} searches`} />
        <Tile label="Per approved email" value={usd(perApproved)} note="All spend ÷ approved emails" />
        <Tile label="Per researched company" value={usd(perResearched)} note="All spend ÷ companies with a trigger found" />
      </Tiles>
      <div className="ov-two">
        <Card title="Spend by stage" sub="Where the per-company budget goes, every recorded cost. Click a step to see it.">
          <BarList unit="US dollars" items={stages.map((s) => ({ key: s.key, label: s.label, value: s.cents, shown: `$${(s.cents / 100).toFixed(2)}`, href: `/pipeline?s=${s.key}`, title: `Open step ${s.key} in Behind the scenes` }))} empty="No spend recorded in this period." />
        </Card>
        <Card title="Spend by kind" sub="Change: the last 7 days against the 7 before" pad={false}>
          <div className="table-scroll">
            <table className="dir-table wk-table">
              <thead><tr><th>Kind</th><th className="r">Entries</th><th className="r">Spend</th><th className="r">Change</th></tr></thead>
              <tbody>
                {kinds.map((x) => (
                  <tr key={x.k}>
                    <td className="wk-name">{KIND_WORD[x.k] ?? humanize(x.k)}</td>
                    <td className="r tnum">{x.n}</td><td className="r tnum">${x.usd.toFixed(2)}</td>
                    <td className="r tnum">{x.pct == null ? <span className="wk-wait">new</span> : `${x.pct > 0 ? "↑" : x.pct < 0 ? "↓" : ""} ${Math.abs(Math.round(x.pct))}%`}</td>
                  </tr>
                ))}
                {kinds.length === 0 && <tr><td colSpan={4} className="wk-none">No spend recorded in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
