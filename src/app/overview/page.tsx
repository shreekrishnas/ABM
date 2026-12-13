import { TIER_LABEL } from "@/lib/tier-label";
import { SPEND_KINDS, metric } from "@/lib/metrics";
import Link from "next/link";
import { ArrowRight, Play, Timer } from "lucide-react";
import { db } from "@/lib/db";
import { STAGES } from "@/lib/config";
import { AreaTrend } from "@/components/charts";
import { STAGE_SHORT } from "@/lib/stage-docs";
import { STAGE_STYLE, Avatar, Card, Empty, Meter, StageBadge, ago, money } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { Page, PageHead, Seg, Tile, Tiles } from "@/components/layout/frame";
import { BarList, StackBar } from "@/components/layout/bars";
import { PERIODS, inPeriod, parsePeriod } from "@/lib/period";
import { runAllAction, tickAction } from "../actions";

export const metadata = { title: "Program overview" };

const FUNNEL = ["UNAWARE", "AWARE", "ENGAGED", "MQA", "OPPORTUNITY", "CUSTOMER"] as const;
const DAY = 86_400_000;

/** Chapter heading: number, name and the question it answers. */
function Chapter({ n, title, q, children }: { n: number; title: string; q: string; children: React.ReactNode }) {
  return (
    <section className="ov-ch" aria-labelledby={`ov-ch-${n}`}>
      <header className="ov-chh">
        <span className="ov-n" aria-hidden>{n}</span>
        <h2 id={`ov-ch-${n}`}>{title}</h2>
        <p>{q}</p>
      </header>
      {children}
    </section>
  );
}

/**
 * The program's performance as a story in four chapters (Reach, Engagement, Where it stops,
 * Results & cost), with one period for every widget that can follow it. Snapshot widgets say "now".
 */
export default async function ProgramOverview({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const sp = await searchParams;
  const period = parsePeriod(sp.period);
  const when = inPeriod(period);
  // The engagement chart needs a window; "all time" shows the last 90 days.
  const chartDays = period.days ?? 90;
  const chartSince = new Date(Date.now() - chartDays * DAY);
  const live = { mergedIntoId: null, stage: { notIn: ["DISQUALIFIED" as const, "CUSTOMER" as const] } };

  const [stageGroups, tierGroups, contactable, delivered, replies, positive, openOpps, wonOpps, reviews, spend, signals, blocks, hot, events] = await Promise.all([
    db.account.groupBy({ by: ["stage"], where: { mergedIntoId: null }, _count: true }),
    db.account.groupBy({ by: ["tier"], where: { ...live, tier: { not: null } }, _count: true }),
    db.account.count({ where: { ...live, contacts: { some: { mergedIntoId: null, email: { not: null } } } } }),
    db.message.count({ where: { status: { in: ["delivered", "bounced"] }, ...(when ? { sentAt: when } : {}) } }),
    db.reply.count({ where: { class: { notIn: ["out_of_office"] }, ...(when ? { receivedAt: when } : {}) } }),
    db.reply.count({ where: { class: "positive", ...(when ? { receivedAt: when } : {}) } }),
    db.opportunity.aggregate({ where: { stage: { notIn: ["won", "lost"] }, source: "abm" }, _sum: { amountUsd: true }, _count: true }),
    db.opportunity.aggregate({ where: { stage: "won", ...(when ? { closedAt: when } : {}) }, _sum: { amountUsd: true }, _count: true }),
    db.reviewItem.count({ where: { status: "open" } }),
    db.ledgerEntry.aggregate({ where: { kind: { in: [...SPEND_KINDS] }, ...(when ? { createdAt: when } : {}) }, _sum: { amountMicros: true } }),
    db.signal.findMany({ where: { occurredAt: { gte: chartSince } }, select: { occurredAt: true, points: true } }),
    db.pipelineEvent.groupBy({ by: ["stage"], where: { outcome: "block", ...(when ? { createdAt: when } : {}) }, _count: true }),
    db.account.findMany({ where: { mergedIntoId: null, stage: { in: ["AWARE", "ENGAGED", "MQA", "OPPORTUNITY"] } }, orderBy: { engagementScore: "desc" }, take: 5, include: { owner: true } }),
    db.pipelineEvent.findMany({ where: { outcome: { in: ["block", "pass"] }, step: { in: ["readiness.decide", "orchestrator.stop", "handoff.alert_owner", "sequence_send.send_once", "sequence_send.classify_reply", "fit_tier.exclusions"] } }, orderBy: { createdAt: "desc" }, take: 8, include: { account: true } }),
  ]);

  const byStage = Object.fromEntries(stageGroups.map((g) => [g.stage, g._count]));
  const target = stageGroups.filter((g) => !["DISQUALIFIED", "CUSTOMER"].includes(g.stage)).reduce((a, g) => a + g._count, 0);
  const days = Array.from({ length: chartDays }, (_, i) => {
    const d = new Date(Date.now() - (chartDays - 1 - i) * DAY);
    return { key: d.toISOString().slice(0, 10), label: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }), value: 0 };
  });
  const dayIdx = new Map(days.map((d, i) => [d.key, i]));
  for (const s of signals) {
    const i = dayIdx.get(s.occurredAt.toISOString().slice(0, 10));
    if (i != null) days[i].value += Math.round(s.points);
  }
  const points = days.reduce((a, d) => a + d.value, 0);
  const stops = STAGES.slice(1).map((s) => ({ key: String(s.n), label: STAGE_SHORT[s.n] ?? s.name, value: blocks.find((b) => b.stage === s.n)?._count ?? 0, href: `/pipeline?s=${s.n}`, title: `Open step ${s.n} in Behind the scenes`, tone: "olive" as const })).filter((b) => b.value > 0);
  const stopTotal = stops.reduce((a, b) => a + b.value, 0);
  const replyRate = delivered ? Math.round((replies / delivered) * 1000) / 10 : 0;
  const spendUsd = (spend._sum.amountMicros ?? 0) / 1_000_000;
  const href = (p: Record<string, string>) => `/overview?${new URLSearchParams({ ...(sp.period ? { period: sp.period } : {}), ...p })}`;

  return (
    <Page label="Program overview">
      <PageHead
        eyebrow="Insights"
        title="Program overview"
        sub={<>
          <b className="tnum">{target}</b> target companies · <b className="tnum">{byStage.MQA ?? 0}</b> sales ready · <b className="tnum">{money(openOpps._sum.amountUsd ?? 0)}</b> influenced · <b className="tnum">${spendUsd.toFixed(2)}</b> spent in {period.words}
        </>}
        actions={<Seg label="Period" items={PERIODS.map((p) => ({ key: p.key, label: p.label, href: href({ period: p.key }), on: period.key === p.key }))} />}
        more={<>
          <ActionButton action={tickAction} className="btn"><Timer size={14} /> Run scheduler</ActionButton>
          <ActionButton action={runAllAction} className="btn"><Play size={14} /> Process new companies</ActionButton>
        </>}
      />

      <Chapter n={1} title="Reach" q="Are we in front of enough of the right companies?">
        <Tiles label="Reach">
          <Tile label="Target companies" value={target} note={`${byStage.DISQUALIFIED ?? 0} disqualified · ${byStage.WATCH ?? 0} watching · now`} href="/accounts?owner=any" />
          <Tile label="Contactable" value={contactable} note={`${target ? Math.round((contactable / target) * 100) : 0}% have someone with an email · now`} href="/accounts/coverage?owner=any" />
          <Tile label="Needs a person" value={reviews} tone={reviews ? "olive" : undefined} note="Decisions waiting · now" href="/review" />
        </Tiles>
        <div className="ov-two">
          <Card title="Buying-stage funnel" sub="Companies at each stage now. Click a bar to see them.">
            <BarList unit="companies" empty="No companies have reached a buying stage yet." items={FUNNEL.map((s) => ({ key: s, label: STAGE_STYLE[s].label, value: byStage[s] ?? 0, href: `/accounts?owner=any&stage=${s}` }))} />
          </Card>
          <Card title="Active companies by priority" sub="Top: one-to-one. Mid: small groups. Broad: everyone else. Now.">
            <StackBar items={(["T1", "T2", "T3"] as const).map((t, i) => ({ key: t, label: TIER_LABEL[t], value: tierGroups.find((g) => g.tier === t)?._count ?? 0, href: `/accounts?owner=any&tier=${t}`, tone: (["jade", "olive", "grey"] as const)[i] }))} empty="No priorities set yet." />
            <p className="ov-note">Priority is set by company size and raised to Top when buying intent turns hot. It decides how deeply each company is researched.</p>
          </Card>
        </div>
      </Chapter>

      <Chapter n={2} title="Engagement" q="Are they responding?">
        <Tiles label="Engagement">
          <Tile label="Reply rate" value={`${replyRate}%`} note={`${replies} replies to ${delivered} emails`} href="/outreach" />
          <Tile label="Positive replies" value={positive} tone={positive ? "jade" : undefined} note={`of ${replies} replies`} href="/outreach?f=replied" />
          <Tile label="Engagement points" value={points.toLocaleString()} note={period.days ? `in ${period.words}` : "last 90 days"} href="/signals?owner=any" />
        </Tiles>
        <div className="ov-two wide">
          <Card title={`Engagement points, ${period.days ? `last ${chartDays} days` : "last 90 days"}`} sub="Daily total of all signals at target companies, including anonymous visits">
            <AreaTrend data={days} unit="points" empty="No engagement recorded in this period. It fills once emails are sent or visits arrive." />
          </Card>
          <Card title="Hottest companies" sub="Highest engagement now" pad={false} action={<Link href="/accounts?owner=any&sort=engagement" className="td2-link">All <ArrowRight size={13} /></Link>}>
            {hot.length === 0 ? <Empty title="No engaged companies yet" sub="This fills once emails are sent and replies or visits arrive." /> : (
              <ul className="ov-hot">
                {hot.map((a) => (
                  <li key={a.id}>
                    <Link href={`/accounts/${a.id}`} className="ov-hn"><Avatar name={a.name} id={a.id} size={26} /><span>{a.name}<small>{a.owner?.name ?? "No owner"}</small></span></Link>
                    <StageBadge stage={a.stage} />
                    <span className="ov-hm"><Meter value={a.engagementScore} /><b className="tnum">{Math.round(a.engagementScore)}</b></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </Chapter>

      <Chapter n={3} title="Where it stops" q="Where are companies getting stuck, and why?">
        <div className="ov-two">
          <Card title="Where companies stopped" sub={`${stopTotal} stops in ${period.words}. Click a step to see why.`} action={<Link href="/pipeline" className="td2-link">Behind the scenes <ArrowRight size={13} /></Link>}>
            <BarList unit="stops" items={stops} empty={`No stops in ${period.words}. Every stop is logged here with its reason.`} />
          </Card>
          <Card title="Recent pipeline decisions" sub="Latest readiness, send, reply and hand-off outcomes" action={<Link href="/pipeline" className="td2-link">All decisions <ArrowRight size={13} /></Link>}>
            {events.length === 0 ? <Empty title="Nothing yet" /> : (
              <ul className="ov-dec">
                {events.map((e) => (
                  <li key={e.id}>
                    <i className={e.outcome === "block" ? "olive" : "jade"} aria-label={e.outcome === "block" ? "Stopped" : "Passed"} />
                    <span className="ov-dt">{e.account ? <Link href={`/accounts/${e.account.id}`}>{e.account.name}</Link> : "System"}<span> · {e.reason}</span></span>
                    <span className="ov-dw">Step {e.stage} · {ago(e.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </Chapter>

      <Chapter n={4} title="Results & cost" q="What is it producing, and at what cost?">
        <Tiles label="Results and cost">
          <Tile label="Sales ready" value={byStage.MQA ?? 0} tone={(byStage.MQA ?? 0) ? "jade" : undefined} note={`${byStage.ENGAGED ?? 0} engaged, warming up · now`} href="/accounts?owner=any&stage=MQA" />
          <Tile label="Pipeline influenced" value={money(openOpps._sum.amountUsd ?? 0)} note={`${openOpps._count} open deal${openOpps._count === 1 ? "" : "s"} · now`} href="/crm/opportunities?owner=any" />
          <Tile label="Won" value={money(wonOpps._sum.amountUsd ?? 0)} note={`${wonOpps._count} deal${wonOpps._count === 1 ? "" : "s"} closed in ${period.words}`} href="/crm/opportunities?owner=any&view=list" />
          <Tile label={period.days ? `Spend, ${period.label}` : metric("spend_total").label} value={`$${spendUsd.toFixed(2)}`} note={`$${(spendUsd / Math.max(1, target)).toFixed(2)} per target company`} href="/analytics?tab=cost" />
        </Tiles>
      </Chapter>
    </Page>
  );
}
