import { PersonPeek } from "@/components/peek/peek";
import { ListKeys } from "@/components/peek/list-keys";
import Link from "next/link";
import type { JourneyStage, Prisma } from "@prisma/client";
import { Columns3, Download, Eye, List, MoreHorizontal, Pencil, Phone, Trash2, Upload } from "lucide-react";
import { SavedViews } from "@/components/saved-views";
import { BUILT_IN, savedViews } from "@/lib/views";
import { getMe } from "@/lib/me";
import { peopleInView } from "@/lib/people";
import { JourneyBoard, LANES, type BoardCard } from "./journey-board";
import { db } from "@/lib/db";
import { JOURNEY_STAGES, STAGE_INFO, stageLabel, CLOSED } from "@/lib/journey/stages";
import { eligibleToCall, nextAction } from "@/lib/journey/engine";
import { ActionButton, ActionForm, SubmitButton } from "@/components/client";
import { Avatar, Badge, ago } from "@/components/ui";
import { EmptyNote, Page, PageHead, Pager, Seg, Toolbar, ViewTabs } from "@/components/layout/frame";
import { BulkBar, FilterChips, QuickSelect, SearchField, SelectAllRows, type FilterDef } from "@/components/layout/client";
import { defaultMine, whoAmIHere } from "@/lib/my-role";
import { bulkUpdateAction, deletePersonAction } from "../actions";

export const metadata = { title: "People" };

const PAGE = 50;
const NOT_CALLABLE: JourneyStage[] = ["not_contacted", "connection_sent", ...CLOSED];

type SP = { q?: string; campaign?: string; sender?: string; stage?: string; lane?: string; call?: string; owner?: string; page?: string; view?: string; sel?: string };

/** The people filter, shared by the list, the board and the view counts. `owner` is the effective owner ("none", an id, or undefined for anyone). */
function peopleWhere(sp: SP) {
  const stage = (JOURNEY_STAGES as readonly string[]).includes(sp.stage ?? "") ? (sp.stage as JourneyStage) : undefined;
  const scope: Prisma.JourneyWhereInput = { ...(sp.campaign ? { campaignId: sp.campaign } : {}), ...(sp.sender ? { senderId: sp.sender } : {}) };
  const scoped = Boolean(sp.campaign || sp.sender);
  // Every filter is its own clause so none overwrites another.
  const and: Prisma.ContactWhereInput[] = [{ mergedIntoId: null }];
  if (sp.q) and.push({ OR: [{ fullName: { contains: sp.q, mode: "insensitive" } }, { email: { contains: sp.q, mode: "insensitive" } }, { title: { contains: sp.q, mode: "insensitive" } }, { account: { name: { contains: sp.q, mode: "insensitive" } } }] });
  // A board lane ("Show all") covers several stages.
  const lane = LANES.find((l) => l.id === sp.lane);
  if (scoped || stage || lane) and.push({ journeys: { some: { ...scope, ...(stage ? { stage } : lane ? { stage: { in: lane.stages } } : {}) } } });
  if (sp.call === "yes") and.push({ phone: { not: null }, state: { notIn: ["suppressed", "do_not_contact"] }, account: { doNotContact: false }, journeys: { some: { ...scope, stage: { notIn: NOT_CALLABLE } } } });
  if (sp.call === "no") and.push({ OR: [{ phone: null }, { state: { in: ["suppressed", "do_not_contact"] } }, { account: { doNotContact: true } }, { journeys: { none: { ...scope, stage: { notIn: NOT_CALLABLE } } } }] });
  // Owner: the person's company owner.
  if (sp.owner === "none") and.push({ account: { ownerId: null } });
  else if (sp.owner) and.push({ account: { ownerId: sp.owner } });
  return { where: { AND: and } as Prisma.ContactWhereInput, and, scope, scoped, stage, lane };
}

/** Where every prospect stands in their journey (docs/design/redesign/02-accounts.md §3). */
export default async function PeoplePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const here = await whoAmIHere();
  // Reps start on their own companies' people ("Mine"); "any" in the address means everyone's.
  const ownerEff = sp.owner === "any" ? undefined : sp.owner ?? (defaultMine(here) ? here.id ?? undefined : undefined);
  const eff: SP = { ...sp, owner: ownerEff };
  const { where, and, scope, scoped, stage, lane } = peopleWhere(eff);
  const views = await savedViews("people", (await getMe())?.email ?? null);

  const [people, total, campaigns, senders, stageCounts, owners] = await Promise.all([
    db.contact.findMany({
      where,
      include: { account: { select: { id: true, name: true, doNotContact: true, stage: true, disqualifyReason: true } }, journeys: { where: scope, include: { sender: { select: { name: true } }, campaign: { select: { name: true } } }, orderBy: { updatedAt: "desc" } } },
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
    }),
    db.contact.count({ where }),
    db.campaign.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true } }),
    db.senderProfile.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.journey.groupBy({ by: ["stage"], where: scope, _count: true }),
    peopleInView(),
  ]);
  const now = new Date();
  const qs = (patch: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, sel: undefined, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/people${p.toString() ? `?${p}` : ""}`;
  };
  const bulkReady = Boolean(sp.campaign && sp.sender);
  // When one lane holds most people the board is mostly empty columns: open on the list instead.
  const laneTotals = LANES.map((l) => l.stages.reduce((n, k) => n + (stageCounts.find((x) => x.stage === k)?._count ?? 0), 0));
  const allJourneys = laneTotals.reduce((a, b) => a + b, 0);
  const skewed = allJourneys > 0 && Math.max(...laneTotals) / allJourneys > 0.6;
  const view = sp.view === "list" || sp.view === "board" ? sp.view : skewed ? "list" : "board";
  const boardJourneys = view === "board" ? await db.journey.findMany({ where: { ...scope, contact: { AND: and } }, take: 800, orderBy: { updatedAt: "desc" }, include: { contact: { select: { id: true, fullName: true, titleNormalized: true, title: true, account: { select: { name: true, stage: true, disqualifyReason: true } } } }, sender: { select: { name: true } } } }) : [];
  const cards: BoardCard[] = boardJourneys.map((j) => ({ journeyId: j.id, contactId: j.contact.id, name: j.contact.fullName, title: j.contact.titleNormalized ?? j.contact.title, company: j.contact.account.name, sender: j.sender.name, stage: j.stage, followUps: j.followUpCount, last: j.lastEngagementAt ?? j.updatedAt,
    due: (() => {
      const n = nextAction({ stage: j.stage, followUpCount: j.followUpCount, replyCount: j.replyCount, lastEngagementAt: j.lastEngagementAt, lastEngagement: j.lastEngagement }, now, { disqualifyReason: j.contact.account.stage === "DISQUALIFIED" ? j.contact.account.disqualifyReason : null });
      return n.dueAt && n.dueAt <= now && !n.text.startsWith("No outreach") ? n.text : null;
    })() }));

  // ── The journey in one line (was four tiles) ──
  const c = (ks: string[]) => ks.reduce((n, k) => n + (stageCounts.find((x) => x.stage === k)?._count ?? 0), 0);
  const contacted = allJourneys - c(["not_contacted"]);
  const connected = c(["connection_accepted", "follow_up_sent", "replied_neutral", "details_requested", "details_shared", "interested", "nurture", "referred", "call_scheduled", "demo_scheduled", "opportunity", "closed_won"]);
  const replied = c(["replied_neutral", "details_requested", "details_shared", "interested", "nurture", "referred", "not_interested", "call_scheduled", "demo_scheduled", "opportunity", "closed_won", "closed_lost"]);
  const meetings = c(["call_scheduled", "demo_scheduled", "opportunity", "closed_won"]);
  const pct = (n: number) => (contacted ? ` (${Math.round((n / contacted) * 100)}%)` : "");

  // ── Filters (instant; the address keeps them) ──
  const meId = here.id;
  const filters: Record<string, FilterDef> = {
    owner: { key: "owner", label: "Owner", any: "Anyone", options: [...(meId ? [{ value: meId, label: "Mine" }] : []), { value: "none", label: "No owner" }, ...owners.filter((u) => u.id !== meId).map((u) => ({ value: u.id, label: u.name }))] },
    campaign: { key: "campaign", label: "Campaign", any: "All", options: campaigns.map((x) => ({ value: x.id, label: x.name })) },
    sender: { key: "sender", label: "Sender", any: "All", options: senders.map((x) => ({ value: x.id, label: x.name })) },
    stage: { key: "stage", label: "Stage", any: "Any", options: JOURNEY_STAGES.map((k) => ({ value: k, label: `${STAGE_INFO[k].n}. ${STAGE_INFO[k].label}`, n: stageCounts.find((x) => x.stage === k)?._count ?? 0 })) },
    call: { key: "call", label: "Call", any: "Any", options: [{ value: "yes", label: "Eligible" }, { value: "no", label: "Not eligible" }] },
  };
  const chips = lane ? [{ key: "lane", label: `Column: ${lane.title}` }] : [];

  // ── Views: All, built-in, saved; each with its count (owner kept) ──
  const viewQ = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && !["page", "sel", "view", "owner"].includes(k)) as [string, string][]).toString();
  const viewList = [...BUILT_IN.people, ...views.map((v) => ({ name: v.name, query: v.query }))];
  const [allCount, ...viewCounts] = await Promise.all([
    db.contact.count({ where: peopleWhere({ owner: ownerEff }).where }),
    ...viewList.map((v) => db.contact.count({ where: peopleWhere({ ...Object.fromEntries(new URLSearchParams(v.query)), owner: ownerEff }).where })),
  ]);
  const withOwner = (q: string) => { const p = new URLSearchParams(q); if (sp.owner) p.set("owner", sp.owner); if (sp.view) p.set("view", sp.view); return `/people${p.size ? `?${p}` : ""}`; };
  const exportHref = `/people/export${(() => { const n = new URLSearchParams(Object.entries({ q: sp.q, campaign: sp.campaign, sender: sp.sender, stage: sp.stage }).filter(([, v]) => v) as [string, string][]); return n.size ? `?${n}` : ""; })()}`;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <Page className="pp-page">
      <PageHead
        eyebrow="Accounts"
        title="People"
        sub={<span className="pp-line tnum"><b>{total.toLocaleString()}</b> {total === 1 ? "person" : "people"} · <b>{connected}</b> connected{pct(connected)} · <b>{replied}</b> replied{pct(replied)} · <b>{meetings}</b> meetings &amp; deals{pct(meetings)}</span>}
        actions={<><a href={exportHref} className="btn btn-secondary"><Download size={15} /> Export</a><Link href="/import" className="btn btn-primary"><Upload size={15} /> Import</Link></>}
      />

      <Toolbar
        views={<ViewTabs label="Views" items={[
          { key: "all", label: "All", n: allCount, href: withOwner(""), on: !viewQ },
          ...viewList.map((v, i) => ({ key: `v${i}`, label: v.name, n: viewCounts[i], href: withOwner(v.query), on: viewQ === v.query })),
        ]} />}
      >
        <SavedViews page="people" builtIn={[]} views={views} />
      </Toolbar>

      <div className="pf-bar2">
        <SearchField placeholder="Name, email, title or company" />
        <QuickSelect f={filters.owner} value={sp.owner ?? ownerEff ?? ""} anyValue={defaultMine(here) ? "any" : ""} />
        <QuickSelect f={filters.campaign} />
        <QuickSelect f={filters.sender} />
        <QuickSelect f={filters.stage} />
        <QuickSelect f={filters.call} />
        <span className="pf-bar2-r">
          <span className="pf-count tnum">{total.toLocaleString()} {total === 1 ? "person" : "people"}</span>
          <Seg label="Show as" items={[{ key: "board", label: <><Columns3 size={13} /> Board</>, href: qs({ view: "board", page: undefined }), on: view === "board" }, { key: "list", label: <><List size={13} /> List</>, href: qs({ view: "list" }), on: view === "list" }]} />
        </span>
      </div>
      <FilterChips chips={chips} />

      {view === "board" ? <JourneyBoard cards={cards} keep={qs({ view: "list", page: undefined })} /> : (
        <div className={sp.sel ? "split" : undefined}>
          <ListKeys />
          {people.length === 0 ? (
            <div className="pf-table"><EmptyNote title="No people match" text={sp.q || scoped || stage || lane || sp.call ? "Loosen a filter or clear the search." : "Import a CSV of companies and people to get started."} action={<Link href={sp.q || scoped || stage || lane || sp.call ? "/people?view=list" : "/import"} className="btn btn-secondary btn-sm">{sp.q || scoped || stage || lane || sp.call ? "Clear filters" : "Import companies & people"}</Link>} /></div>
          ) : (
            <ActionForm action={bulkUpdateAction} resetOnSuccess className="pf-table">
              <input type="hidden" name="campaignId" value={sp.campaign ?? ""} />
              <input type="hidden" name="senderId" value={sp.sender ?? ""} />
              <div className="table-scroll">
                <table className="dir-table pp-table">
                  <thead>
                    <tr>
                      <th className="dir-cb"><SelectAllRows name="contactIds" /></th>
                      <th>Person</th><th>Stage</th><th>Last engagement</th><th>Next action</th><th>Call</th><th className="pp-rowact"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((p) => {
                      // The journey shown: the most recently active one in the current filter.
                      const j = p.journeys[0];
                      const state = j ? { stage: j.stage, followUpCount: j.followUpCount, replyCount: j.replyCount, lastEngagementAt: j.lastEngagementAt, lastEngagement: j.lastEngagement } : null;
                      const next = state ? nextAction(state, now, { disqualifyReason: p.account.stage === "DISQUALIFIED" ? p.account.disqualifyReason : null }) : null;
                      const call = eligibleToCall({ phone: p.phone, suppressed: p.state === "suppressed", doNotContact: p.state === "do_not_contact" || p.account.doNotContact, companyDisqualified: p.account.stage === "DISQUALIFIED" }, j?.stage ?? null);
                      const info = j ? STAGE_INFO[j.stage] : null;
                      const due = next?.dueAt && next.dueAt <= now && !next.text.startsWith("No outreach");
                      return (
                        <tr key={p.id} data-row-select={qs({ sel: p.id })} data-selected={sp.sel === p.id ? "" : undefined} className={sp.sel === p.id ? "is-on" : undefined}>
                          <td className="dir-cb"><input type="checkbox" name="contactIds" value={p.id} aria-label={`Select ${p.fullName}`} /></td>
                          <td>
                            <span className="dir-co" title={[p.email, p.phone].filter(Boolean).join(" · ") || undefined}>
                              <Avatar name={p.fullName} id={p.id} size={30} round />
                              <span className="min-w-0">
                                <Link href={qs({ sel: p.id })} scroll={false}><b>{p.fullName}</b></Link>
                                <small>{p.title ?? "No title"} · <Link href={`/accounts/${p.account.id}`}>{p.account.name}</Link></small>
                              </span>
                            </span>
                          </td>
                          <td className="nowrap">
                            {info && j ? <span title={`${j.sender.name} · ${j.campaign.name}${p.journeys.length > 1 ? ` (+${p.journeys.length - 1} other journey${p.journeys.length > 2 ? "s" : ""})` : ""}`}><Badge color={info.color}>{stageLabel(j.stage, j.followUpCount)}</Badge></span> : <span className="muted">No journey</span>}
                            {j && j.replyCount > 0 && <small className="pp-sub">{j.replyCount} repl{j.replyCount === 1 ? "y" : "ies"}</small>}
                          </td>
                          <td className="pp-eng">{j?.lastEngagement ? <><span title={j.lastEngagement}>{j.lastEngagement}</span><small>{ago(j.lastEngagementAt)}</small></> : <span className="muted">—</span>}</td>
                          <td className={`pp-next${due ? " due" : ""}`}>{next ? next.text : <span className="muted">—</span>}</td>
                          <td className="nowrap">
                            {call.ok && p.phone
                              ? <a href={`tel:${p.phone}`} className="pp-call" title={`Call ${p.phone}`}><Phone size={13} /> Call</a>
                              : <span className="muted" title={call.reason}>No</span>}
                          </td>
                          <td className="pp-rowact">
                            <details className="pf-more">
                              <summary className="btn btn-ghost btn-icon btn-sm" aria-label={`Actions for ${p.fullName}`}><MoreHorizontal size={15} /></summary>
                              <div className="pf-menu" role="menu">
                                <Link href={`/people/${p.id}`}><Eye size={14} /> Open</Link>
                                <Link href={`/people/${p.id}?edit=1`}><Pencil size={14} /> Edit</Link>
                                {p.phone && call.ok && <a href={`tel:${p.phone}`}><Phone size={14} /> Call {p.phone}</a>}
                                <ActionButton action={deletePersonAction.bind(null, p.id)} className="btn" confirm={`Delete ${p.fullName}? Their journeys and history are removed.`}><Trash2 size={14} /> Delete</ActionButton>
                              </div>
                            </details>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <BulkBar name="contactIds" noun={["person", "people"]}>
                {bulkReady ? (
                  <>
                    <select name="action" className="glass-select" defaultValue="" aria-label="Bulk action">
                      <option value="" disabled>Mark as…</option>
                      <option value="connection_sent">Connection Sent</option>
                      <option value="connection_accepted">Connection Accepted</option>
                      <option value="follow_up_sent">Follow-up Sent (+1)</option>
                      <option value="details_shared">Details Shared</option>
                      <optgroup label="Set stage">{JOURNEY_STAGES.map((k) => <option key={k} value={`stage:${k}`}>{STAGE_INFO[k].label}</option>)}</optgroup>
                    </select>
                    <input type="date" name="date" className="glass-input" aria-label="Activity date" defaultValue={now.toISOString().slice(0, 10)} />
                    <SubmitButton className="btn btn-primary btn-sm">Apply</SubmitButton>
                  </>
                ) : (
                  <span className="pp-rule">To log LinkedIn steps, pick one campaign and one sender above.</span>
                )}
              </BulkBar>
            </ActionForm>
          )}
          {sp.sel && <PersonPeek id={sp.sel} close={qs({})} />}
        </div>
      )}

      {view === "list" && <Pager from={(page - 1) * PAGE + 1} to={Math.min(page * PAGE, total)} total={total} prev={page > 1 ? qs({ page: String(page - 1) }) : undefined} next={page < pages ? qs({ page: String(page + 1) }) : undefined} />}
    </Page>
  );
}
