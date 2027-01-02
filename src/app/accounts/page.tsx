import { TIER_SHORT, tierLabel } from "@/lib/tier-label";
import { GetStartedGuide } from "@/components/home/get-started-guide";
import { Sheet } from "@/components/v7-dialog";
import { peopleInView } from "@/lib/people";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { SIZES, accountWhere, type SP } from "@/lib/accounts/filters";
import { COMPANY_STAGES, LEGACY_NAME, LEGACY_TO_STAGE, STAGE_NAME, STAGE_TONE, companyStage, isLegacyStage, stagePickValue, stageWhere } from "@/lib/company-stage";
import { SavedViews } from "@/components/saved-views";
import { BUILT_IN, savedViews } from "@/lib/views";
import { getMe } from "@/lib/me";
import { ArrowDown, ArrowUp, ChevronRight, Columns3, Download, Map as MapIcon, RotateCcw, Table2, Upload } from "lucide-react";
import { db } from "@/lib/db";
import { ensureSellerPacks } from "@/lib/seller";
import { Avatar } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/client";
import { bulkCompaniesAction } from "@/app/actions";
import { ExportTicked, RefreshButton } from "./filters";
import { Page, Pager, Toolbar, ViewTabs, EmptyNote } from "@/components/layout/frame";
import { BulkBar, FilterChips, FilterSidebar, FiltersToggle, QuickSelect, RangeField, SearchField, SelectAllRows, type FilterDef } from "@/components/layout/client";
import { defaultMine, whoAmIHere } from "@/lib/my-role";
import { PriorityMap } from "./priority-map";
import { NewCompany } from "./new-company";
import type { IntentLevel } from "@/components/v2";
import { PeekPanel, closeHref, peekHref } from "@/components/peek/panel";
import { ListKeys } from "@/components/peek/list-keys";
import { humanize } from "@/lib/labels";
import { datesInText, formatDateTime, industryLabel } from "@/lib/plain-text";

export const metadata = { title: "Companies" };

const PAGE = 50;
/** The tier word after the score, as the bulk "Priority…" menu names them. */
/** "25 Dec" this year, "25 Dec 2025" before it. */
const shortDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }), timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata" });
const SORTS = {
  updated: { updatedAt: "desc" },
  name: { name: "asc" },
  employees: { employees: { sort: "desc", nulls: "last" } },
  intent: { intentScore: "desc" },
  priority: { priorityScore: { sort: "desc", nulls: "last" } },
  contacts: { contacts: { _count: "desc" } },
  added: { createdAt: "desc" },
} as const;
type SortKey = keyof typeof SORTS;


/** Every company in one filterable table (docs/design/redesign/02-accounts.md §1). */
export default async function CompaniesPage({ searchParams }: { searchParams: Promise<SP & { cols?: string }> }) {
  await ensureSellerPacks();
  const sp = await searchParams;
  const sort: SortKey = (sp.sort && sp.sort in SORTS ? sp.sort : "priority") as SortKey;
  const dir = sp.dir === "asc" || sp.dir === "desc" ? sp.dir : null;
  const page = Math.max(1, Number(sp.page) || 1);
  const view: "table" | "map" = sp.view === "map" ? "map" : "table";

  // ── What to filter by: options come from the companies themselves ──
  const live = { mergedIntoId: null };
  const [industries, countries, sources, batches, campaigns, owners, techRows] = await Promise.all([
    db.account.groupBy({ by: ["industry"], where: { ...live, industry: { not: null } }, _count: true, orderBy: { _count: { industry: "desc" } }, take: 80 }),
    db.account.groupBy({ by: ["country"], where: { ...live, country: { not: null } }, _count: true, orderBy: { _count: { country: "desc" } }, take: 60 }),
    db.account.groupBy({ by: ["source"], where: live, _count: true, orderBy: { _count: { source: "desc" } }, take: 40 }),
    db.importBatch.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, filename: true }, take: 40 }),
    db.campaign.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    peopleInView(),
    db.account.findMany({ where: { ...live, technologies: { isEmpty: false } }, select: { technologies: true }, take: 5000 }),
  ]);
  const techCount = new Map<string, number>();
  for (const r of techRows) for (const t of r.technologies) techCount.set(t, (techCount.get(t) ?? 0) + 1);
  const technologies = [...techCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 150);

  const meId = (await whoAmIHere()).id;
  // Nine stages, then the three side states. An old link to "Unaware" or "Recycled" adds its own entry.
  const stageOptions: { value: string; label: string }[] = [
    ...COMPANY_STAGES.map((s) => ({ value: s as string, label: STAGE_NAME[s] })),
    ...(isLegacyStage(sp.stage) && !LEGACY_TO_STAGE[sp.stage] ? [{ value: sp.stage, label: LEGACY_NAME[sp.stage] ?? sp.stage }] : []),
  ];
  const filters: FilterDef[] = [
    { key: "industry", label: "Industry", any: "Any industry", options: industries.map((i) => ({ value: i.industry!, label: industryLabel(i.industry!), n: i._count })) },
    { key: "tech", label: "Technology", any: "Any technology", options: technologies.map(([t, n]) => ({ value: t, label: t, n })) },
    { key: "source", label: "Source", any: "Any source", options: sources.map((s) => ({ value: s.source, label: /^[a-z]+([-_][a-z]+)+$/.test(s.source) ? humanize(s.source) : s.source, n: s._count })) },
    { key: "size", label: "Employees", any: "Any size", options: SIZES.map((s) => ({ value: s.value, label: s.label })) },
    { key: "country", label: "Location", any: "Anywhere", options: countries.map((c) => ({ value: c.country!, label: c.country!, n: c._count })) },
    { key: "campaign", label: "LinkedIn campaign", any: "Any campaign", options: campaigns.map((c) => ({ value: c.id, label: c.name })) },
    { key: "owner", label: "Owner", any: "Anyone", options: [...(meId ? [{ value: meId, label: "Mine" }] : []), { value: "none", label: "No owner" }, ...owners.filter((u) => u.id !== meId).map((u) => ({ value: u.id, label: u.name }))] },
    { key: "tier", label: "Priority", any: "Any priority", options: ["T1", "T2", "T3"].map((t) => ({ value: t, label: tierLabel(t) })) },
    { key: "stage", label: "Stage", any: "Any stage", options: stageOptions },
    { key: "list", label: "Import list", any: "Any list", options: batches.map((b) => ({ value: b.id, label: datesInText(b.filename) })) },
    { key: "progress", label: "Progress", any: "Any progress", options: [{ value: "stopped", label: "Stopped: needs a step" }] },
  ];

  // ── The filtered list (same filter as the export) ──
  // Reps start on their own companies ("Mine"); "any" in the address means everyone's.
  const here = await whoAmIHere();
  const ownerEff = sp.owner === "any" ? undefined : sp.owner ?? (defaultMine(here) ? here.id ?? undefined : undefined);
  const eff: SP = { ...sp, owner: ownerEff };
  const q = sp.q?.trim();
  const minIntent = Number(sp.intent) || 0;
  const where = accountWhere(eff);
  const views = await savedViews("companies", (await getMe())?.email ?? null);

  const orderBy = (() => {
    const base = SORTS[sort] as Record<string, unknown>;
    if (!dir) return base;
    // Same shape, direction swapped; "nulls last" stays.
    const flip = (v: unknown): unknown => (typeof v === "string" ? dir : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "nulls" ? x : flip(x)])) : v);
    return flip(base);
  })() as Prisma.AccountOrderByWithRelationInput;

  const [total, rows, stageRows] = await Promise.all([
    db.account.count({ where }),
    db.account.findMany({
      where, orderBy: [orderBy, { name: "asc" }], skip: (page - 1) * PAGE, take: PAGE,
      select: { id: true, name: true, domain: true, industry: true, employees: true, technologies: true, intentScore: true, priorityScore: true, tier: true, stage: true, pipelineStage: true, outreachPausedUntil: true, pipelineStatus: true, lastError: true, source: true, city: true, country: true, lastImportBatchId: true, updatedAt: true, owner: { select: { name: true } }, _count: { select: { contacts: { where: { mergedIntoId: null } } } } },
    }),
    // One count per stage, by the same rule the list filters with (nine stages, then three side states).
    Promise.all(COMPANY_STAGES.map(async (s) => [s, await db.account.count({ where: { AND: [accountWhere({ ...eff, stage: undefined }), stageWhere(s)] } })] as const)),
  ]);
  // Stopped companies on this page, with why (each one needs a person's step).
  const { STOPPED_STATUSES, stopReasons } = await import("@/lib/accounts/stop");
  const stopped = await stopReasons(rows.filter((r) => STOPPED_STATUSES.includes(r.pipelineStatus)));
  const stageN = new Map<string, number>(stageRows);
  const keep = { ...sp, peek: undefined };
  const mapRows = view === "map" ? await db.account.findMany({ where, select: { id: true, name: true, tier: true, fitScore: true, intentReading: true }, take: 300 }) : [];
  const batchName = new Map(batches.map((b) => [b.id, b.filename]));
  const pages = Math.max(1, Math.ceil(total / PAGE));

  const chips = filters.flatMap((f) => (sp[f.key] && sp[f.key] !== "any" ? [{ key: f.key, label: `${f.label}: ${f.options.find((o) => o.value === sp[f.key])?.label ?? sp[f.key]}` }] : []));
  if (minIntent > 0) chips.push({ key: "intent", label: `Intent ≥ ${minIntent}` });
  const FLOW_WORD: Record<string, string> = { imported: "New", qualified: "Qualified", researched: "Researched", contactable: "Ready to contact", contacted: "Contacted", engaged: "Engaged", handoff: "Sales-ready", opportunity: "Opportunity" };
  if (sp.flow && FLOW_WORD[sp.flow]) chips.push({ key: "flow", label: `Reached: ${FLOW_WORD[sp.flow]}` });
  if (sp.added) chips.push({ key: "added", label: `Added on ${sp.added}` });
  if (q) chips.push({ key: "q", label: `Search: ${q}` });
  // Owner, priority and status have their own toolbar controls; views set the rest.
  const QUICK = ["owner", "tier", "stage"];
  const chipList = chips.filter((c) => !QUICK.includes(c.key));
  // Views: All, the built-in ones, then saved ones; each with its count. A view is "on" when the address is exactly it.
  const viewQ = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && !["page", "peek", "cols", "view", "sort", "dir"].includes(k)) as [string, string][]).toString();
  const viewList = [...BUILT_IN.companies, ...views.map((v) => ({ name: v.name, query: v.query }))];
  const viewCounts = await Promise.all(viewList.map((v) => db.account.count({ where: accountWhere({ ...Object.fromEntries(new URLSearchParams(v.query)), owner: ownerEff }) })));
  const allCount = await db.account.count({ where: accountWhere({ owner: ownerEff }) });
  const ownerQ = sp.owner ? `owner=${sp.owner}` : "";
  const withOwner = (qq: string) => `/accounts${[qq, ownerQ].filter(Boolean).length ? `?${[qq, ownerQ].filter(Boolean).join("&")}` : ""}`;
  const sideN = filters.filter((f) => !QUICK.includes(f.key) && sp[f.key]).length + (minIntent > 0 ? 1 : 0);
  const allCols = sp.cols === "all";

  const href = (patch: SP & { cols?: string }) => {
    const next = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/accounts${next.size ? `?${next}` : ""}`;
  };
  const Th = ({ k, children, className }: { k?: SortKey; children: React.ReactNode; className?: string }) => {
    if (!k) return <th className={className}>{children}</th>;
    const on = sort === k;
    const nextDir = on ? (dir === "asc" ? "desc" : dir === "desc" ? "asc" : k === "name" ? "desc" : "asc") : undefined;
    const showAsc = on && (dir === "asc" || (!dir && k === "name"));
    return (
      <th className={className} aria-sort={on ? (showAsc ? "ascending" : "descending") : undefined}>
        <Link href={href({ sort: k, dir: nextDir, page: undefined })} className={`dir-sort${on ? " on" : ""}`} scroll={false}>
          {children}{on && (showAsc ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
        </Link>
      </th>
    );
  };
  const exportHref = `/accounts/export${(() => { const n = new URLSearchParams(Object.entries(eff).filter(([k, v]) => v && !["page", "view", "peek", "cols"].includes(k)) as [string, string][]); return n.size ? `?${n}` : ""; })()}`;

  return (
    <Page className="co-list co7">
      <GetStartedGuide step={(sp as { gs?: string }).gs} />
      <header className="pf-head co7-head">
        <h1 className="page-title">Companies</h1>
        <div className="co7-search"><SearchField placeholder="Search companies" /></div>
        <div className="pf-act">
          <a href={exportHref} className="btn btn-secondary"><Download size={15} aria-hidden /> Export</a>
          <Link href="/import/upload" className="btn btn-secondary"><Upload size={15} aria-hidden /> Import</Link>
          <NewCompany />
        </div>
      </header>

      <Toolbar
        views={<ViewTabs label="Views" items={[
          { key: "all", label: "All", n: allCount, href: withOwner(""), on: !viewQ || viewQ === ownerQ },
          ...viewList.map((v, i) => ({ key: v.name, label: v.name, n: viewCounts[i], href: withOwner(v.query), on: viewQ === [v.query, ownerQ].filter(Boolean).join("&") || viewQ === v.query })),
        ]} />}
      >
        <SavedViews page="companies" builtIn={[]} views={views} />
      </Toolbar>

      <div className="pf-bar2 co7-bar">
        <QuickSelect f={filters.find((f) => f.key === "owner")!} value={sp.owner ?? ownerEff ?? ""} anyValue={defaultMine(here) ? "any" : ""} />
        <QuickSelect f={{ ...filters.find((f) => f.key === "stage")!, options: stageOptions.map((o) => ({ ...o, n: stageN.get(o.value) })) }} value={stagePickValue(sp.stage)} label="Status" />
        <QuickSelect f={filters.find((f) => f.key === "tier")!} />
        <FiltersToggle target="co-layout" active={sideN} />
        {(chips.length > 0 || sp.stage || sp.tier) && <Link href={sp.owner ? `/accounts?owner=${sp.owner}` : "/accounts"} className="co7-reset" scroll={false}>Reset</Link>}
        <span className="pf-count tnum">{total.toLocaleString()} {total === 1 ? "company" : "companies"}</span>
        <span className="pf-bar2-r co7-show" role="group" aria-label="Show as">
          <Link href={href({ view: undefined, peek: undefined })} className={view === "table" ? "on" : undefined} aria-current={view === "table" ? "true" : undefined} scroll={false}><Table2 size={15} aria-hidden /> Table</Link>
          <Link href={href({ view: "map", page: undefined, peek: undefined })} className={view === "map" ? "on" : undefined} aria-current={view === "map" ? "true" : undefined} scroll={false}><MapIcon size={15} aria-hidden /> Map</Link>
          {view === "table" && <Link href={href({ cols: allCols ? undefined : "all" })} className={allCols ? "on" : undefined} aria-pressed={allCols} scroll={false} title={allCols ? "Show fewer columns" : "Show all columns"}><Columns3 size={15} aria-hidden /> Columns</Link>}
          <RefreshButton />
        </span>
      </div>
      <FilterChips chips={chipList} />

      <div className="pf-withside" id="co-layout">
        <FilterSidebar id="co-layout" groups={[
          { label: "Fit", filters: ["industry", "size", "country", "tech"].map((k) => filters.find((f) => f.key === k)!) },
          { label: "Program", filters: ["campaign"].map((k) => filters.find((f) => f.key === k)!) },
          { label: "Source", filters: ["source", "list"].map((k) => filters.find((f) => f.key === k)!) },
          { label: "Signals", filters: ["progress"].map((k) => filters.find((f) => f.key === k)!), extra: <RangeField key="intent" param="intent" label="Minimum intent" /> },
        ]} />
        <div className="pf-withside-main">
      {view === "map" ? (
        <div className="pf-table dir-map"><PriorityMap accounts={mapRows.map((a) => ({ id: a.id, name: a.name, tier: a.tier, fit: a.fitScore, intent: a.intentReading as unknown as { score: number; level: IntentLevel; whyNow: string | null } | null }))} /></div>
      ) : (
        <ActionForm action={bulkCompaniesAction} className="pf-table">
          {rows.length === 0 ? (
            <EmptyNote title="No companies match" text={chipList.length || sp.stage ? "Loosen a filter or clear the search." : "Import a list to get started."} action={chipList.length || sp.stage ? <Link href="/accounts" className="btn btn-secondary btn-sm">Clear filters</Link> : <Link href="/import" className="btn btn-primary btn-sm">Import companies</Link>} />
          ) : (
            <div className="table-scroll">
              <table className="dir-table">
                <thead>
                  <tr>
                    <th className="dir-cb"><SelectAllRows /></th>
                    <Th k="name">Company</Th>
                    <Th k="priority">Priority</Th>
                    <Th>Status</Th>
                    <Th k="intent">Intent</Th>
                    <Th>Owner</Th>
                    {allCols && <Th k="employees">Employees</Th>}
                    {allCols && <Th>Technology</Th>}
                    {allCols && <Th className="dir-wide">Source</Th>}
                    <Th k="contacts">People</Th>
                    <Th k="updated">Updated</Th>
                    <th className="co7-go" aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const intent = Math.round(r.intentScore);
                    const src = r.lastImportBatchId ? batchName.get(r.lastImportBatchId) ?? r.source : r.source;
                    return (
                      <tr key={r.id} data-row-select={peekHref("/accounts", keep, "a", r.id)} data-selected={sp.peek === `a_${r.id}` ? "" : undefined} className={sp.peek === `a_${r.id}` ? "is-on" : undefined}>
                        <td className="dir-cb"><input type="checkbox" name="ids" value={r.id} aria-label={`Select ${r.name}`} /></td>
                        <td>
                          <Link href={peekHref("/accounts", keep, "a", r.id)} scroll={false} className="dir-co">
                            <Avatar name={r.name} id={r.id} size={30} />
                            <span className="min-w-0">
                              <b>{r.name}</b>
                              <small title={r.domain ?? undefined}>{[industryLabel(r.industry), r.employees ? r.employees.toLocaleString() : null].filter(Boolean).join(" · ") || r.domain || "—"}</small>
                              {stopped.has(r.id) && <small className="tm-warn dir-stop" title={stopped.get(r.id)}>Stopped: {(stopped.get(r.id) ?? "").slice(0, 60)}{(stopped.get(r.id) ?? "").length > 60 ? "…" : ""}</small>}
                            </span>
                          </Link>
                        </td>
                        <td className="nowrap co7-pri">{r.priorityScore != null && <b className="tnum">{r.priorityScore}</b>}{r.tier ? <span title={tierLabel(r.tier)}>{TIER_SHORT[r.tier] ?? tierLabel(r.tier)}</span> : r.priorityScore == null ? <span className="muted">—</span> : null}</td>
                        <td className="co7-st">{(() => { const st = companyStage(r); return <span className="co7-stage"><i style={{ background: STAGE_TONE[st] }} aria-hidden />{STAGE_NAME[st]}</span>; })()}</td>
                        <td><span className={`co7-int ${intent >= 70 ? "hot" : intent >= 40 ? "warm" : intent > 0 ? "cool" : ""}`} title={`Intent ${intent} of 100`}><span className="seg" aria-hidden>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={intent > (k - 1) * 20 ? "on" : undefined} />)}</span><span className="tnum">{intent}</span></span></td>
                        <td className="dir-own">{r.owner?.name ?? <span className="muted">No owner</span>}</td>
                        {allCols && <td className="tnum">{r.employees ? r.employees.toLocaleString() : <span className="muted">—</span>}</td>}
                        {allCols && (
                          <td>
                            {r.technologies.length ? (
                              <span className="dir-tech" title={r.technologies.join(", ")}>
                                {r.technologies.slice(0, 2).map((t) => <span key={t}>{t}</span>)}
                                {r.technologies.length > 2 && <em>+{r.technologies.length - 2}</em>}
                              </span>
                            ) : <span className="muted">—</span>}
                          </td>
                        )}
                        {allCols && <td className="dir-src dir-wide" title={src}>{src}</td>}
                        <td className="tnum">{r._count.contacts}</td>
                        <td className="muted tnum nowrap" title={formatDateTime(r.updatedAt)}>{shortDate(r.updatedAt)}</td>
                        <td className="co7-go"><Link href={`/accounts/${r.id}`} aria-label={`Open ${r.name}`}><ChevronRight size={16} aria-hidden /></Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <BulkBar noun={["company", "companies"]}>
            <SubmitButton className="btn btn-secondary btn-sm" name="op" value="research"><RotateCcw size={13} /> Re-research</SubmitButton>
            <select name="ownerId" className="glass-select" aria-label="Owner for ticked companies" defaultValue=""><option value="" disabled>Owner…</option><option value="none">No owner</option>{owners.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            <SubmitButton className="btn btn-secondary btn-sm" name="op" value="owner">Set owner</SubmitButton>
            <select name="tier" className="glass-select" aria-label="Priority for ticked companies" defaultValue=""><option value="" disabled>Priority…</option><option value="T1">Top</option><option value="T2">Mid</option><option value="T3">Broad</option><option value="auto">Automatic</option></select>
            <SubmitButton className="btn btn-secondary btn-sm" name="op" value="priority">Set priority</SubmitButton>
            <Sheet trigger={<>More</>} title="More for ticked companies" triggerClass="btn btn-secondary btn-sm">
                <SubmitButton className="btn" name="op" value="pause">Pause outreach</SubmitButton>
                <SubmitButton className="btn" name="op" value="resume">Resume outreach</SubmitButton>
                <SubmitButton className="btn" name="op" value="customer">Mark customer</SubmitButton>
                <SubmitButton className="btn" name="op" value="competitor">Mark competitor</SubmitButton>
                <ExportTicked />
              </Sheet>
          </BulkBar>
        </ActionForm>
      )}

      {view === "table" && <Pager from={(page - 1) * PAGE + 1} to={Math.min(page * PAGE, total)} total={total} prev={page > 1 ? href({ page: String(page - 1) }) : undefined} next={page < pages ? href({ page: String(page + 1) }) : undefined} />}
        </div>
      </div>
      <PeekPanel peek={sp.peek} close={closeHref("/accounts", sp)} />
      <ListKeys />
    </Page>
  );
}
