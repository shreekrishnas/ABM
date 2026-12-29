import { humanize } from "@/lib/labels";
import { COMPANY_STAGES, STAGE_NAME, stageWhere, type CompanyStage } from "@/lib/company-stage";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, Eye, FileSpreadsheet, Radar, Sparkles } from "lucide-react";
import { db } from "@/lib/db";
import { SESSION_COOKIE, authSecret, verify, type Session } from "@/lib/auth";
import { getMe } from "@/lib/me";
import { GetStarted } from "@/components/home/get-started";
import { ensureSellerPacks } from "@/lib/seller";
import { activeSeller } from "@/lib/scope";
import { ago } from "@/components/ui";
import { Glide } from "@/components/kit/glide";
import { commandCenter, companyFlow } from "@/lib/command-center";
import { ExportView } from "@/components/home/workspace";
import { VegaOrb } from "@/components/home/vega-orb";
import { openDecisions } from "@/lib/decisions";
import { ThemePill } from "@/components/home/client";
import { NotificationBell } from "@/components/shell/NotificationBell";
import { JobsIndicator } from "@/components/shell/JobsIndicator";
import { change, daily } from "@/components/viz/cards";
import { ActivityChart, FlowPanel, Spark, type FlowStep } from "@/components/home/hm3";
import { PeekPanel, closeHref, peekHref } from "@/components/peek/panel";
import { ListKeys } from "@/components/peek/list-keys";
import { showExtras } from "@/lib/extras";

// The root page shares the root layout's segment, so the "· ABM Intelligence" template doesn't reach it.
export const metadata = { title: { absolute: "Home · ABM Intelligence" } };

// Home (redesign 2026-12; spec: docs/design/home-and-navigation.md). Four sections, top to bottom:
// Today (key numbers + "Start here"), Pipeline (company flow + waiting for you), Activity (30 days,
// stages, needs attention, research by week) and Companies (latest movement + ways in).
// Every number is counted from recorded states and events; nothing is estimated.

const DAY = 86_400_000;
type Status = "Researching" | "Awaiting approval" | "Draft ready" | "Researched" | "New";
const STATUS_CHIP: Record<Status, string> = { Researching: "l", "Awaiting approval": "r", "Draft ready": "l", Researched: "j", New: "o" };
const AV = ["j", "l", "r"] as const;
const avTone = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return AV[Math.abs(h) % AV.length]; };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
// Bar colours for "Companies by stage": sage to jade as companies move, olive and rose for side states.
const STAGE_COLOR: Record<CompanyStage, string> = {
  new: "var(--sage)", qualified: "var(--sage)", researched: "var(--sage-2)", ready: "var(--sage-2)", contacted: "var(--mint)",
  engaged: "var(--mint)", sales_ready: "var(--jade)", opportunity: "var(--jade-2)", customer: "var(--jade-2)",
  paused: "var(--olive)", watching: "var(--olive)", ruled_out: "var(--rose)",
};

function greeting(d: Date) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata" }).format(d));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** The change badge on a key-number card: green when the move is good, rose when it isn't. */
function Change({ pct, upIsGood = true, total, unit }: { pct: number | null; upIsGood?: boolean; total: number; unit: string }) {
  if (pct === null) return <span className="hm3-d"><span className="hm3-pill fl">New</span><span>{total} {unit} in 14 days</span></span>;
  if (pct === 0) return <span className="hm3-d"><span className="hm3-pill fl">Same</span><span>as the 14 days before</span></span>;
  const good = pct > 0 === upIsGood;
  return <span className="hm3-d"><span className={`hm3-pill ${good ? "up" : "dn"}`}>{pct > 0 ? "↑" : "↓"} {Math.abs(Math.round(pct))}%</span><span>vs the 14 days before</span></span>;
}

function Section({ title }: { title: string }) {
  return <div className="hm3-sect"><h2>{title}</h2><i aria-hidden /></div>;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ range?: string; ev?: string; peek?: string }> }) {
  await ensureSellerPacks();
  const p = await activeSeller();
  const { range = "week", ev, peek } = await searchParams;
  const keep = { range: range === "week" ? undefined : range, ev };
  const peekTo = (kind: "a" | "d", id: string) => peekHref("/", keep, kind, id);
  const now = new Date();
  const since = range === "today" ? new Date(now.getTime() - DAY) : range === "all" ? undefined : new Date(now.getTime() - 7 * DAY);

  // Start every independent query at once; each section below awaits only its own.
  const d60 = new Date(now.getTime() - 60 * DAY);
  const d42 = new Date(now.getTime() - 42 * DAY);
  const d28 = new Date(now.getTime() - 28 * DAY);
  const ccP = Promise.all([commandCenter(now), companyFlow(now)]);
  const actP = Promise.all([
    db.account.findMany({ where: { mergedIntoId: null, createdAt: { gte: d60 } }, select: { createdAt: true } }),
    db.message.findMany({ where: { sentAt: { gte: d60 } }, select: { sentAt: true } }),
    db.accountBrief.findMany({ where: { createdAt: { gte: d42 } }, select: { createdAt: true } }),
  ]);
  const datesP = Promise.all([
    db.reviewItem.findMany({ where: { createdAt: { gte: d28 } }, select: { createdAt: true } }),
    db.pipelineEvent.findMany({ where: { createdAt: { gte: d28 }, outcome: "pass", step: { startsWith: "fit_tier" } }, select: { createdAt: true } }),
    db.accountBrief.findMany({ where: { createdAt: { gte: d28 } }, select: { createdAt: true } }),
    db.opportunity.findMany({ where: { createdAt: { gte: d28 } }, select: { createdAt: true } }),
  ]);
  const baseP = Promise.all([
    db.account.count({ where: { mergedIntoId: null } }),
    // One count per stage, by the rule every screen uses (src/lib/company-stage.ts).
    Promise.all(COMPANY_STAGES.map(async (s) => ({ key: s, n: await db.account.count({ where: { AND: [{ mergedIntoId: null }, stageWhere(s)] } }) }))),
    db.account.findMany({
      where: { mergedIntoId: null, ...(since ? { updatedAt: { gte: since } } : {}) },
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: { id: true, name: true, domain: true, tier: true, pipelineStatus: true, updatedAt: true, owner: { select: { name: true } }, contacts: { select: { drafts: { where: { status: { in: ["pending_review", "approved"] }, message: null }, select: { status: true } } } } },
    }),
  ]);
  const centerP = openDecisions("all", 30);
  const meP = getMe();
  const extrasP = showExtras();
  // Awaited further down; a failure surfaces there, not as an unhandled rejection.
  for (const q of [ccP, actP, datesP, baseP, centerP, meP, extrasP]) q.catch(() => {});

  const [cc, flow] = await ccP;
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

  // Key numbers: 28 days of each card's events, the last 14 drawn, the 14 before for the change.
  const [rvDates, fitDates, briefDates, oppDates] = await datesP;
  const trend = (dates: { createdAt: Date }[]) => {
    const all = daily(dates.map((x) => x.createdAt), 28, now);
    const last = all.slice(14), prev = all.slice(0, 14);
    return { points: last, total: sum(last), pct: change(sum(last), sum(prev)) };
  };
  const tiles = { decisions: trend(rvDates), qualified: trend(fitDates), research: trend(briefDates), opps: trend(oppDates) };
  const waitingKpi = cc.kpis.find((k) => k.key === "approve");
  const waiting = Number(waitingKpi?.value ?? 0);
  const waitingSplit = waitingKpi?.note ?? "";
  const opps = cc.kpis.find((k) => k.key === "opps");
  const fv = (k: string) => cc.funnel.find((f) => f.key === k)?.value ?? 0;
  const [nImported, nQualified, nResearched] = [fv("imported"), fv("qualified"), fv("researched")];

  // Company flow: how many reached each step, where most stop, and who stopped at each step and why.
  const reachedN = flow.steps.map((_, i) => flow.accounts.filter((a) => a.reached >= i).length);
  let gap = -1;
  for (let i = 1; i < reachedN.length; i++) {
    if (!reachedN[i - 1]) continue;
    if (gap < 0 || reachedN[i] / reachedN[i - 1] < reachedN[gap] / reachedN[gap - 1]) gap = i;
  }
  const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  const flowSteps: FlowStep[] = flow.steps.map((st, i) => {
    const here = flow.accounts.filter((a) => a.reached === i);
    return { key: st.key, label: st.label, n: reachedN[i], href: `/accounts?flow=${st.key}`, stopped: i < flow.steps.length - 1 ? here.length : 0, stuck: here.slice(0, 3).map((a) => ({ name: a.name, reason: a.reason, href: peekTo("a", a.id) })) };
  });
  const stuck = gap > 0 ? reachedN[gap - 1] - reachedN[gap] : 0;
  const exportRows: [string, number, string][] = flow.steps.map((st, i) => [st.label, reachedN[i], i === 0 ? "Entry point" : reachedN[i - 1] ? `${Math.round((reachedN[i] / reachedN[i - 1]) * 100)}% of ${lower(flow.steps[i - 1].label)}` : "No conversions yet"]);
  const reachedOf = new Map(flow.accounts.map((a) => [a.id, a.reached]));

  // Waiting for you: the decision queue, oldest first, with how long each has waited.
  const center = await centerP;
  const ageDays = center.items.map((d) => (now.getTime() - d.createdAt.getTime()) / DAY);
  const ages = { today: ageDays.filter((d) => d < 1).length, few: ageDays.filter((d) => d >= 1 && d < 3).length, old: ageDays.filter((d) => d >= 3).length };
  const queue = center.items.slice().sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).slice(0, 5);

  // Activity: 30 days against the 30 before; research finished per week for six weeks.
  const [acc60, sent60, briefs42] = await actP;
  const added60 = daily(acc60.map((a) => a.createdAt), 60, now);
  const sentDays60 = daily(sent60.map((m) => m.sentAt).filter((d): d is Date => Boolean(d)), 60, now);
  const added30 = added60.slice(30), sent30 = sentDays60.slice(30);
  const actLabels = Array.from({ length: 30 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (29 - i)).toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
  const actTotals = { added: sum(added30), sent: sum(sent30), addedPct: change(sum(added30), sum(added60.slice(0, 30))), sentPct: change(sum(sent30), sum(sentDays60.slice(0, 30))) };
  const briefDays = daily(briefs42.map((b) => b.createdAt), 42, now);
  const weeks = Array.from({ length: 6 }, (_, w) => ({ label: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 41 + w * 7).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), n: sum(briefDays.slice(w * 7, w * 7 + 7)) }));
  const weekAvg = sum(weeks.map((w) => w.n)) / weeks.length;
  const weekMax = Math.max(1, ...weeks.map((w) => w.n), weekAvg) * 1.15;

  const [companies, byStage, recent] = await baseP;
  const stages = byStage.map((b) => ({ key: b.key, label: STAGE_NAME[b.key], n: b.n, color: STAGE_COLOR[b.key] })).filter((x) => x.n > 0);
  const stageTotal = Math.max(1, sum(stages.map((x) => x.n)));
  const stageMax = Math.max(1, ...stages.map((x) => x.n));

  const statusOf = (a: (typeof recent)[number]): Status => {
    const drafts = a.contacts.flatMap((c) => c.drafts);
    if (a.pipelineStatus === "running" || a.pipelineStatus === "queued") return "Researching";
    if (drafts.some((d) => d.status === "pending_review")) return "Awaiting approval";
    if (drafts.some((d) => d.status === "approved")) return "Draft ready";
    if (a.pipelineStatus === "done") return "Researched";
    return "New";
  };
  // What last happened to each company, so the row says something ("Research ran", "Held at readiness").
  const lastEvents = await Promise.all(recent.map((a) => db.pipelineEvent.findFirst({ where: { accountId: a.id, outcome: { in: ["pass", "block"] } }, orderBy: { createdAt: "desc" }, select: { step: true, outcome: true, reason: true } })));
  const eventText = (e: (typeof lastEvents)[number]) => {
    if (!e) return "—";
    const [area] = e.step.split(".");
    const what: Record<string, string> = { research_plan: "Research planned", account_research: "Research ran", account_twin: "Evidence updated", investigate: "Investigation", readiness: e.outcome === "block" ? "Held at readiness" : "Ready for outreach", draft_review: "Draft written", rejection: "Rejection proposed", fit_tier: e.outcome === "block" ? "Stopped at fit" : "Fit scored", intake: "Data filled", brain: "Brief written", orchestrator: e.outcome === "block" ? "Stopped" : "Run finished" };
    return what[area] ?? humanize(area);
  };
  const rows = recent.map((a, i) => ({ a, e: lastEvents[i] })).filter((r) => ev !== "stopped" || r.e?.outcome === "block");

  const secret = authSecret();
  const session = secret ? await verify<Session>((await cookies()).get(SESSION_COOKIE)?.value, secret) : null;
  const me = await meP;
  const first = session?.email.split("@")[0].split(/[._-]/)[0] ?? "";
  const userName = me?.name.split(/\s+/)[0] || process.env.APP_USER_NAME?.trim() || (first ? first[0].toUpperCase() + first.slice(1) : "");
  const dateLine = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata" }).format(now);
  const extras = await extrasP;

  // Today's recommendations for the client in view (built by the morning run).
  const recommended = await (async () => {
    const { activeSellerId } = await import("@/lib/scope");
    const { istDate } = await import("@/lib/discover/recommend");
    const row = await db.dailyRecommendation.findUnique({ where: { sellerId_date: { sellerId: await activeSellerId(), date: istDate(now) } }, select: { items: true } }).catch(() => null);
    return ((row?.items ?? []) as { decided?: string }[]).filter((i) => !i.decided).length;
  })();
  const importedWeek = acc60.filter((a) => a.createdAt.getTime() >= now.getTime() - 7 * DAY).length;

  // First-time checklist: shown until every step is done, or dismissed.
  const getStarted = await (async () => {
    const { prefsFor } = await import("@/lib/prefs");
    const prefs = await prefsFor(me?.email);
    if (prefs.dismissed?.includes("get-started")) return null;
    const { activeSellerId } = await import("@/lib/scope");
    const { setupSteps } = await import("@/lib/admin/client-setup");
    const cid = await activeSellerId();
    const [setup, researched, approved] = await Promise.all([
      setupSteps(cid).catch(() => []),
      db.account.count({ where: { mergedIntoId: null, pipelineStatus: "done" } }),
      db.draft.count({ where: { status: { in: ["approved", "sent"] } } }),
    ]);
    const steps = [
      ...setup.filter((x) => x.key === "brain" || x.key === "companies").map((x) => ({ label: x.label, done: x.done, href: x.href })),
      { label: "First research finished", done: researched > 0, href: "/import" },
      { label: "First email approved", done: approved > 0, href: "/review" },
    ];
    if (steps.every((x) => x.done)) return null;
    return <GetStarted steps={steps} left={steps.filter((x) => !x.done).length} />;
  })();

  // Vega (Super Admins): the live core in the header.
  const vega = me?.superAdmin
    ? await (async () => {
        const { activeSellerId } = await import("@/lib/scope");
        const cid = await activeSellerId();
        const dayStart = new Date(now); dayStart.setUTCHours(0, 0, 0, 0);
        const [setting, doneToday, recentActs] = await Promise.all([
          db.agentSetting.findUnique({ where: { sellerId: cid }, select: { enabled: true, paused: true } }),
          db.agentAction.count({ where: { sellerId: cid, level: { gt: 0 }, status: "done", createdAt: { gte: dayStart } } }),
          db.agentAction.findMany({ where: { sellerId: cid, level: { gt: 0 } }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, reason: true, status: true, createdAt: true } }),
        ]);
        const { recommendedApprovals } = await import("@/lib/agent/approvals");
        const { weakPoints } = await import("@/lib/outreach/weak-points");
        // Every email waiting, not just the 10 the panel lists.
        const [recs, emails] = await Promise.all([recommendedApprovals(10).catch(() => []), db.draft.count({ where: { status: "pending_review" } }).catch(() => 0)]);
        const weak = await weakPoints(recs.map((r) => r.draftId)).catch(() => null);
        const name = (await db.client.findUnique({ where: { id: cid }, select: { name: true } }).catch(() => null))?.name ?? p.name;
        return { cid, name, on: Boolean(setting?.enabled && !setting.paused), doneToday, emails, recs: recs.map((r) => ({ draftId: r.draftId, reviewId: r.reviewId, person: r.person, company: r.company, subject: r.subject, weak: weak?.get(r.draftId)?.point, waitingDays: r.waitingDays })), actions: recentActs.map((a) => ({ id: a.id, reason: a.reason, status: a.status, at: a.createdAt.toISOString() })) };
      })().catch(() => null)
    : null;

  // "Start here": at most three things worth doing today, each from a recorded number.
  const next: { tone: "r" | "l" | "j"; text: React.ReactNode; go: string; href: string }[] = [];
  if (gap > 0 && stuck > 0) next.push({ tone: "r", text: <><b>{stuck} {lower(flow.steps[gap - 1].label)} compan{stuck === 1 ? "y has" : "ies have"}</b> stopped before the next step, {lower(flow.steps[gap].label)}. This is where most companies stop.</>, go: `See the ${stuck} compan${stuck === 1 ? "y" : "ies"}`, href: `/accounts?flow=${flow.steps[gap - 1].key}` });
  if (ages.old > 0) next.push({ tone: "l", text: <><b>{ages.old} decision{ages.old === 1 ? " has" : "s have"}</b> waited more than 3 days.</>, go: "Review the oldest", href: "/review" });
  else if (waiting > 0) next.push({ tone: "l", text: <><b>{waiting} thing{waiting === 1 ? " is" : "s are"} waiting for you</b>{waitingSplit ? ` (${waitingSplit})` : ""}.</>, go: "Open approvals", href: "/review" });
  if (tiles.research.pct && tiles.research.pct > 0) next.push({ tone: "j", text: <><b>Research is up {Math.round(tiles.research.pct)}%.</b> {tiles.research.total} brief{tiles.research.total === 1 ? "" : "s"} finished in the last 14 days.</>, go: "See researched companies", href: "/accounts?flow=researched" });
  else if (recommended) next.push({ tone: "j", text: <><b>{recommended} compan{recommended === 1 ? "y" : "ies"} recommended today</b> from the morning run.</>, go: "See recommendations", href: "/discover#recommended" });
  else if (importedWeek) next.push({ tone: "j", text: <><b>{importedWeek} compan{importedWeek === 1 ? "y" : "ies"} imported</b> in the last 7 days.</>, go: "See companies", href: "/accounts" });

  const rangeHref = (r: string) => { const q = new URLSearchParams(Object.entries({ range: r === "week" ? undefined : r, ev }).filter(([, v]) => v) as [string, string][]); return q.size ? `/?${q}` : "/"; };
  const evHref = (e?: string) => { const q = new URLSearchParams(Object.entries({ range: keep.range, ev: e }).filter(([, v]) => v) as [string, string][]); return q.size ? `/?${q}` : "/"; };
  const ways = [
    { href: "/import/upload", icon: FileSpreadsheet, label: "Upload a CSV", hint: "Map columns, preview, import" },
    { href: "/import/describe", icon: Radar, label: "Describe companies", hint: "Find companies from a description" },
    ...(extras ? [{ href: "/import/lookalikes", icon: Sparkles, label: "Find lookalikes", hint: "Companies like one website" }] : []),
    { href: "/import/apollo", icon: Eye, label: "Website visitors", hint: "Companies visiting your website" },
  ];

  return (
    <div className="hm3">
      <header className="hm3-top">
        <div className="hm3-crumb"><span>{p.name}</span><span aria-hidden>/</span><b>Home</b></div>
        <div className="hm3-tools"><JobsIndicator /><ThemePill /><NotificationBell /></div>
      </header>

      <div className="hm3-page">
        <section className="hm3-hd">
          <div>
            <h1>{greeting(now)}{userName ? `, ${userName}` : ""}</h1>
            <p><span>{dateLine}. {waiting ? <><b>{waiting} thing{waiting === 1 ? " is" : "s are"}</b> waiting for you.</> : "Nothing is waiting for you."}</span><span className="hm3-live"><i aria-hidden />Live · checked {ago(cc.freshAt)}</span></p>
          </div>
          <div className="hm3-hd-r">
            {vega && <VegaOrb clientId={vega.cid} clientName={vega.name} doneToday={vega.doneToday} waiting={waiting} actions={vega.actions} on={vega.on} recs={vega.recs} emails={vega.emails} />}
            <ExportView rows={exportRows} />
          </div>
        </section>

        {getStarted}

        <div className="hm3-grid">
          <section className="hm3-kpis c12" aria-label="Key numbers">
            <Link href="/review" className="hm3-kpi"><small>Waiting for you</small><span className="hm3-kr"><strong className="tnum">{waiting}</strong><Spark points={tiles.decisions.points} tone="rose" label="Decisions opened" /></span><Change pct={tiles.decisions.pct} upIsGood={false} total={tiles.decisions.total} unit="opened" /></Link>
            <Link href="/accounts?flow=qualified" className="hm3-kpi"><small>Qualified accounts</small><span className="hm3-kr"><strong className="tnum">{nQualified}</strong><Spark points={tiles.qualified.points} label="Passed fit" /></span><Change pct={tiles.qualified.pct} total={tiles.qualified.total} unit="passed fit" /></Link>
            <Link href="/accounts?flow=researched" className="hm3-kpi"><small>Research complete</small><span className="hm3-kr"><strong className="tnum">{nResearched}</strong><Spark points={tiles.research.points} label="Briefs written" /></span><Change pct={tiles.research.pct} total={tiles.research.total} unit="briefs written" /></Link>
            <Link href={opps?.href || "/crm/opportunities"} className="hm3-kpi"><small>Open deals</small><span className="hm3-kr"><strong className="tnum">{opps?.value ?? 0}</strong><Spark points={tiles.opps.points} tone="lilac" label="Deals created" /></span><Change pct={tiles.opps.pct} total={tiles.opps.total} unit="created" /></Link>
          </section>

          <section className="hm3-card c12" aria-labelledby="hm3-next">
            <div className="hm3-ch"><div><h3 id="hm3-next">Start here</h3><p>{next.length ? `${next.length === 1 ? "One thing" : next.length === 2 ? "Two things" : "Three things"} worth your time today.` : "Nothing needs you right now."}</p></div></div>
            {next.length ? (
              <ul className="hm3-next">
                {next.map((n, i) => <li key={i}><Link href={n.href}><span className={`hm3-bar ${n.tone}`} aria-hidden /><p>{n.text}</p><span className="hm3-go">{n.go}<ArrowRight size={13} aria-hidden /></span></Link></li>)}
              </ul>
            ) : <p className="hm3-empty pad">All clear · checked {ago(cc.freshAt)}.</p>}
          </section>

          <Section title="Pipeline" />
          <section className="hm3-card c8" aria-labelledby="hm3-flow">
            <div className="hm3-ch"><div><h3 id="hm3-flow">Company flow</h3><p>Click a step to see the companies that stopped there, and why.</p></div><Link href="/accounts" className="hm3-link">All companies <ArrowRight size={13} aria-hidden /></Link></div>
            {nImported ? <FlowPanel steps={flowSteps} worst={gap} /> : <p className="hm3-empty pad">No companies yet. <Link href="/import">Import companies</Link> to see where they stop.</p>}
          </section>
          <section className="hm3-card c4 hm3-col" aria-labelledby="hm3-wait">
            <div className="hm3-ch"><div><h3 id="hm3-wait">Waiting for you</h3><p>{waitingSplit || "Approvals and decisions"}</p></div><span className="hm3-chip j tnum">{waiting}</span></div>
            {center.items.length > 0 && (
              <div className="hm3-ages">
                <div className="hm3-agebar" aria-hidden>{ages.today > 0 && <i className="j" style={{ flex: ages.today }} />}{ages.few > 0 && <i className="l" style={{ flex: ages.few }} />}{ages.old > 0 && <i className="r" style={{ flex: ages.old }} />}</div>
                <div className="hm3-legend"><span><i className="j" />Today {ages.today}</span><span><i className="l" />1–3 days {ages.few}</span><span><i className="r" />Older {ages.old}</span></div>
              </div>
            )}
            {queue.length ? (
              <ul className="hm3-q">
                {queue.map((d) => {
                  const days = (now.getTime() - d.createdAt.getTime()) / DAY;
                  return <li key={d.id}><Link href={peekTo("d", d.id)} scroll={false}><span className={`hm3-qk ${d.kind === "approval" ? "j" : "l"}`}>{d.label}</span><b>{d.title}</b>{d.description && <small>{d.description}</small>}<span className={`hm3-age${days >= 3 ? " old" : ""}`}>{ago(d.createdAt)}</span></Link></li>;
                })}
              </ul>
            ) : <p className="hm3-empty pad">Nothing is waiting for you.</p>}
            <div className="hm3-cf"><span>Oldest first</span><Link href="/review" className="hm3-link">Open approvals <ArrowRight size={13} aria-hidden /></Link></div>
          </section>

          <Section title="Activity" />
          <section className="hm3-card c8" aria-labelledby="hm3-act">
            <div className="hm3-ch"><div><h3 id="hm3-act">Last 30 days</h3><p>Click a number to show or hide it on the chart.</p></div><span className="hm3-leg-dash">Daily average, emails</span></div>
            <ActivityChart labels={actLabels} added={added30} sent={sent30} totals={actTotals} />
          </section>
          <section className="hm3-card c4" aria-labelledby="hm3-stage">
            <div className="hm3-ch"><div><h3 id="hm3-stage">Companies by stage</h3><p>Where all {companies} compan{companies === 1 ? "y is" : "ies are"} right now.</p></div></div>
            {stages.length ? (
              <div className="hm3-cb">
                <div className="hm3-stk" aria-hidden>{stages.map((x) => <i key={x.key} style={{ flex: x.n, background: x.color }} title={`${x.label}: ${x.n}`} />)}</div>
                <ul className="hm3-sr">
                  {stages.map((x) => <li key={x.key}><Link href={`/accounts?stage=${x.key}`}><span className="l"><span><i style={{ background: x.color }} />{x.label}</span><span className="tr"><i style={{ width: `${(x.n / stageMax) * 100}%`, background: x.color }} /></span></span><b className="tnum">{x.n}</b><em className="tnum">{Math.round((x.n / stageTotal) * 100)}%</em></Link></li>)}
                </ul>
              </div>
            ) : <p className="hm3-empty pad">No companies yet.</p>}
          </section>

          <section className="hm3-card c6" aria-labelledby="hm3-att">
            <div className="hm3-ch"><div><h3 id="hm3-att">Needs attention</h3><p>Things that are stuck, late or need a person.</p></div><Link href="/review" className="hm3-link">All <ArrowRight size={13} aria-hidden /></Link></div>
            {cc.attention.length ? (
              <ul className="hm3-att">
                {cc.attention.slice(0, 5).map((a, i) => <li key={i}><Link href={a.href}><span className={`hm3-bar ${a.tone === "risk" ? "r" : a.tone === "warn" ? "l" : "j"}`} aria-hidden /><span className="t"><span><b>{a.title}</b><span className={`hm3-chip ${a.tone === "risk" ? "r" : a.tone === "warn" ? "l" : "j"}`}>{a.kind}</span></span><small>{a.detail}</small></span><span className="hm3-age">{ago(a.at)}</span></Link></li>)}
              </ul>
            ) : <p className="hm3-empty pad">All clear · checked {ago(cc.freshAt)}.</p>}
          </section>
          <section className="hm3-card c6" aria-labelledby="hm3-wk">
            <div className="hm3-ch"><div><h3 id="hm3-wk">Research finished by week</h3><p>Companies with a sourced research brief.</p></div><span className="hm3-leg-dash">6-week average</span></div>
            <div className="hm3-big"><b className="tnum">{weeks[5].n}</b><span>this week · 6-week average {weekAvg.toFixed(1)} · {sum(weeks.map((w) => w.n))} in total</span></div>
            <div className="hm3-weeks">
              <span className="hm3-wavg" style={{ left: `calc(var(--wl) + (100% - var(--wl) - var(--wr)) * ${weekAvg / weekMax})` }} aria-hidden />
              {weeks.map((w, i) => <div key={i} className={`hm3-wk${i === 5 ? " cur" : ""}`}><span className="l">{w.label}</span><span className="t"><i style={{ width: `${(w.n / weekMax) * 100}%` }} /></span><b className="tnum">{w.n}</b></div>)}
            </div>
          </section>

          <Section title="Companies" />
          <section className="hm3-card c12" aria-labelledby="hm3-rec">
            <div className="hm3-ch">
              <div><h3 id="hm3-rec">Recently updated companies</h3><p>What last happened to each one, and where it stands. Click a row to preview it.</p></div>
              <div className="hm3-ch-r">
                <div className="hm3-seg" role="group" aria-label="Period">{[["today", "Today"], ["week", "7 days"], ["all", "All time"]].map(([k, l]) => <Link key={k} href={rangeHref(k)} scroll={false} aria-current={range === k ? "true" : undefined}>{l}</Link>)}<Glide /></div>
                <div className="hm3-seg" role="group" aria-label="Show"><Link href={evHref()} scroll={false} aria-current={ev !== "stopped" ? "true" : undefined}>All</Link><Link href={evHref("stopped")} scroll={false} aria-current={ev === "stopped" ? "true" : undefined}>Stopped</Link><Glide /></div>
              </div>
            </div>
            <div className="hm3-tw">
              <table className="hm3-tbl">
                <thead><tr><th>Company</th><th className="hm3-hide">Tier</th><th>Status</th><th className="hm3-hide">Journey</th><th className="hm3-hide">Last event</th><th className="hm3-hide">Owner</th><th className="r">Updated</th></tr></thead>
                <tbody>
                  {rows.length === 0 ? <tr><td colSpan={7} className="hm3-empty">{companies ? "No matching companies in this period." : <>No companies yet. <Link href="/import">Import companies</Link> to get started.</>}</td></tr> : rows.map(({ a, e }) => {
                    const st = statusOf(a);
                    const r = reachedOf.get(a.id) ?? -1;
                    return (
                      <tr key={a.id} data-row-select={peekTo("a", a.id)} data-row-open={`/accounts/${a.id}`} className={peek === `a_${a.id}` ? "is-on" : undefined} data-selected={peek === `a_${a.id}` ? "" : undefined}>
                        <td><Link href={peekTo("a", a.id)} scroll={false} className="hm3-co"><span className={`hm3-av ${avTone(a.id)}`} aria-hidden>{initials(a.name)}</span><span><b>{a.name}</b>{a.domain && <small>{a.domain}</small>}</span></Link></td>
                        <td className="hm3-hide">{a.tier ?? "—"}</td>
                        <td><span className={`hm3-chip ${STATUS_CHIP[st]}`}>{st}</span></td>
                        <td className="hm3-hide"><span className="hm3-jr" title={r >= 0 ? `Reached: ${flow.steps[r]?.label}` : "Not started"}>{flow.steps.map((_, k) => <i key={k} className={k < r ? "p" : k === r ? "c" : ""} />)}</span></td>
                        <td className={`hm3-hide${e?.outcome === "block" ? " bad" : ""}`} title={e?.reason ?? undefined}>{eventText(e)}</td>
                        <td className="hm3-hide">{a.owner?.name ?? "Unassigned"}</td>
                        <td className="r tnum">{ago(a.updatedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="hm3-card c12" aria-labelledby="hm3-in">
            <div className="hm3-ch"><div><h3 id="hm3-in">Get companies in</h3></div><Link href="/import" className="hm3-link">All ways in <ArrowRight size={13} aria-hidden /></Link></div>
            <div className="hm3-ways">
              {ways.map((w) => <Link key={w.href} href={w.href}><span className="ic"><w.icon size={17} aria-hidden /></span><span className="t"><b>{w.label}</b><small>{w.hint}</small></span><ArrowRight size={14} className="go" aria-hidden /></Link>)}
            </div>
          </section>
        </div>

        <footer className="hm3-foot"><span>{p.name} · ABM account intelligence</span><span>Every number is counted from recorded events.</span></footer>
      </div>
      <PeekPanel peek={peek} close={closeHref("/", keep)} />
      <ListKeys />
    </div>
  );
}
