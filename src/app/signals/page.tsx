import { humanize } from "@/lib/labels";
import Link from "next/link";
import { SignalType } from "@prisma/client";
import { ListTodo, Plus } from "lucide-react";
import { AddTaskButton } from "@/components/shell/QuickTask";
import { db } from "@/lib/db";
import { CONFIG } from "@/lib/config";
import { ActionForm, Modal, SubmitButton } from "@/components/client";
import { StageBadge, ago } from "@/components/ui";
import { EmptyNote, Page, PageHead, PickMenu, Toolbar, ViewTabs } from "@/components/layout/frame";
import { QuickSelect, SearchField } from "@/components/layout/client";
import { peopleInView } from "@/lib/people";
import { defaultMine, whoAmIHere } from "@/lib/my-role";
import type { Prisma } from "@prisma/client";
import { recordSignalAction } from "../actions";
import { ListKeys } from "@/components/peek/list-keys";
import { PeekPanel, peekHref } from "@/components/peek/panel";
import { industryLabel } from "@/lib/plain-text";

export const metadata = { title: "Signals" };

/** "pricing_visit" → "Pricing page"; anything else in plain words. */
const WORD: Record<string, string> = { site_visit: "Site visit", pricing_visit: "Pricing page", demo_visit: "Demo page", email_open: "Email open", email_click: "Email click", email_reply: "Email reply", intent_surge: "Intent surge", job_change: "Job change" };
function signalWord(type: string) {
  return WORD[type] ?? humanize(type).replace(/^./, (c) => c.toUpperCase());
}

type Sig = { id: string; accountId: string; account: { name: string; stage: string; pipelineStage: number; outreachPausedUntil: Date | null; owner: { name: string } | null }; contact: { id: string; fullName: string } | null; type: string; detail: string | null; points: number; occurredAt: Date; anonymous: boolean };

/**
 * The 50 most active companies in the window (ranked in the database), with their signals.
 * Only those companies' rows are read, not every signal in the window.
 */
async function recentForTopCompanies(since: Date, scope: Prisma.SignalWhereInput) {
  const top = await db.signal.groupBy({ by: ["accountId"], where: { ...scope, occurredAt: { gte: since } }, _sum: { points: true }, orderBy: { _sum: { points: "desc" } }, take: 50 });
  if (!top.length) return [];
  return db.signal.findMany({ where: { occurredAt: { gte: since }, accountId: { in: top.map((t) => t.accountId) } }, orderBy: { occurredAt: "desc" }, take: 1500, include: { account: { include: { owner: { select: { name: true } } } }, contact: true } });
}

/** One entry per company: total points, kinds of activity, who, and the signals themselves. */
function groupByCompany(signals: Sig[]) {
  const by = new Map<string, { accountId: string; name: string; stage: string; pipelineStage: number; outreachPausedUntil: Date | null; owner: string | null; points: number; last: Date; anonymous: number; people: string[]; kinds: Map<string, number>; items: Sig[] }>();
  for (const s of signals) {
    const g = by.get(s.accountId) ?? { accountId: s.accountId, name: s.account.name, stage: s.account.stage, pipelineStage: s.account.pipelineStage, outreachPausedUntil: s.account.outreachPausedUntil, owner: s.account.owner?.name ?? null, points: 0, last: s.occurredAt, anonymous: 0, people: [] as string[], kinds: new Map<string, number>(), items: [] as Sig[] };
    g.points += s.points;
    if (s.occurredAt > g.last) g.last = s.occurredAt;
    if (s.anonymous || !s.contact) g.anonymous++;
    else if (!g.people.includes(s.contact.fullName)) g.people.push(s.contact.fullName);
    g.kinds.set(s.type, (g.kinds.get(s.type) ?? 0) + 1);
    g.items.push(s);
    by.set(s.accountId, g);
  }
  return [...by.values()].map((g) => ({ ...g, kinds: [...g.kinds].sort((a, b) => b[1] - a[1]) })).sort((a, b) => b.points - a.points);
}

type SP = { peek?: string; view?: string; type?: string; owner?: string; q?: string };

/** Signals (docs/design/redesign/02-accounts.md §6): who is active now, and why it matters. */
export default async function SignalsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { peek, type } = sp;
  const view = sp.view === "all" ? "all" : sp.view === "surging" ? "surging" : "company";
  const sigType = (Object.values(SignalType) as string[]).includes(type ?? "") ? (type as SignalType) : undefined;
  const here = await whoAmIHere();
  // Reps start on their own companies ("Mine"); "any" in the address means everyone's.
  const owner = sp.owner === "any" ? undefined : sp.owner ?? (defaultMine(here) ? here.id ?? undefined : undefined);
  const acct: Prisma.AccountWhereInput = owner === "none" ? { ownerId: null } : owner ? { ownerId: owner } : {};
  const scope: Prisma.SignalWhereInput = owner ? { account: acct } : {};
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [signals, byType, anon, accounts, surging, companies, owners] = await Promise.all([
    view === "all"
      ? db.signal.findMany({ where: { ...scope, ...(sigType ? { type: sigType } : {}) }, orderBy: { occurredAt: "desc" }, take: 100, include: { account: { include: { owner: { select: { name: true } } } }, contact: true } })
      : view === "company" ? recentForTopCompanies(since, scope) : Promise.resolve([]),
    db.signal.groupBy({ by: ["type"], where: { ...scope, occurredAt: { gte: since } }, _count: true, _sum: { points: true } }),
    db.signal.count({ where: { ...scope, anonymous: true, occurredAt: { gte: since } } }),
    db.account.findMany({ where: { mergedIntoId: null, stage: { notIn: ["DISQUALIFIED"] } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.account.findMany({ where: { ...acct, mergedIntoId: null, intentScore: { gte: CONFIG.intent.surgeThreshold } }, orderBy: { intentScore: "desc" }, take: 100, include: { owner: { select: { name: true } } } }),
    db.signal.groupBy({ by: ["accountId"], where: { ...scope, occurredAt: { gte: since } } }),
    peopleInView(),
  ]);
  const total = byType.reduce((a, t) => a + t._count, 0);
  const pricing = byType.find((t) => t.type === "pricing_visit")?._count ?? 0;
  const href = (patch: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, peek: undefined, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/signals${p.size ? `?${p}` : ""}`;
  };
  const keep = { view: sp.view, type, owner: sp.owner, q: sp.q };
  // Search: a company, a person or a kind of signal ("pricing", "reply").
  const q = sp.q?.trim().toLowerCase() ?? "";
  const hit = (...xs: (string | null | undefined)[]) => !q || xs.some((x) => x?.toLowerCase().includes(q));
  const grouped = view === "company" ? groupByCompany(signals).filter((g) => hit(g.name, g.owner, ...g.people, ...g.kinds.map(([k]) => signalWord(k)))) : [];
  const listed = view === "all" ? signals.filter((x) => hit(x.account.name, x.contact?.fullName, signalWord(x.type), x.detail)) : [];
  const surged = surging.filter((a) => hit(a.name, a.owner?.name, a.industry));
  const shown = view === "company" ? grouped.length : view === "all" ? listed.length : surged.length;
  const narrowed = Boolean(q || sigType || (sp.owner && sp.owner !== "any"));
  const meId = here.id;

  return (
    <Page className="sg-page">
      <ListKeys />
      <PeekPanel peek={peek} close={href({})} />
      <PageHead
        eyebrow="Accounts"
        title="Signals"
        sub={<span className="pp-line tnum"><b>{total}</b> in 30 days · <b>{anon}</b> anonymous · <b>{pricing}</b> pricing-page visit{pricing === 1 ? "" : "s"} · <b>{surging.length}</b> surging</span>}
        actions={
          <Modal trigger={<><Plus size={15} /> Record a signal</>} title="Record a signal" eyebrow="The tracking script and intent provider post here automatically" triggerClass="btn btn-secondary">
            <ActionForm action={recordSignalAction} className="grid gap-3">
              <div><label className="field-label" htmlFor="sa">Account</label>
                <select id="sa" name="accountId" className="glass-select" required defaultValue=""><option value="" disabled>Choose an account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
              </div>
              <div><label className="field-label" htmlFor="st">Type</label>
                <select id="st" name="type" className="glass-select" defaultValue="site_visit">{Object.entries(CONFIG.engagement.points).map(([k, p]) => <option key={k} value={k}>{signalWord(k)} (+{p})</option>)}</select>
              </div>
              <div><label className="field-label" htmlFor="sd">Detail</label><input id="sd" name="detail" className="glass-input" placeholder="/pricing, webinar name…" /></div>
              <div className="flex justify-end"><SubmitButton>Record</SubmitButton></div>
            </ActionForm>
          </Modal>
        }
      />
      <Toolbar sticky={false} views={
        <ViewTabs label="Signals" items={[
          { key: "company", label: "By company", n: companies.length, href: href({ view: undefined, type: undefined }), on: view === "company" },
          { key: "all", label: "All signals", n: total, href: href({ view: "all" }), on: view === "all" },
          { key: "surging", label: "Intent surging", n: surging.length, href: href({ view: "surging", type: undefined }), on: view === "surging", title: `Intent of ${CONFIG.intent.surgeThreshold} or more; watched accounts with a surge are re-researched early` },
        ]} />
      }>
        {view === "all" && (
          <PickMenu label="Type" current={sigType ? signalWord(sigType) : "All types"} on={!!sigType}>
            <Link href={href({ type: undefined })} aria-current={!sigType ? "true" : undefined}>All types <span className="tnum">{total}</span></Link>
            {[...byType].sort((x, y) => y._count - x._count).map((t) => <Link key={t.type} href={href({ type: t.type })} aria-current={sigType === t.type ? "true" : undefined}>{signalWord(t.type)} <span className="tnum">{t._count}</span></Link>)}
          </PickMenu>
        )}
        <QuickSelect f={{ key: "owner", label: "Owner", any: "Anyone", options: [...(meId ? [{ value: meId, label: "Mine" }] : []), { value: "none", label: "No owner" }, ...owners.filter((u) => u.id !== meId).map((u) => ({ value: u.id, label: u.name }))] }} value={sp.owner ?? owner ?? ""} anyValue={defaultMine(here) ? "any" : ""} />
      </Toolbar>
      <p className="ho-how">Intent, website visits, job changes and engagement feed one account-level score. Anonymous activity counts at half weight; signals fade with a {CONFIG.engagement.halfLifeDays}-day half-life; sales-ready at {CONFIG.engagement.stages.MQA} points.</p>
      <div className="pf-bar2 sg7-bar">
        <SearchField placeholder="Search companies or signals" />
        <span className="pf-bar2-r">
          <span className="pf-count tnum">{shown} shown</span>
          {narrowed && <Link href={view === "company" ? "/signals" : `/signals?view=${view}`} className="co7-reset">Reset</Link>}
        </span>
      </div>

      {view === "surging" ? (
        <div className="pf-table">
          {surged.length === 0 ? <EmptyNote title="No intent surges right now" text={`Surge threshold: ${CONFIG.intent.surgeThreshold}`} /> : (
            <div className="table-scroll">
              <table className="dir-table">
                <thead><tr><th>Company</th><th>Intent</th><th>Status</th><th>Owner</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {surged.map((a) => (
                    <tr key={a.id} data-row-select={peekHref("/signals", keep, "a", a.id)} data-selected={peek === `a_${a.id}` ? "" : undefined}>
                      <td><Link href={peekHref("/signals", keep, "a", a.id)} scroll={false} className="dir-co"><span className="min-w-0"><b>{a.name}</b><small>{[a.domain, industryLabel(a.industry)].filter(Boolean).join(" · ")}</small></span></Link></td>
                      <td><span className="dir-intent hot">{Math.round(a.intentScore)}</span></td>
                      <td><StageBadge a={a} /></td>
                      <td className="dir-own">{a.owner?.name ?? <span className="muted">No owner</span>}</td>
                      <td className="muted nowrap">{ago(a.updatedAt)}</td>
                      <td className="nowrap"><AddTaskButton target={{ accountId: a.id, label: a.name, title: `Follow up: ${a.name} intent is surging`, origin: "signal" }} className="br-icon"><ListTodo size={15} /></AddTaskButton></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (view === "company" ? grouped.length : listed.length) === 0 ? (
        <div className="pf-table"><EmptyNote title={q && signals.length ? "Nothing matches" : "No signals yet"} text={q && signals.length ? "Try another word, or clear the search." : owner ? "None for these companies in the last 30 days. Try everyone's." : "Signals appear as the tracking script, intent provider and engagement report activity."} /></div>
      ) : view === "company" ? (
        <div className="pf-table">
          <div className="sg-head" aria-hidden><span>Company</span><span>What happened</span><span>Points</span><span>Status</span><span>Owner</span><span>When</span></div>
          <ul className="sg-list sg-list2">
            {grouped.map((g) => (
              <li key={g.accountId}>
                <details>
                  <summary>
                    <span className="sg-co"><Link href={peekHref("/signals", keep, "a", g.accountId)} scroll={false}>{g.name}</Link><small>{g.people.length ? g.people.slice(0, 3).join(", ") + (g.people.length > 3 ? ` +${g.people.length - 3}` : "") : "No named person"}{g.anonymous ? ` · ${g.anonymous} anonymous` : ""}</small></span>
                    <span className="sg-kinds">{g.kinds.slice(0, 4).map(([k, n]) => <span key={k}>{signalWord(k)}{n > 1 ? ` ×${n}` : ""}</span>)}</span>
                    <span className="sg-pts tnum">+{g.points}</span>
                    <span className="sg-stage"><StageBadge a={g} /></span>
                    <span className="sg-own">{g.owner ?? <span className="muted">No owner</span>}</span>
                    <span className="sg-when">{ago(g.last)}</span>
                  </summary>
                  <ul className="sg-items">
                    {g.items.slice(0, 12).map((x) => (
                      <li key={x.id}>
                        <span>{signalWord(x.type)}{x.detail ? <span className="muted"> · {x.detail}</span> : null}</span>
                        <span className="muted">{x.contact ? x.contact.fullName : "anonymous · counts half"}</span>
                        <span className="tnum">+{x.points}</span>
                        <span className="muted">{ago(x.occurredAt)}</span>
                      </li>
                    ))}
                    {g.items.length > 12 && <li className="muted">and {g.items.length - 12} more</li>}
                  </ul>
                  <div className="sg-act"><AddTaskButton target={{ accountId: g.accountId, label: g.name, title: `Follow up: ${g.name} is active`, origin: "signal" }} /><Link href={`/accounts/${g.accountId}?tab=activity`} className="btn btn-secondary btn-sm">Open company activity</Link></div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="pf-table">
          <div className="table-scroll">
            <table className="dir-table">
              <thead><tr><th>Company</th><th>Signal</th><th>Who</th><th className="text-right">Points</th><th>Status</th><th>Owner</th><th>When</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {listed.map((s) => (
                  <tr key={s.id} data-row-select={peekHref("/signals", keep, "a", s.accountId)} data-selected={peek === `a_${s.accountId}` ? "" : undefined}>
                    <td className="nowrap"><Link href={peekHref("/signals", keep, "a", s.accountId)} scroll={false} className="dir-co"><b>{s.account.name}</b></Link></td>
                    <td>{signalWord(s.type)}{s.detail && <small className="sg-detail">{s.detail}</small>}</td>
                    <td className="nowrap">{s.contact ? <Link href={peekHref("/signals", keep, "p", s.contact.id)} scroll={false} className="hover:underline">{s.contact.fullName}</Link> : <span className="muted">anonymous · counts half</span>}</td>
                    <td className="tnum text-right">+{s.points}</td>
                    <td><StageBadge a={s.account} /></td>
                    <td className="dir-own">{s.account.owner?.name ?? <span className="muted">No owner</span>}</td>
                    <td className="muted nowrap">{ago(s.occurredAt)}</td>
                    <td><AddTaskButton target={{ accountId: s.accountId, contactId: s.contact?.id, label: s.contact?.fullName ?? s.account.name, title: `Follow up: ${signalWord(s.type).toLowerCase()}${s.contact ? ` by ${s.contact.fullName}` : ""}`, origin: "signal" }} className="br-icon"><ListTodo size={15} /></AddTaskButton></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Page>
  );
}
