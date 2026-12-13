import { humanize } from "@/lib/labels";
import { peopleInView } from "@/lib/people";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { FieldStatus } from "@prisma/client";
import { AlertTriangle, CheckCircle2, ExternalLink, FileText, Flag, Handshake, Pencil, Lightbulb, Play, RotateCcw, ShieldAlert, Users, XCircle } from "lucide-react";
import { db } from "@/lib/db";
import { CONFIG } from "@/lib/config";
import { PIPELINE_STATUS_LABEL, PROGRESS_LABEL } from "@/lib/stage-docs";
import { ensureSellerPacks } from "@/lib/seller";
import type { TwinSnapshot } from "@/lib/pipeline/stages/research";
import { ActionButton, ActionForm, Modal, SubmitButton } from "@/components/client";
import { Avatar, Badge, Card, Empty, FieldBadge, Kpi, Meter, StageBadge, TabLinks, TierBadge, ago, date, money } from "@/components/ui";
import { addNoteAction, correctFactAction, flagFactAction, manualHandoffAction, reResearchAction, runAccountAction, unflagFactAction, updateAccountAction } from "../../actions";
import { latestBrief } from "@/lib/brain/strategist";
import { reviewLabel } from "@/lib/review-labels";
import { FamilyChip, NextAction, type IntentLevel } from "@/components/v2";
const VERDICT_COLOR = { strong: "var(--jade-2)", moderate: "var(--olive-ink)", weak: "var(--muted)" } as const;
import { IntakeTab } from "./intake-tab";
import { ResearchTrace } from "./research-trace";
import { ResearchSummary } from "./research-summary";
import { JobNote } from "@/components/job-note";
import { WhyThisEmail } from "@/components/why-this-email";
import type { DraftBrief } from "@/lib/outreach/brief";
import { Crumbs } from "@/components/shell/Crumbs";
import { FLOW_STEPS, accountStep } from "@/components/peek/stepper";
const TAB_LABEL: Record<string, string> = { research: "How it was researched", intake: "Imported data", people: "Buying group", outreach: "Drafts", activity: "Activity & notes", crm: "Deals & tasks", pipeline: "Audit trail" };
import { WebVisitsCard } from "@/components/web-visits";
import { AddTaskButton } from "@/components/shell/QuickTask";
import { BuyingGroupPlan } from "./buying-group";
import { TimelineCard } from "./timeline-card";
import { NetworkCard } from "./network-card";
import { HeaderSignals, WhyNow } from "./header-signals";
import { Donut, GroupedBars, KpiRow, KpiTile } from "@/components/viz/cards";
import { ProfileCard } from "./profile-card";
import { AtAGlance, Glossary } from "./at-a-glance";
import { glanceForOne } from "@/lib/accounts/glance";
import { StakeholdersCard } from "./stakeholders-card";

const VIA_LABEL: Record<string, string> = { csv: "CSV upload", api: "the API", manual: "manual entry", lookalike: "Lookalikes", discovery: "a company search", website_visitor: "website visitors", market_scan: "the market scan" };

/** "Added by asha@… via CSV upload (Pharma.csv) on 31 Oct · approved by ravi@…" — accountability for every company. */
function originLine(a: { addedBy: string | null; addedVia: string | null; originDetail: string | null; approvedBy: string | null; source: string; createdAt: Date }) {
  const via = a.addedVia ? VIA_LABEL[a.addedVia] ?? a.addedVia : a.source;
  const who = a.addedBy ? `Added by ${a.addedBy}` : "Added";
  const what = a.originDetail ? ` (${a.originDetail})` : "";
  const approved = a.approvedBy && a.approvedBy !== a.addedBy ? ` · approved by ${a.approvedBy}` : a.approvedBy ? " · approved by them" : "";
  return `${who} via ${via}${what} on ${a.createdAt.toISOString().slice(0, 10)}${approved}`;
}

// "Refresh" on the company profile researches in the request (a few searches and AI reads).
export const maxDuration = 300;

/** The browser tab names the company (looked up within the clients in view, like the page). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const a = await db.account.findUnique({ where: { id: (await params).id }, select: { name: true } }).catch(() => null);
  return { title: a?.name ?? "Company" };
}

export default async function AccountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  await ensureSellerPacks();
  const { id } = await params;
  const tab = (await searchParams).tab ?? "overview";
  const a = await db.account.findUnique({
    where: { id },
    include: {
      owner: true,
      contacts: { where: { mergedIntoId: null }, include: { fieldStates: true, drafts: { orderBy: { createdAt: "desc" } } }, orderBy: [{ buyingRole: "asc" }, { fullName: "asc" }] },
      opportunities: { orderBy: { createdAt: "desc" } },
      twins: { orderBy: { version: "desc" }, take: 1 },
      plans: { orderBy: { createdAt: "desc" }, take: 1 },
      notes: { orderBy: { createdAt: "desc" }, include: { author: true } },
      tasks: { orderBy: { createdAt: "desc" }, include: { assignee: true } },
      watchlist: { where: { status: "waiting" } },
      reviewItems: { where: { status: "open" } },
      _count: { select: { events: true, signals: true } },
    },
  });
  if (!a) notFound();
  if (a.mergedIntoId) {
    return (
      <Card className="page-enter">
        <Empty title={`${a.name} was merged`} sub="Duplicates are merged, never deleted." action={<Link className="btn btn-primary btn-sm" href={`/accounts/${a.mergedIntoId}`}>Open the kept record</Link>} />
      </Card>
    );
  }

  const [ledger, events, signals, users, brief, flagged, engines, glance] = await Promise.all([
    db.ledgerEntry.aggregate({ where: { accountId: id }, _sum: { amountMicros: true } }),
    tab === "pipeline" ? db.pipelineEvent.findMany({ where: { accountId: id }, orderBy: { createdAt: "desc" }, take: 300 }) : Promise.resolve([]),
    tab === "activity" || tab === "overview" ? db.signal.findMany({ where: { accountId: id }, orderBy: { occurredAt: "desc" }, take: 60, include: { contact: true } }) : Promise.resolve([]),
    peopleInView({ activeOnly: false }),
    latestBrief(id),
    db.evidence.findMany({ where: { accountId: id, flagged: true }, orderBy: { createdAt: "desc" } }),
    db.evidence.findMany({ where: { accountId: id }, select: { id: true, engine: true } }),
    tab === "overview" ? glanceForOne(a) : Promise.resolve(null),
  ]);
  const engineOf = new Map(engines.map((e) => [e.id, e.engine]));
  const flaggedIds = new Set(flagged.map((f) => f.id));
  const spent = (ledger._sum.amountMicros ?? 0) / 1_000_000;
  // This company's own client brain (its draft while unfinished), never another client's.
  const sp = (await (await import("@/lib/scope")).clientBrain(a.sellerId)).pack;
  // Research question keys as people read them (this account's pack, then generic names).
  const GENERIC: Record<string, string> = { website: "Official website", firmographics: "Industry, size, country", negative: "Negative news", trigger: "Buying trigger", owner_function: "Who owns it", partner_network: "Partner network" };
  const label = (key: string) => sp.researchQuestions.find((q) => q.key === key)?.label ?? GENERIC[key] ?? humanize(key);
  // "New owner_function: …" → "New · Who owns it: …"
  // "New trigger: Acme opens a plant" → a small "New" tag, the field name in bold, then the change.
  // Research writes "New <field>: <claim>" or "<field> now <status>: <claim>"; shown as a tag, the field's name and the claim.
  const changeParts = (c: string) => {
    const added = c.match(/^New ([a-z0-9_]+):\s*([\s\S]*)$/);
    if (added) return { verb: "New", label: label(added[1]), text: added[2] };
    const moved = c.match(/^([a-z0-9_]+) now ([a-z_]+):\s*([\s\S]*)$/);
    if (moved) return { verb: moved[2].charAt(0).toUpperCase() + moved[2].slice(1).replace(/_/g, " "), label: label(moved[1]), text: moved[3] };
    return { verb: null, label: null, text: c };
  };
  const cap = CONFIG.budgetsUsd[a.tier ?? "T3"];
  const twin = a.twins[0]?.snapshot as unknown as TwinSnapshot | undefined;
  const stageName = PROGRESS_LABEL[a.pipelineStage] ?? "Not started";
  const reading = a.intentReading as unknown as { score: number; level: IntentLevel; whyNow: string | null; families: string[]; explain: string } | null;
  const drafts = a.contacts.flatMap((c) => c.drafts.map((d) => ({ ...d, contact: c })));
  const blockers = a.reviewItems.filter((r) => r.type === "possible_blocker" || r.type === "proposed_rejection");
  // A stopped company says why and offers the one step that moves it on (never a dead end).
  const { STOPPED_STATUSES, nextStep, stopReasons } = await import("@/lib/accounts/stop");
  const stopReason = STOPPED_STATUSES.includes(a.pipelineStatus) ? (await stopReasons([{ id: a.id, lastError: a.lastError }])).get(a.id) ?? null : null;
  const openDecision = a.reviewItems.find((r) => r.status === "open") ?? null;
  const step = stopReason ? nextStep(a.id, stopReason, openDecision && { id: openDecision.id, type: openDecision.type }) : null;

  return (
    <div className="page-enter">
      <Crumbs items={[{ label: "Companies", href: "/accounts" }, { label: a.name, href: tab !== "overview" ? `/accounts/${a.id}` : undefined }, ...(tab !== "overview" ? [{ label: TAB_LABEL[tab] ?? tab }] : [])]} />

      <section className="ch">
        <div className="ch-top">
          <Avatar name={a.name} id={a.id} size={44} />
          <div className="ch-id">
            <div className="ch-name-row">
              <h1 className="ch-name">{a.name}</h1>
              <StageBadge stage={a.stage} />
              <TierBadge tier={a.tier} />
              {a.relationship !== "prospect" && <Badge color="var(--text-2)">{a.relationship}</Badge>}
            </div>
            <div className="ch-meta">
              {[a.industry ?? "Industry unknown", [a.city, a.country].filter(Boolean).join(", "), a.employees ? `${a.employees.toLocaleString()} employees` : null, `Owner ${a.owner?.name ?? "unassigned"}`].filter(Boolean).map((x) => <span key={x}>{x}</span>)}
              {a.domain && <a href={`https://${a.domain}`} target="_blank" rel="noreferrer">{a.domain}<ExternalLink size={11} /></a>}
              {a.linkedinUrl && <a href={a.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn<ExternalLink size={11} /></a>}
            </div>
            <div className="ch-meta" title="Who brought this company in, how, and who approved it">
              <span>{originLine(a)}</span>
            </div>
          </div>
          <div className="ch-actions">
            <ActionButton action={runAccountAction.bind(null, a.id, undefined)} className="btn btn-brand btn-sm" title="Continue from the next stage"><Play size={14} /> Run pipeline</ActionButton>
            <ActionButton action={reResearchAction.bind(null, a.id)} className="btn btn-secondary btn-sm" title="Research again from scratch under the current rules, in the background"><RotateCcw size={14} /> Re-research</ActionButton>
            <ActionButton action={manualHandoffAction.bind(null, a.id)} className="btn btn-secondary btn-sm" confirm="Hand this account to its owner now? Automated outreach will pause."><Handshake size={14} /> Hand off</ActionButton>
            <AddTaskButton target={{ accountId: a.id, label: a.name }} className="btn btn-secondary btn-sm" />
          </div>
        </div>

        <JobNote sellerId={a.sellerId} accountId={a.id} kinds={["run_account", "research_question", "profile_refresh"]} />
        {blockers.length > 0 && (
          <div className="rec-blocker" role="alert">
            <ShieldAlert size={16} aria-hidden />
            <span className="min-w-0 flex-1"><b>{blockers[0].type === "proposed_rejection" ? "Rejection proposed" : "Possible blocker"}</b> · {blockers[0].reason}. Nothing is ruled out until a person decides.</span>
            <Link href={`/review?type=${blockers[0].type}&pick=${blockers[0].id}`} className="btn btn-secondary btn-sm">Decide</Link>
          </div>
        )}
        {stopReason && step && blockers.length === 0 && (
          <div className="rec-blocker" role="status">
            <AlertTriangle size={16} aria-hidden />
            <span className="min-w-0 flex-1"><b>Stopped</b> · {stopReason}</span>
            {step.kind === "research" ? <ActionButton action={reResearchAction.bind(null, a.id)} className="btn btn-secondary btn-sm"><RotateCcw size={14} /> {step.label}</ActionButton>
              : step.kind === "run" ? <ActionButton action={runAccountAction.bind(null, a.id, undefined)} className="btn btn-secondary btn-sm"><Play size={14} /> {step.label}</ActionButton>
              : <Link href={step.href} className="btn btn-secondary btn-sm">{step.label}</Link>}
          </div>
        )}
      </section>

      <div className="rec-tabs">
        <TabLinks
          base={`/accounts/${a.id}`}
          active={tab}
          tabs={[
            { id: "overview", label: "Overview" },
            { id: "people", label: "Buying group", count: a.contacts.length },
            { id: "outreach", label: "Drafts", count: drafts.length },
            { id: "activity", label: "Activity & notes", count: a._count.signals + a.notes.length },
          ]}
          more={[
            { id: "crm", label: "Deals & tasks", count: a.opportunities.length + a.tasks.length },
            { id: "research", label: "How it was researched" },
            { id: "intake", label: "Imported data" },
            { id: "pipeline", label: "Audit trail", count: a._count.events },
          ]}
        />
      </div>

      {tab === "overview" && glance && <AtAGlance accountId={a.id} glance={glance} />}

      {tab === "overview" && (
        <section className="ch ch-ov">
        <HeaderSignals
            account={a}
            brief={brief}
            intent={reading ? { score: reading.score, level: reading.level } : null}
            progress={{ step: FLOW_STEPS.indexOf(accountStep(a, { drafts: drafts.filter((d) => d.status === "pending_review").length, handoff: a.stage === "MQA" || a.stage === "OPPORTUNITY" })), steps: [...FLOW_STEPS], stopped: a.pipelineStatus === "blocked" ? a.disqualifyReason ?? "Stopped at a check" : null }}
          />

          <div className="ch-body">
            <div className="ch-why">
              <div className="ch-sec">
                <span className="ch-l">Why now</span>
                {reading && <span className="ch-chips">{reading.families.map((f) => <FamilyChip key={f} family={f} />)}</span>}
              </div>
              {reading ? <WhyNow brief={brief} fallback={reading.whyNow} /> : <p className="co-muted">No buying signals read yet.</p>}
            </div>
            <div className="ch-side">
              {brief?.nextBestAction && <NextAction text={brief.nextBestAction} why={brief.verdictWhy} />}
              {a.disqualifyReason && <div className="co-warn"><AlertTriangle size={13} /> {a.disqualifyReason}</div>}
              {a.watchlist[0] && <div className="co-muted">On the watchlist: {a.watchlist[0].reason} · re-check {date(a.watchlist[0].recheckAt)}</div>}
              {a.technologies.length > 0 && (
              <div className="ch-kv"><span className="ch-l">Tech stack ({a.technologies.length})</span>
                <span className="rec-chips">{a.technologies.slice(0, 8).map((t) => <span key={t}>{t}</span>)}{a.technologies.length > 8 && <span title={a.technologies.slice(8).join(", ")} className="more">+{a.technologies.length - 8}</span>}</span>
              </div>
            )}
              {a.keywords.length > 0 && <div className="ch-tags">{a.keywords.slice(0, 10).map((k) => <span key={k}>{k}</span>)}</div>}
              {a.companyNotes && <p className="co-muted">{a.companyNotes}</p>}
            </div>
          </div>
          <Glossary />
        </section>
      )}


      {tab === "overview" && <div className="mb-5"><TimelineCard accountId={a.id} /></div>}
      {tab === "overview" && <div className="mb-5"><ProfileCard accountId={a.id} /></div>}
      {tab === "overview" && (
        <div className="grid items-start gap-5 xl:grid-cols-3">
          <div className="grid content-start gap-5 xl:col-span-2">
            <ResearchSummary account={a} sp={sp} unknowns={twin?.unknowns ?? []} usedInEmail={new Set(drafts.filter((d) => d.status !== "rejected").flatMap((d) => ((d.claims ?? []) as { factIds?: string[] }[]).flatMap((c) => c.factIds ?? [])))} />
            {flagged.length > 0 && (
              <Card title="Marked wrong" sub="Never used in drafts; kept so the same source isn't picked up again">
                <ul className="grid gap-2">
                  {flagged.map((f) => (
                    <li key={f.id} className="flex flex-wrap items-start justify-between gap-2 text-sm">
                      <span className="muted line-through">{f.claim}</span>
                      <span className="flex items-center gap-2"><span className="muted text-xs">{f.flagReason}</span><ActionButton action={unflagFactAction.bind(null, f.id)} className="btn btn-ghost btn-sm">Restore</ActionButton></span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {twin && twin.inferences.length > 0 && (
              <Card title="Inferences" sub="Labelled as inference — never stated as fact in a draft">
                <ul className="grid gap-2">
                  {twin.inferences.map((i, k) => (
                    <li key={k} className="ev ev-inference flex gap-2.5 text-sm"><Lightbulb size={16} className="mt-0.5 shrink-0" aria-hidden /><span>{i.text} <span className="muted text-xs">· based on {i.basedOn.length} fact{i.basedOn.length > 1 ? "s" : ""}</span></span></li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
          <div className="grid content-start gap-5">
            {brief && (
              <Card title="Account summary" sub="Written automatically from the sourced facts">
                <Badge color={VERDICT_COLOR[brief.verdict]} dot>{brief.verdict}</Badge>
                <p className="secondary mt-2 text-sm">{brief.verdictWhy}</p>
                {brief.painPoints[0] && <p className="mt-2 text-xs secondary"><b style={{ color: "var(--text-primary)" }}>Top pain:</b> {brief.painPoints[0].pain}</p>}
              </Card>
            )}
            <div id="fit" className="contents" />
            <Card title={`Why fit ${a.fitScore ?? "—"} for ${sp.name}`} sub={a.useCase ? `Lead with: ${sp.useCases.find((u) => u.key === a.useCase)?.name ?? a.useCase}` : "Scored against the seller profile"}>
              {a.fitReasons.length === 0 ? <span className="muted text-xs">Run the pipeline to score this account.</span> : (
                <ul className="grid gap-3">
                  {a.fitReasons.map((r) => {
                    const m = r.match(/^([^:]+): (unknown|(\d+)\/(\d+)) — (.*)$/);
                    if (!m) return <li key={r} className="text-xs secondary">{r}</li>;
                    const [, label, , got, max, why] = m;
                    return (
                      <li key={r}>
                        <div className="mb-1 flex justify-between gap-2 text-xs"><span className="font-semibold" style={{ color: "var(--text-primary)" }}>{label}</span><span className="tnum muted">{got ? `${got}/${max}` : "unknown"}</span></div>
                        {got && <Meter value={Number(got)} max={Number(max)} color={Number(got) / Number(max) >= 0.7 ? "var(--jade)" : Number(got) / Number(max) >= 0.4 ? "var(--olive)" : "var(--rose)"} />}
                        <div className="muted mt-1 text-[0.72rem]">{why}</div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {a.useCase && <p className="secondary mt-3 rounded-xl px-3 py-2 text-xs" style={{ background: "var(--surface-card-header)" }}>{sp.useCases.find((u) => u.key === a.useCase)?.pains}</p>}
            </Card>
            <Card title="Negative news & changes">
              <div className="grid gap-3 text-sm">
                <div>
                  <div className="micro mb-1.5">Negative news</div>
                  {twin?.negatives.length ? <div className="grid gap-2">{twin.negatives.map((n) => <div key={n.id} className="flex flex-nowrap items-start gap-2.5 rounded-xl border-l-[3px] px-3 py-2.5 text-xs" style={{ borderColor: "var(--warning)", background: "var(--warning-bg)" }}><ShieldAlert size={15} className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }} aria-hidden /><span className="min-w-0" style={{ color: "var(--text-primary)" }}>{n.claim}<span className="muted mt-0.5 block">{date(n.publishedAt)}</span></span></div>)}</div> : (twin?.noNegativeNews ? <div className="flex flex-nowrap items-start gap-2.5 rounded-xl border-l-[3px] px-3 py-2.5 text-xs" style={{ borderColor: "var(--success)", background: "var(--success-bg)" }}><CheckCircle2 size={15} className="mt-0.5 shrink-0" style={{ color: "var(--success)" }} aria-hidden /><span className="min-w-0" style={{ color: "var(--text-primary)" }}>Checked — no negative news found</span></div> : <span className="muted text-xs">Not checked yet</span>)}
                </div>
                {twin?.changed.length ? (
                  <div>
                    <div className="micro mb-1.5">Changed in this version</div>
                    <ul className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-2.5 rounded-xl px-3 py-2.5 text-xs secondary" style={{ background: "var(--surface-card-header)" }}>{twin.changed.slice(0, 6).map((c, i) => { const p = changeParts(c); return <li key={i} className="contents"><span className="justify-self-start whitespace-nowrap rounded px-1.5 py-0.5 text-[0.68rem] font-semibold" style={p.verb === "New" ? { background: "var(--accent-primary-soft)", color: "var(--accent-primary)" } : p.verb === "Verified" ? { background: "var(--success-bg)", color: "var(--success-strong)" } : { background: "var(--surface-card)", color: "var(--text-secondary)" }}>{p.verb ?? "Changed"}</span><span className="min-w-0 pt-px">{p.label ? <b style={{ color: "var(--text-primary)" }}>{p.label}: </b> : null}{p.text}</span></li>; })}</ul>
                  </div>
                ) : null}
              </div>
            </Card>
            <Card title="Research plan" sub={a.plans[0] ? `${a.plans[0].reason} · ${ago(a.plans[0].createdAt)}` : undefined}>
              {!a.plans[0] ? <span className="muted text-xs">No plan yet</span> : (
                <div className="grid gap-2 text-xs">
                  {(a.plans[0].questions as { key: string; importance: string }[]).map((q) => <div key={q.key} className="flex items-center justify-between"><span className="secondary">{label(q.key)}</span><Badge color={q.importance === "high" ? "var(--rose-ink)" : "var(--olive-ink)"}>{q.importance}</Badge></div>)}
                  {(a.plans[0].skipped as { key: string; reason: string }[]).map((s) => <div key={s.key} className="muted">Skipped {label(s.key)}: {s.reason}</div>)}
                </div>
              )}
            </Card>
            {a.reviewItems.length > 0 && (
              <Card title="Open review items">
                <ul className="grid gap-2 text-xs secondary">{a.reviewItems.map((r) => <li key={r.id}><b style={{ color: "var(--text-primary)" }}>{reviewLabel(r.type)}</b> — {r.reason}</li>)}</ul>
                <Link href="/review" className="btn btn-secondary btn-sm mt-3">Open review queue</Link>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === "research" && <ResearchTrace accountId={a.id} />}
      {tab === "intake" && <IntakeTab account={a} />}

      {tab === "people" && (() => {
        const roles: Record<string, string> = { decision_maker: "Decision makers", champion: "Champions", influencer: "Influencers", budget_owner: "Budget owners", unknown: "Role not set" };
        const byRole = Object.entries(a.contacts.reduce<Record<string, number>>((m, c) => ({ ...m, [c.buyingRole ?? "unknown"]: (m[c.buyingRole ?? "unknown"] ?? 0) + 1 }), {})).map(([k, v]) => ({ label: roles[k] ?? k, value: v }));
        const contacted = a.contacts.filter((c) => c.drafts.some((d) => d.status === "sent" || d.status === "approved")).length;
        const withEmail = a.contacts.filter((c) => c.email).length;
        const withLinkedin = a.contacts.filter((c) => c.linkedinUrl).length;
        return (
          <div className="mb-5 grid items-stretch gap-5 xl:grid-cols-3">
            <div className="xl:col-span-2 grid content-start gap-3">
              <KpiRow>
                <KpiTile tint={0} label="People found" value={a.contacts.length} note="in the buying group" />
                <KpiTile tint={1} label="Contacted" value={contacted} note={`${a.contacts.length ? Math.round((contacted / a.contacts.length) * 100) : 0}% of the group`} />
                <KpiTile tint={2} label="With email" value={withEmail} note={`${withLinkedin} with LinkedIn`} />
              </KpiRow>
            </div>
            <Card title="Roles covered" sub="Who we know, by buying role"><Donut data={byRole} center="of people" size={150} empty="No people yet." /></Card>
          </div>
        );
      })()}
      {tab === "people" && <NetworkCard accountId={a.id} company={a.name} />}
      {tab === "people" && <div className="mb-5"><StakeholdersCard accountId={a.id} /></div>}
      {tab === "people" && <BuyingGroupPlan accountId={a.id} />}
      {tab === "people" && (
        <Card pad={false} title="Buying group" sub="Found by the function that owns the problem, not by seniority. Field statuses come from stage 4 and enrichment." action={<Link href={`/people?q=${encodeURIComponent(a.name)}`} className="btn btn-secondary btn-sm">Journeys in People</Link>}>
          {a.contacts.length === 0 ? <Empty icon={<Users size={20} />} title="No contacts" /> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Person</th><th>Role</th><th>Email</th><th>Title</th><th>Company</th><th>Identity</th><th>Readiness</th><th>State</th></tr></thead>
                <tbody>
                  {a.contacts.map((c) => {
                    const fs = Object.fromEntries(c.fieldStates.map((f) => [f.field, f.status])) as Record<string, FieldStatus>;
                    return (
                      <tr key={c.id}>
                        <td className="strong">
                          <div className="flex items-center gap-2.5"><Avatar name={c.fullName} id={c.id} size={30} round />
                            <div><div><Link href={`/people/${c.id}`} className="hover:underline">{c.fullName}</Link></div><div className="muted text-xs font-normal">{c.titleNormalized ?? c.title ?? "—"}</div><div className="mono muted text-[0.7rem] font-normal">{c.email ?? "no email"}</div></div>
                          </div>
                        </td>
                        <td><Badge color={c.buyingRole === "decision_maker" ? "var(--jade-2)" : c.buyingRole === "champion" ? "var(--jade)" : "var(--muted)"}>{humanize(c.buyingRole)}</Badge></td>
                        <td><FieldBadge status={fs.email} /></td>
                        <td><FieldBadge status={fs.title} /></td>
                        <td><FieldBadge status={fs.company} /></td>
                        <td className="tnum">{c.identityConfidence != null ? `${Math.round(c.identityConfidence * 100)}%` : "—"}</td>
                        <td>{c.readiness ? <span title={c.readinessReasons.join("; ")}><Badge color={c.readiness === "ready" ? "var(--jade-2)" : c.readiness === "human_review" ? "var(--lilac-ink)" : c.readiness === "disqualified" ? "var(--rose-ink)" : "var(--olive-ink)"}>{humanize(c.readiness)}</Badge></span> : <span className="muted">—</span>}</td>
                        <td><span className="text-xs">{humanize(c.state)}</span>{c.lawfulBasis && <div className="muted max-w-[180px] truncate text-[0.7rem]" title={c.lawfulBasis}>{c.lawfulBasis}</div>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "outreach" && (
        <div className="grid gap-4">
          {drafts.length === 0 ? <Card><Empty icon={<FileText size={20} />} title="No drafts yet" sub="Drafts appear once a person passes the readiness gate." /></Card> : drafts.map((d) => (
            <Card key={d.id} title={d.subject} sub={`${d.contact.fullName} · step ${d.stepOrder} · ${ago(d.createdAt)}`} action={<Badge color={d.status === "sent" ? "var(--jade-2)" : d.status === "approved" ? "var(--lilac)" : d.status === "pending_review" ? "var(--lilac)" : "var(--rose-ink)"}>{humanize(d.status)}</Badge>}>
              <WhyThisEmail brief={d.brief as unknown as DraftBrief | null} />
              {!d.brief && (d.painPoint || d.useCase) && (
                <div className="mb-3 rounded-xl px-3 py-2 text-xs secondary" style={{ background: "var(--surface-card-header)" }}>
                  <b style={{ color: "var(--text-primary)" }}>Angle:</b> {d.useCase ? (sp.useCases.find((u) => u.key === d.useCase)?.name ?? d.useCase) : "—"}{d.painPoint ? ` · ${d.painPoint}` : ""}
                </div>
              )}
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed secondary">{d.body || d.blockReason}</pre>
              {Array.isArray(d.claimCheck) && (
                <ul className="mt-3 grid gap-1">
                  {(d.claimCheck as { text: string; supported: boolean; reason: string }[]).map((c, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-xs" style={{ color: c.supported ? "var(--jade-2)" : "var(--rose-ink)" }}>
                      {c.supported ? <CheckCircle2 size={13} className="mt-0.5 shrink-0" /> : <XCircle size={13} className="mt-0.5 shrink-0" />}
                      <span><span className="secondary">{c.text}</span> <span className="muted">— {c.reason}</span></span>
                    </li>
                  ))}
                </ul>
              )}
              {d.reviewerNote && <div className="muted mt-3 text-xs">Reviewer: {d.reviewerNote}</div>}
            </Card>
          ))}
        </div>
      )}

      {tab === "activity" && (() => {
        const weeks = 8;
        const start = new Date(new Date().getTime() - weeks * 7 * 86_400_000);
        const wk = (d: Date) => Math.min(weeks - 1, Math.max(0, Math.floor((d.getTime() - start.getTime()) / (7 * 86_400_000))));
        const sig = Array.from({ length: weeks }, () => 0);
        for (const x of signals) if (x.occurredAt >= start) sig[wk(x.occurredAt)]++;
        const sentDrafts = a.contacts.flatMap((c) => c.drafts).filter((d) => d.status === "sent");
        const em = Array.from({ length: weeks }, () => 0);
        for (const d of sentDrafts) if (d.createdAt >= start) em[wk(d.createdAt)]++;
        const labels = Array.from({ length: weeks }, (_, i) => new Date(start.getTime() + i * 7 * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
        return (
          <div className="mb-5 grid gap-5 xl:grid-cols-3">
            <div className="grid content-start gap-3">
              <KpiRow>
                <KpiTile tint={0} label="Signals" value={signals.length} note="engagement and intent" />
                <KpiTile tint={1} label="Emails sent" value={sentDrafts.length} note={`${a.notes.length} team notes`} />
              </KpiRow>
            </div>
            <Card title="Activity by week" sub="Last 8 weeks" className="xl:col-span-2">
              <GroupedBars categories={labels} series={[{ name: "Signals", values: sig }, { name: "Emails sent", values: em }]} height={190} empty="No activity in the last 8 weeks." />
            </Card>
          </div>
        );
      })()}
      {tab === "activity" && (
        <div className="grid gap-5 xl:grid-cols-2">
          <div className="xl:col-span-2"><WebVisitsCard accountId={a.id} /></div>
          <Card title="Signals" sub="Account-level: anonymous and uncontacted activity counts at reduced weight">
            {signals.length === 0 ? <Empty title="No signals yet" /> : (
              <ul className="timeline">
                {signals.map((s) => (
                  <li key={s.id} className="tl-item" style={{ ["--tl" as string]: s.anonymous ? "var(--lilac)" : s.attributed ? "var(--lilac-ink)" : "var(--faint)" }}>
                    <div className="flex justify-between gap-2 text-sm">
                      <span style={{ color: "var(--text-primary)" }}><b>{humanize(s.type)}</b> <span className="secondary">{s.contact ? `· ${s.contact.fullName}` : "· anonymous"}{s.detail ? ` · ${s.detail}` : ""}</span></span>
                      <span className="mono muted whitespace-nowrap">+{s.points} · {ago(s.occurredAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Notes">
            <ActionForm action={addNoteAction} className="mb-4 grid gap-2">
              <input type="hidden" name="accountId" value={a.id} />
              <textarea name="body" className="glass-textarea" placeholder="Add a note for the team…" required />
              <div className="flex justify-end"><SubmitButton className="btn btn-primary btn-sm">Add note</SubmitButton></div>
            </ActionForm>
            <ul className="grid gap-3">
              {a.notes.map((n) => (
                <li key={n.id} className="rounded-xl px-3.5 py-3 text-sm" style={{ background: "var(--surface-card-header)" }}>
                  <div className="secondary whitespace-pre-wrap">{n.body}</div>
                  <div className="muted mt-1.5 text-xs">{n.author?.name ?? "System"} · {ago(n.createdAt)}</div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {tab === "crm" && (
        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Deals" className="xl:col-span-2" action={<Link href={`/crm/opportunities?account=${a.id}`} className="btn btn-secondary btn-sm">Manage</Link>}>
            {a.opportunities.length === 0 ? <Empty title="No deals" sub="Create one from Pipeline › Deals. Opening a deal pauses automated outreach." /> : (
              <ul className="grid gap-2">
                {a.opportunities.map((o) => (
                  <li key={o.id} className="flex items-center justify-between rounded-xl px-3.5 py-3" style={{ background: "var(--surface-card-header)" }}>
                    <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{o.name}</span>
                    <span className="flex items-center gap-3"><span className="tnum text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{money(o.amountUsd)}</span><Badge color={o.stage === "won" ? "var(--jade-2)" : o.stage === "lost" ? "var(--rose-ink)" : "var(--jade-2)"}>{o.stage}</Badge></span>
                  </li>
                ))}
              </ul>
            )}
            <div className="micro mb-2 mt-6">Tasks</div>
            {a.tasks.length === 0 ? <span className="muted text-xs">No tasks</span> : (
              <ul className="grid gap-1.5 text-sm">{a.tasks.map((t) => <li key={t.id} className="flex justify-between gap-2"><span className={t.status === "done" ? "muted line-through" : "secondary"}>{t.title}</span><span className="muted text-xs">{t.assignee?.name ?? "—"} · {t.dueAt ? date(t.dueAt) : "no date"}</span></li>)}</ul>
            )}
          </Card>
          <Card title="Account settings" sub="Changes take effect on the next pipeline run">
            <ActionForm action={updateAccountAction} className="grid gap-3" resetOnSuccess={false}>
              <input type="hidden" name="id" value={a.id} />
              <div><label className="field-label" htmlFor="rel">Relationship</label>
                <select id="rel" name="relationship" defaultValue={a.relationship} className="glass-select">{["prospect", "customer", "competitor", "partner"].map((r) => <option key={r} value={r}>{r}</option>)}</select>
              </div>
              <div><label className="field-label" htmlFor="owner">Owner</label>
                <select id="owner" name="ownerId" defaultValue={a.ownerId ?? ""} className="glass-select"><option value="">Unassigned</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}</select>
              </div>
              <div><label className="field-label" htmlFor="tier">Tier override</label>
                <select id="tier" name="tier" defaultValue={a.tierLocked && a.tier ? a.tier : "auto"} className="glass-select"><option value="auto">Automatic from fit</option><option value="T1">Top priority (one-to-one)</option><option value="T2">Mid priority (small group)</option><option value="T3">Broad</option></select>
              </div>
              <label className="flex items-center gap-2 text-sm secondary"><input type="checkbox" name="doNotContact" defaultChecked={a.doNotContact} className="h-4 w-4 accent-indigo-500" /> Do not contact (owner request)</label>
              <div className="flex justify-end"><SubmitButton className="btn btn-primary btn-sm">Save</SubmitButton></div>
            </ActionForm>
          </Card>
        </div>
      )}

      {tab === "pipeline" && (
        <Card title="Audit trail" sub="Every gate decision, newest first. Nothing is dropped silently.">
          {events.length === 0 ? <Empty title="No events" /> : (
            <ul className="timeline">
              {events.map((e) => (
                <li key={e.id} className="tl-item" style={{ ["--tl" as string]: e.outcome === "block" ? "var(--olive)" : e.outcome === "error" ? "var(--rose-ink)" : e.outcome === "pass" ? "var(--jade)" : "var(--faint)" }}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm"><span className="mono muted mr-2">{e.step}</span><span className="secondary">{e.reason}</span></span>
                    <span className="mono muted whitespace-nowrap">s{e.stage} · {e.outcome} · {ago(e.createdAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
