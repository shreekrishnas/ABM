import { humanize } from "@/lib/labels";
import { COMPANY_STAGES, STAGE_NAME, stageWhere, type CompanyStage } from "@/lib/company-stage";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, BriefcaseBusiness, Building2, CalendarDays, ChevronRight, ClipboardCheck, Flag, Globe, Mail, MessageSquareReply, ScanSearch, Search, Shapes, Sunrise, Upload, UserCheck } from "lucide-react";
import { db } from "@/lib/db";
import { SESSION_COOKIE, authSecret, verify, type Session } from "@/lib/auth";
import { getMe } from "@/lib/me";
import { GetStarted } from "@/components/home/get-started";
import { TourWelcome } from "@/components/tour/welcome";
import type { GsKey } from "@/lib/gs-keys";
import { ensureSellerPacks } from "@/lib/seller";
import { activeSeller } from "@/lib/scope";
import { ago } from "@/components/ui";
import { commandCenter, companyFlow } from "@/lib/command-center";
import { ExportView } from "@/components/home/workspace";
import { VegaOrb } from "@/components/home/vega-orb";
import { openDecisions } from "@/lib/decisions";
import { NotificationBell } from "@/components/shell/NotificationBell";
import { JobsIndicator } from "@/components/shell/JobsIndicator";
import { change, daily } from "@/components/viz/cards";
import { type FlowStep } from "@/components/home/hm3";
import { ActivityBars, AskVega, FlowCurve, LinkSelect } from "@/components/home/hm7";
import { PeekPanel, closeHref, peekHref } from "@/components/peek/panel";
import { ListKeys } from "@/components/peek/list-keys";
import { showExtras } from "@/lib/extras";

// The root page shares the root layout's segment, so the "· ABM Intelligence" template doesn't reach it.
export const metadata = { title: { absolute: "Home · ABM Intelligence" } };

// Home (v7, ABM-v7-Full.html; docs/design/UI_PATTERNS.md "Home"). Top to bottom: the welcome band,
// four key numbers, company flow beside "Needs attention", "Waiting for you" beside "Start here",
// activity beside companies by stage, research by week, recently updated companies, ways in.
// Every number is counted from recorded states and events; nothing is estimated.

const DAY = 86_400_000;
type Status = "Researching" | "Awaiting approval" | "Draft ready" | "Researched" | "New";
function greeting(d: Date) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata" }).format(d));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function Home({ searchParams }: { searchParams: Promise<{ range?: string; ev?: string; peek?: string; gs?: string }> }) {
  await ensureSellerPacks();
  const p = await activeSeller();
  const { range = "week", ev, peek, gs } = await searchParams;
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
  // Emails written and waiting for a person's approval (the welcome line names them).
  const emailsP = db.draft.count({ where: { status: "pending_review" } }).catch(() => 0);
  const meP = getMe();
  const extrasP = showExtras();
  // Awaited further down; a failure surfaces there, not as an unhandled rejection.
  for (const q of [ccP, actP, datesP, baseP, centerP, emailsP, meP, extrasP]) q.catch(() => {});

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

  const [companies, byStage, recent] = await baseP;
  const stages = byStage.map((b) => ({ key: b.key, label: STAGE_NAME[b.key], n: b.n })).filter((x) => x.n > 0);
  const stageTotal = Math.max(1, sum(stages.map((x) => x.n)));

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
  const emailsWaiting = await emailsP;

  // Today's recommendations for the client in view (built by the morning run).
  const recommended = await (async () => {
    const { activeSellerId } = await import("@/lib/scope");
    const { istDate } = await import("@/lib/discover/recommend");
    const row = await db.dailyRecommendation.findUnique({ where: { sellerId_date: { sellerId: await activeSellerId(), date: istDate(now) } }, select: { items: true } }).catch(() => null);
    return ((row?.items ?? []) as { decided?: string }[]).filter((i) => !i.decided).length;
  })();
  const importedWeek = acc60.filter((a) => a.createdAt.getTime() >= now.getTime() - 7 * DAY).length;

  // Get started: the same four steps for everyone in the account (lib/get-started).
  const getStarted = await (async () => {
    const { prefsFor } = await import("@/lib/prefs");
    const { activeSellerId } = await import("@/lib/scope");
    const { getStartedState } = await import("@/lib/get-started");
    const cid = await activeSellerId();
    const st = await getStartedState({ clientId: cid, me: me ? { id: me.id, email: me.email } : null, prefs: await prefsFor(me?.email), opened: gs === "open" });
    if (!st.show && !st.welcome) return null;
    const clientName = (await db.client.findUnique({ where: { id: cid }, select: { name: true } }).catch(() => null))?.name ?? p.name;
    if (!st.show) {
      const done = Object.fromEntries(st.steps.map((s) => [s.key, s.done])) as Record<GsKey, boolean>;
      return <TourWelcome clientId={cid} facts={{ name: clientName, done, companies: st.facts.companies, researched: st.facts.researched, approved: st.facts.emailsApproved, waiting: st.facts.emailsWaiting }} />;
    }
    return <GetStarted clientId={cid} clientName={clientName} steps={st.steps} left={st.left} allDone={st.allDone} isNew={st.isNew} notice={st.notice} settingsHref={me?.canSuperAdmin ? `/team/client/${cid}` : null} counts={{ companies: st.facts.companies, researched: st.facts.researched, approved: st.facts.emailsApproved, waiting: st.facts.emailsWaiting }} welcome={st.welcome} />;
  })().catch(() => null);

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

  const rangeHref = (r: string) => { const q = new URLSearchParams(Object.entries({ range: r === "week" ? undefined : r, ev }).filter(([, v]) => v) as [string, string][]); return q.size ? `/?${q}` : "/"; };
  const evHref = (e?: string) => { const q = new URLSearchParams(Object.entries({ range: keep.range, ev: e }).filter(([, v]) => v) as [string, string][]); return q.size ? `/?${q}` : "/"; };
  const ways = [
    { href: "/import/upload", icon: Upload, tone: "", label: "Upload a CSV", hint: "Map columns, preview and import" },
    { href: "/import/describe", icon: Search, tone: "c1", label: "Describe companies", hint: "Find companies by description" },
    ...(extras ? [{ href: "/import/lookalikes", icon: Shapes, tone: "c2", label: "Find lookalikes", hint: "Start with a website" }] : []),
    { href: "/import/apollo", icon: Globe, tone: "c3", label: "Website visitors", hint: "See who visited your website" },
  ];

  // Start here: the step most companies don't get past, as a ring (moved on / reached the step before).
  const ring = gap > 0 && reachedN[gap - 1] ? { label: flow.steps[gap].label, of: reachedN[gap - 1], moved: reachedN[gap], pct: Math.round((reachedN[gap] / reachedN[gap - 1]) * 100) } : null;
  const startRows: { icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>; tone: string; title: string; sub: string; href: string }[] = [];
  if (gap > 0 && stuck > 0) startRows.push({ icon: Flag, tone: "", title: `${stuck} awaiting ${lower(flow.steps[gap].label)}`, sub: "Largest drop in the pipeline", href: `/accounts?flow=${flow.steps[gap - 1].key}` });
  if (waiting > 0) startRows.push({ icon: ClipboardCheck, tone: "c1", title: `${waiting} approval${waiting === 1 ? "" : "s"}`, sub: ages.old ? `${ages.old} waited more than 3 days` : waitingSplit || "Approvals and decisions", href: "/review" });
  if (recommended) startRows.push({ icon: Sunrise, tone: "c2", title: `${recommended} recommendation${recommended === 1 ? "" : "s"}`, sub: "From the morning run", href: "/discover#recommended" });
  else if (tiles.research.pct && tiles.research.pct > 0) startRows.push({ icon: ScanSearch, tone: "c2", title: `Research up ${Math.round(tiles.research.pct)}%`, sub: `${tiles.research.total} brief${tiles.research.total === 1 ? "" : "s"} in the last 14 days`, href: "/accounts?flow=researched" });
  else if (importedWeek) startRows.push({ icon: Building2, tone: "c2", title: `${importedWeek} compan${importedWeek === 1 ? "y" : "ies"} imported`, sub: "In the last 7 days", href: "/accounts" });

  const attentionIcon = (tone: string) => (tone === "risk" ? Flag : tone === "warn" ? MessageSquareReply : Mail);
  const attentionTone = (tone: string) => (tone === "risk" ? "" : tone === "warn" ? "c2" : "c1");
  const stageTones: Record<CompanyStage, string> = {
    new: "var(--text)", qualified: "var(--warm-chip-ink)", researched: "var(--art-4)", ready: "var(--olive)", contacted: "var(--jade)",
    engaged: "var(--rose)", sales_ready: "var(--olive-ink)", opportunity: "var(--jade-3)", customer: "var(--mint)",
    paused: "var(--art-3)", watching: "var(--border-warm)", ruled_out: "var(--faint)",
  };
  let acc = 0;
  const donut = stages.map((x) => { const a = acc; acc += (x.n / stageTotal) * 100; return `${stageTones[x.key]} ${a}% ${Math.max(a, acc - 0.45)}%, var(--canvas) ${Math.max(a, acc - 0.45)}% ${acc}%`; }).join(", ");
  const weekTop = Math.max(1, ...weeks.map((w) => w.n));
  const rangeOptions = [["today", "Today"], ["week", "7 days"], ["all", "All time"]].map(([k, l]) => ({ value: k, label: l, href: rangeHref(k) }));
  const showOptions = [{ value: "all", label: "All", href: evHref() }, { value: "stopped", label: "Stopped", href: evHref("stopped") }];
  const changeText = (pct: number | null) => (pct === null || pct === 0 ? null : <em className={pct > 0 ? "up" : "dn"}>{pct > 0 ? "↑" : "↓"} {Math.abs(Math.round(pct))}%</em>);
  const metric = (href: string, Icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>, label: string, n: number | string, note: string, pct: number | null) => (
    <Link href={href} className="h7-metric"><span className="h7-flex"><Icon size={17} aria-hidden />{label}</span><strong className="tnum">{n}</strong><small>{note} {changeText(pct)}</small></Link>
  );

  return (
    <div className="h7">
      <section className="h7-welcome">
        <svg className="h7-art" viewBox="0 0 560 280" preserveAspectRatio="xMidYMid slice" aria-hidden>
          <defs>
            <pattern id="h7-grain" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".45" className="g" /></pattern>
            <linearGradient id="h7-shade" x1="0" y1="0" x2="1" y2="1"><stop className="s0" /><stop offset="1" className="s1" /></linearGradient>
          </defs>
          <g className="h7-drift">
            <path d="M235 -60 C 100 38 150 134 330 136 S 565 215 405 345" className="r1" />
            <path d="M345 -60 C 210 38 260 134 440 136 S 675 215 515 345" className="r2" />
            <path d="M435 -60 C 300 38 350 134 530 136 S 765 215 605 345" stroke="url(#h7-shade)" className="r3" />
            <g className="fine">{Array.from({ length: 13 }, (_, i) => <path key={i} d={`M${190 + i * 9} -50 C ${55 + i * 9} 38 ${105 + i * 9} 134 ${285 + i * 9} 136 S ${520 + i * 9} 215 ${360 + i * 9} 345`} />)}</g>
            <path d="M390 -60 C255 38 305 134 485 136 S720 215 560 345" className="r4" />
          </g>
          <rect width="560" height="280" fill="url(#h7-grain)" opacity=".55" />
        </svg>
        <div className="h7-tools"><JobsIndicator /><NotificationBell /></div>
        <div className="h7-wrap">
          <div className="h7-eyebrow"><CalendarDays size={16} aria-hidden />{dateLine}</div>
          <h1>{greeting(now)}{userName ? <>, <em>{userName}</em></> : ""}</h1>
          <p>{waiting ? <>{waiting} item{waiting === 1 ? " needs" : "s need"} your review{emailsWaiting ? `, including ${emailsWaiting} email${emailsWaiting === 1 ? "" : "s"} ready to send` : ""}.</> : "Nothing needs your review right now."} <span className="h7-live"><i aria-hidden />Checked {ago(cc.freshAt)}</span></p>
          <div className="h7-flex h7-cta">
            <Link href="/review" className="btn btn-primary h7-pill">Review approvals <ArrowRight size={16} aria-hidden /></Link>
            {vega && <><AskVega /><span className="h7-orb"><VegaOrb clientId={vega.cid} clientName={vega.name} doneToday={vega.doneToday} waiting={waiting} actions={vega.actions} on={vega.on} recs={vega.recs} emails={vega.emails} /></span></>}
          </div>
        </div>
      </section>

      <div className="h7-wrap h7-page">
        {getStarted}

        <section className="h7-metrics" aria-label="Key numbers" id="dashboard">
          {metric("/review", ClipboardCheck, "Waiting for you", waiting, `${tiles.decisions.total} opened in 14 days`, tiles.decisions.pct)}
          {metric("/accounts?flow=qualified", Building2, "Qualified accounts", nQualified, `${tiles.qualified.total} passed fit in 14 days`, tiles.qualified.pct)}
          {metric("/accounts?flow=researched", ScanSearch, "Research complete", nResearched, `${tiles.research.total} brief${tiles.research.total === 1 ? "" : "s"} in 14 days`, tiles.research.pct)}
          {metric(opps?.href || "/crm/opportunities", BriefcaseBusiness, "Open deals", opps?.value ?? 0, `${tiles.opps.total} created in 14 days`, tiles.opps.pct)}
        </section>

        <div className="h7-split h7-opening">
          {nImported ? <FlowCurve steps={flowSteps} worst={gap} /> : (
            <section className="h7-flow"><div className="h7-between"><h2>Company flow</h2><Link href="/accounts" className="h7-link">All companies <ArrowRight size={15} aria-hidden /></Link></div><p className="h7-sub">No companies yet. <Link href="/import" className="h7-link">Import companies</Link> to see where they stop.</p></section>
          )}
          <aside className="h7-side" aria-labelledby="h7-att">
            <div className="h7-between"><h2 id="h7-att">Needs attention</h2>{cc.attention.length > 0 && <Link href="/review" className="h7-link">All {cc.attention.length} <ArrowRight size={15} aria-hidden /></Link>}</div>
            <p className="h7-sub">{cc.attention.length ? "Start with these accounts." : `All clear · checked ${ago(cc.freshAt)}.`}</p>
            {cc.attention.slice(0, 3).map((a, i) => { const I = attentionIcon(a.tone); return <Link key={i} href={a.href} className="h7-row"><span className={`h7-icon ${attentionTone(a.tone)}`}><I size={17} aria-hidden /></span><span className="t"><b>{a.title}</b><small>{a.detail}</small></span><ChevronRight size={16} aria-hidden /></Link>; })}
            <Link href="/review" className="h7-link h7-after">Review queue <ArrowRight size={15} aria-hidden /></Link>
          </aside>
        </div>

        <section className="h7-split h7-ruled">
          <div aria-labelledby="h7-wait">
            <div className="h7-between"><h2 id="h7-wait">Waiting for you</h2><Link href="/review" className="h7-link">Review all {waiting} <ArrowRight size={15} aria-hidden /></Link></div>
            <p className="h7-sub">Today {ages.today} &nbsp;·&nbsp; 1–3 days {ages.few} &nbsp;·&nbsp; Older {ages.old}</p>
            {queue.length ? queue.map((d) => {
              const I = d.kind === "approval" ? Mail : /person|identity|contact/i.test(d.label) ? UserCheck : Flag;
              const days = (now.getTime() - d.createdAt.getTime()) / DAY;
              return <Link key={d.id} href={peekTo("d", d.id)} scroll={false} className="h7-row h7-q"><span className={`h7-icon ${d.kind === "approval" ? "c1" : ""}`}><I size={17} aria-hidden /></span><span className="t"><b>{d.title}</b><small>{[d.label, d.description].filter(Boolean).join(" · ")}</small></span><span className={`h7-age${days >= 3 ? " old" : ""}`}>{ago(d.createdAt)}</span><ChevronRight size={16} aria-hidden /></Link>;
            }) : <p className="h7-empty">Nothing is waiting for you.</p>}
            <Link href="/review" className="h7-link h7-after">Approvals · Oldest first <ArrowRight size={15} aria-hidden /></Link>
          </div>
          <aside className="h7-side" aria-labelledby="h7-start">
            <h2 id="h7-start">Start here</h2>
            {ring && <div className="h7-focus"><div className="h7-radial" style={{ background: `conic-gradient(var(--jade) 0% ${ring.pct}%, var(--sand-3) ${ring.pct}% 100%)` }}><b className="tnum">{ring.pct}%</b></div><div><b>{ring.label}</b><p>{ring.moved} of {ring.of} advanced</p></div></div>}
            {startRows.map((r, i) => <Link key={i} href={r.href} className="h7-row"><span className={`h7-icon ${r.tone}`}><r.icon size={17} aria-hidden /></span><span className="t"><b>{r.title}</b><small>{r.sub}</small></span><ChevronRight size={16} aria-hidden /></Link>)}
            {!ring && !startRows.length && <p className="h7-empty">Nothing needs you right now.</p>}
            <ExportView rows={exportRows} className="h7-link h7-after" />
          </aside>
        </section>

        <section className="h7-split h7-ruled">
          <div aria-labelledby="h7-act">
            <div className="h7-between"><h2 id="h7-act">Activity</h2><span className="h7-note">Last 30 days</span></div>
            <ActivityBars added={added30} sent={sent30} from={actLabels[0]} to={actLabels[actLabels.length - 1]} pct={{ a: actTotals.addedPct, s: actTotals.sentPct }} />
          </div>
          <aside className="h7-side" aria-labelledby="h7-stage">
            <h2 id="h7-stage">Companies by stage</h2>
            {stages.length ? (
              <div className="h7-stages">
                <div className="h7-donut" role="img" aria-label={`${companies} companies by stage`} style={{ background: `conic-gradient(${donut})` }}><div><span className="tnum">{companies}</span><small>compan{companies === 1 ? "y" : "ies"}</small></div></div>
                <div>{stages.map((x) => <Link key={x.key} href={`/accounts?stage=${x.key}`} className="h7-key"><i style={{ background: stageTones[x.key] }} /><span>{x.label}</span><b className="tnum">{x.n}</b><small className="tnum">{Math.round((x.n / stageTotal) * 100)}%</small></Link>)}</div>
              </div>
            ) : <p className="h7-empty">No companies yet.</p>}
          </aside>
        </section>

        <section className="h7-ruled" aria-labelledby="h7-wk">
          <div className="h7-between"><h2 id="h7-wk">Research finished by week</h2><span className="h7-note">6-week average · {weekAvg < 10 ? weekAvg.toFixed(1).replace(/\.0$/, "") : Math.round(weekAvg)}</span></div>
          <div className="h7-weeks">{weeks.map((w, i) => <div key={i} className={i === 5 ? "cur" : undefined}><b className="tnum">{w.n}</b><span className="h7-track"><i style={{ width: `${(w.n / weekTop) * 100}%` }} /></span><small>{w.label}</small></div>)}</div>
        </section>

        <section className="h7-ruled" aria-labelledby="h7-rec">
          <div className="h7-between"><h2 id="h7-rec">Recently updated companies</h2><div className="h7-flex"><LinkSelect label="Period" value={range} options={rangeOptions} /><LinkSelect label="Show" value={ev === "stopped" ? "stopped" : "all"} options={showOptions} /></div></div>
          <div className="h7-tw">
            <table className="h7-tbl">
              <thead><tr><th>Company</th><th>Tier · Status</th><th className="h7-hide">Journey</th><th>Last event</th><th className="h7-hide">Owner</th><th className="r">Updated</th></tr></thead>
              <tbody>
                {rows.length === 0 ? <tr><td colSpan={6} className="h7-empty">{companies ? "No matching companies in this period." : <>No companies yet. <Link href="/import" className="h7-link">Import companies</Link> to get started.</>}</td></tr> : rows.map(({ a, e }) => {
                  const st = statusOf(a);
                  const r = reachedOf.get(a.id) ?? -1;
                  return (
                    <tr key={a.id} data-row-select={peekTo("a", a.id)} data-row-open={`/accounts/${a.id}`} className={peek === `a_${a.id}` ? "is-on" : undefined} data-selected={peek === `a_${a.id}` ? "" : undefined}>
                      <td><Link href={peekTo("a", a.id)} scroll={false} className="h7-co"><b>{a.name}</b></Link></td>
                      <td>{a.tier ?? "—"} · {st}</td>
                      <td className="h7-hide">{r >= 0 ? flow.steps[r]?.label : "Not started"}</td>
                      <td title={e?.reason ?? undefined}>{eventText(e)}</td>
                      <td className="h7-hide">{a.owner?.name ?? "Unassigned"}</td>
                      <td className="r tnum">{ago(a.updatedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="h7-ruled" aria-labelledby="h7-in">
          <div className="h7-between"><h2 id="h7-in">Get companies in</h2><Link href="/import" className="h7-link">All ways in <ArrowRight size={15} aria-hidden /></Link></div>
          <div className="h7-ways">
            {ways.map((w) => <Link key={w.href} href={w.href} className="h7-row"><span className={`h7-icon ${w.tone}`}><w.icon size={17} aria-hidden /></span><span className="t"><b>{w.label}</b><small>{w.hint}</small></span><ChevronRight size={16} aria-hidden /></Link>)}
          </div>
        </section>

        <footer className="h7-foot"><span>{p.name}</span><span aria-hidden>/</span><span>{dateLine}</span></footer>
      </div>
      <PeekPanel peek={peek} close={closeHref("/", keep)} />
      <ListKeys />
    </div>
  );
}
