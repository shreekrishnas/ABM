import Link from "next/link";
import { ChevronDown, Plus } from "lucide-react";
import { Sheet } from "@/components/v7-dialog";
import { STAGE_NAME, companyStage } from "@/lib/company-stage";
import { db } from "@/lib/db";
import { getMe } from "@/lib/me";
import { unscoped, withScope } from "@/lib/scope";
import { REGISTRY } from "@/lib/agent/registry";
import { SYSTEM_ACTOR, type AgentContext } from "@/lib/agent/types";
import { ago } from "@/components/ui";
import { Glide } from "@/components/kit/glide";
import { humanize } from "@/lib/labels";
import { VegaChat } from "./chat";
import { AutonomyCard, UndoButton } from "./autonomy";
import { RecommendedApprovals } from "./approvals";
import { loadVegaConversation } from "./actions";
import { ClientPick } from "./client-pick";

export const metadata = { title: "Vega" };
export const maxDuration = 120;

type Overview = { found: boolean; account?: { id: string; name: string; domain: string | null; tier: string | null; stage: string; fitScore: number | null; intentScore: number; priorityScore: number | null }; facts?: { id: string; topic: string; claim: string; label: string; url: string }[]; missingRoles?: string[]; buyingGroup?: { role: string; status: string; people: string[] }[] };

export default async function VegaPage({ searchParams }: { searchParams: Promise<{ c?: string; a?: string; conv?: string; t?: string }> }) {
  const sp = await searchParams;
  const me = await getMe();
  if (!me?.superAdmin) {
    return (
      <div className="page-enter jv-gate">
        <h1 className="page-title">Vega</h1>
        <p className="secondary">Vega is open to Super Admins for now. Switch to Super Admin mode from your account menu to use it.</p>
      </div>
    );
  }
  const clients = await db.client.findMany({ where: me.superAdminClients === null ? {} : { id: { in: me.superAdminClients } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  // Opened on a company (Ctrl/Cmd+J) without a client: use that company's client.
  const fromAccount = !sp.c && sp.a ? (await unscoped(() => db.account.findUnique({ where: { id: sp.a! }, select: { sellerId: true } })))?.sellerId : null;
  // Default to the client you're working in (the switcher), not the first client alphabetically.
  const { activeSellerId } = await import("@/lib/scope");
  const current = await activeSellerId().catch(() => null);
  const client = clients.find((c) => c.id === (sp.c ?? fromAccount ?? current)) ?? clients[0];
  if (!client) return <div className="page-enter"><h1 className="page-title">Vega</h1><p className="secondary">No client to work with yet.</p></div>;

  const scope = { ids: [client.id], active: client.id, choices: [], all: false };
  const DAY = 86_400_000;
  const since = new Date(Date.now() - DAY);
  const ctx: AgentContext = { sellerId: client.id, actor: SYSTEM_ACTOR, origin: "chat", maxLevel: 0 };
  const [steps, approvals, failedJobs, spend, convos, companies, overview, feed] = await withScope(scope, () =>
    Promise.all([
      db.pipelineEvent.count({ where: { createdAt: { gte: since }, account: { sellerId: client.id } } }),
      import("@/lib/decisions").then((d) => d.waitingForYou()).then((w) => w.total),
      db.backgroundJob.count({ where: { sellerId: client.id, status: "failed", createdAt: { gte: since } } }),
      import("@/lib/budget").then(({ monthSpendUsd }) => monthSpendUsd(client.id)).catch(() => 0),
      db.assistantConversation.findMany({ where: { userEmail: me.email, sellerId: client.id }, orderBy: { updatedAt: "desc" }, take: 12, select: { id: true, title: true, updatedAt: true } }),
      db.account.findMany({ where: { mergedIntoId: null }, orderBy: [{ priorityScore: { sort: "desc", nulls: "last" } }], take: 12, select: { id: true, name: true } }),
      sp.a ? (REGISTRY.account_overview.run({ accountId: sp.a }, ctx) as Promise<Overview>) : Promise.resolve(null),
      db.pipelineEvent.findMany({ where: { account: { sellerId: client.id } }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, step: true, outcome: true, createdAt: true, account: { select: { id: true, name: true } } } }),
    ]),
  );
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const [setting, acted, spentToday, doneToday] = await Promise.all([
    db.agentSetting.findUnique({ where: { sellerId: client.id } }),
    db.agentAction.findMany({ where: { sellerId: client.id, level: { gt: 0 } }, orderBy: { createdAt: "desc" }, take: 15, select: { id: true, tool: true, level: true, status: true, reason: true, reversible: true, undo: true, error: true, costUsd: true, createdAt: true, accountId: true } }),
    db.agentAction.aggregate({ where: { sellerId: client.id, level: { gt: 0 }, createdAt: { gte: dayStart } }, _sum: { costUsd: true } }),
    db.agentAction.count({ where: { sellerId: client.id, level: { gt: 0 }, status: "done", createdAt: { gte: dayStart } } }),
  ]);
  // The same status words as the Vega core on Home.
  const on = !!setting?.enabled && !setting?.paused;
  const status = !on ? "Standing by · not acting on its own yet" : doneToday ? `${doneToday} thing${doneToday === 1 ? "" : "s"} done today` : "Watching · nothing needed doing yet";
  const { recommendedApprovals } = await import("@/lib/agent/approvals");
  const { weakPoints } = await import("@/lib/outreach/weak-points");
  const recs = await withScope(scope, () => recommendedApprovals(15)).catch(() => []);
  // Each email's weakest point; undefined (no line) if the checks can't run, never "no weak points".
  const weak = await withScope(scope, () => weakPoints(recs.map((r) => r.draftId))).catch(() => null);
  const budget = (await db.client.findUnique({ where: { id: client.id }, select: { monthlyBudgetUsd: true } }))?.monthlyBudgetUsd ?? null;
  const history = sp.conv ? await loadVegaConversation(client.id, sp.conv) : null;
  const href = (q: Record<string, string | undefined>) => `/vega?${new URLSearchParams(Object.entries({ c: client.id, ...q }).filter(([, v]) => v) as [string, string][])}`;
  const acc = overview?.found ? overview.account! : null;
  // The stage in the one list of names (the overview tool's answer stays as it is).
  const accStage = acc ? await withScope(scope, () => db.account.findUnique({ where: { id: acc.id }, select: { stage: true, pipelineStage: true, outreachPausedUntil: true } })) : null;
  // The right rail: one tab at a time. A company picked for the chat opens its tab.
  const TABS = [["approvals", "Approvals"], ["company", "Company"], ["autonomy", "Autonomy"], ["activity", "Activity"]] as const;
  const tab = (TABS.map((t) => t[0]) as string[]).includes(sp.t ?? "") ? sp.t! : sp.a ? "company" : "approvals";

  return (
    <div className="page-enter jv">
      <header className="jv-head">
        <div className="jv-id">
          <p className="jv-kick">Assistant</p>
          <h1 className="page-title">Vega</h1>
          <p className="jv-status"><i className={`jv-dot ${on ? "ok" : "idle"}`} aria-hidden />{status} · looks things up; changes need your Confirm</p>
        </div>
        <ClientPick clients={clients} current={client.id} />
      </header>

      <section className="jv-brief" aria-label="Briefing">
        <Link prefetch={false} href="/pipeline" className="jv-stat"><b className="tnum">{steps}</b><span>pipeline steps in the last 24 hours</span></Link>
        <Link prefetch={false} href="/review" className="jv-stat"><b className="tnum">{approvals}</b><span>waiting for you</span></Link>
        <span className="jv-stat"><b className="tnum">{failedJobs}</b><span>background jobs failed today</span></span>
        <span className="jv-stat"><b className="tnum">${spend.toFixed(2)}</b><span>{budget ? `of $${budget} spent this month` : "spent this month (no cap)"}</span></span>
      </section>

      <div className="jv-grid jv2">
        <main className="jv-main">
          <VegaChat key={`${client.id}:${sp.conv ?? "new"}:${sp.a ?? ""}`} clientId={client.id} clientName={client.name} accountId={acc?.id ?? null} accountName={acc?.name ?? null} conversationId={sp.conv ?? null} initial={history ?? []} nav={<>
            {convos.length > 0 && (
              <Sheet title="Earlier conversations" label={`Earlier conversations (${convos.length})`} triggerClass="btn btn-secondary btn-sm jv-pillbtn" trigger={<>Earlier · {convos.length} <ChevronDown size={13} aria-hidden /></>}>
                {convos.map((c) => <Link key={c.id} prefetch={false} href={href({ conv: c.id, a: sp.a, t: sp.t })} aria-current={sp.conv === c.id ? "true" : undefined}><span>{c.title}<small>{sp.conv === c.id ? "Open now · " : ""}{ago(c.updatedAt)}</small></span></Link>)}
              </Sheet>
            )}
            <Link prefetch={false} href={href({ a: sp.a, t: sp.t })} className="btn btn-secondary btn-sm jv-pillbtn" aria-current={!sp.conv ? "true" : undefined}><Plus size={13} aria-hidden /> New</Link>
          </>} />
        </main>

        <aside className="jv-ctx" aria-label="Approvals, company, autonomy and activity">
          <nav className="pf-views jv2-tabs" aria-label="Side panel">
            {TABS.map(([k, l]) => <Link key={k} prefetch={false} scroll={false} href={href({ a: sp.a, conv: sp.conv, t: k })} className={tab === k ? "on" : undefined} aria-current={tab === k ? "page" : undefined}>{l}{k === "approvals" && recs.length ? <span className="tnum">{recs.length}</span> : null}</Link>)}
            <Glide />
          </nav>
          {tab === "approvals" && (
  <RecommendedApprovals clientId={client.id} items={recs.map((r) => ({ draftId: r.draftId, reviewId: r.reviewId, person: r.person, company: r.company, subject: r.subject, weak: weak?.get(r.draftId)?.point, waitingDays: r.waitingDays }))} />
          )}
          {tab === "company" && (
          <div className="jv-card">
            <div className="jv-card-h"><h2>Company in focus</h2>{acc && <Link prefetch={false} href={href({ conv: sp.conv })} className="ws-link">Clear</Link>}</div>
            {!acc ? (
              <>
                <p className="muted text-xs">Pick a company to ask about it. Top priority first:</p>
                <ul className="jv-list">{companies.map((c) => <li key={c.id}><Link prefetch={false} href={href({ a: c.id, conv: sp.conv, t: "company" })}>{c.name}</Link></li>)}</ul>
              </>
            ) : (
              <div className="jv-acc">
                <Link href={`/accounts/${acc.id}`} className="jv-acc-name">{acc.name}</Link>
                <div className="muted text-xs">{acc.domain ?? "no website"} · {accStage ? STAGE_NAME[companyStage(accStage)] : humanize(acc.stage)}{acc.tier ? ` · ${acc.tier}` : ""}</div>
                <div className="jv-scores">
                  <span><b className="tnum">{acc.priorityScore ?? "—"}</b>Priority</span>
                  <span><b className="tnum">{acc.fitScore ?? "—"}</b>Fit</span>
                  <span><b className="tnum">{Math.round(acc.intentScore)}</b>Intent</span>
                </div>
                {overview?.missingRoles && overview.missingRoles.length > 0 && <p className="jv-gap">Missing roles: {overview.missingRoles.join(", ")}</p>}
                <h3>Facts</h3>
                <ul className="jv-facts">{(overview?.facts ?? []).slice(0, 8).map((f) => <li key={f.id}><span className={`jv-lbl ${f.label}`}>{f.label}</span><a href={f.url} target="_blank" rel="noreferrer">{f.claim}</a></li>)}</ul>
                {(overview?.facts ?? []).length === 0 && <p className="muted text-xs">No research facts yet.</p>}
              </div>
            )}
          </div>
          )}
          {tab === "autonomy" && (
  <AutonomyCard clientId={client.id} setting={{ enabled: setting?.enabled ?? false, paused: setting?.paused ?? false, allowedTools: Array.isArray(setting?.allowedTools) ? (setting.allowedTools as string[]) : [], dailyCapUsd: setting?.dailyCapUsd ?? 3, spentTodayUsd: spentToday._sum.costUsd ?? 0 }} />
          )}
          {tab === "activity" && (<>
          <div className="jv-card">
            <div className="jv-card-h"><h2>What Vega did</h2></div>
            {acted.length === 0 ? <p className="muted text-xs">Nothing yet. Switch it on above, or press Run now.</p> : (
              <ul className="jv-feed">{acted.map((x) => (
                <li key={x.id} className={x.status === "failed" ? "bad" : x.status === "undone" ? "undone" : undefined}>
                  <span><b>{humanize(x.tool.replace("undo:", "undo "))}</b>{x.level === 2 && <span className="jv-lv">reacted · told you</span>}{x.accountId && <> · <Link prefetch={false} href={href({ a: x.accountId, conv: sp.conv })}>open</Link></>}</span>
                  <span>{x.reason}</span>
                  <small>{x.status === "done" ? "Done" : humanize(x.status)}{x.costUsd ? ` · $${x.costUsd.toFixed(2)}` : ""} · {ago(x.createdAt)}{x.error ? ` · ${x.error}` : ""}</small>
                  {x.status === "done" && x.reversible && x.undo != null && <UndoButton clientId={client.id} actionId={x.id} />}
                  {x.status === "done" && !x.reversible && <small className="muted">Cannot be undone</small>}
                </li>
              ))}</ul>
            )}
          </div>
          <div className="jv-card">
            <div className="jv-card-h"><h2>Pipeline activity</h2></div>
            <ul className="jv-feed">{feed.map((e) => (
              <li key={e.id} className={e.outcome === "block" || e.outcome === "error" ? "bad" : undefined}>
                <span>{humanize(e.step.replaceAll(".", " · "))}{e.account && <> · <Link prefetch={false} href={href({ a: e.account.id, conv: sp.conv })}>{e.account.name}</Link></>}</span>
                <small>{humanize(e.outcome)} · {ago(e.createdAt)}</small>
              </li>
            ))}</ul>
          </div>
          </>)}
        </aside>
      </div>
    </div>
  );
}
