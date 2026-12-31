import { tierLabel } from "@/lib/tier-label";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { CONFIG } from "@/lib/config";
import { activeSeller } from "@/lib/scope";
import { stakeholderMap, targetGroups } from "@/lib/buying-group/stakeholders";
import { ROLES, STATUS_ORDER, contactStatuses, roleCoverage, type CoverageStatus } from "@/lib/buying-group/coverage";
import { ArrowRight, Check, ChevronRight } from "lucide-react";
import { EmptyNote, Page, ViewTabs } from "@/components/layout/frame";
import { QuickSelect, SearchField } from "@/components/layout/client";
import { Avatar } from "@/components/ui";
import { peopleInView } from "@/lib/people";
import { defaultMine, whoAmIHere } from "@/lib/my-role";

export const metadata = { title: "Buying-group coverage" };

const STATUS_WORD: Record<CoverageStatus, string> = { missing: "None found", found: "Found", planned: "Planned", contacted: "Contacted", engaged: "Engaged" };
const SORTS = [
  { value: "gap", label: "Biggest gap" },
  { value: "priority", label: "Priority" },
  { value: "name", label: "Name" },
];

type SP = { view?: string; tier?: string; owner?: string; sort?: string; q?: string };
const VIEWS = ["gaps", "dm", "champion", "covered", "all"] as const;

/**
 * Buying-group coverage across companies, as a dot matrix: one dot per person, coloured by how far
 * they've got (found → planned → contacted → engaged). Opens on the companies missing a key role,
 * biggest gap first, with a link straight to the role to fill.
 */
export default async function CoveragePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const here = await whoAmIHere();
  const meId = here.id;
  const owner = sp.owner === "any" ? undefined : sp.owner ?? (defaultMine(here) ? meId ?? undefined : undefined);
  const view = (VIEWS as readonly string[]).includes(sp.view ?? "") ? (sp.view as (typeof VIEWS)[number]) : "gaps";
  const sort = SORTS.some((s) => s.value === sp.sort) ? sp.sort! : "gap";

  const where: Prisma.AccountWhereInput = {
    mergedIntoId: null,
    stage: { notIn: ["DISQUALIFIED"] },
    ...(sp.tier ? { tier: sp.tier as "T1" | "T2" | "T3" } : {}),
    ...(owner === "none" ? { ownerId: null } : owner ? { ownerId: owner } : {}),
    ...(sp.q ? { name: { contains: sp.q, mode: "insensitive" as const } } : {}),
  };
  const [accounts, owners] = await Promise.all([
    db.account.findMany({ where, orderBy: [{ tier: "asc" }, { intentScore: "desc" }], take: 300, select: { id: true, name: true, tier: true, industry: true, outreachPausedUntil: true, owner: { select: { name: true } } } }),
    peopleInView(),
  ]);
  const byAccount = await contactStatuses(accounts.map((a) => a.id));
  // Stakeholder groups covered per company, from the client in view's own brain.
  const groups = targetGroups((await activeSeller()).personas.flatMap((p) => p.functions));
  const titles = await db.contact.findMany({ where: { accountId: { in: accounts.map((a) => a.id) }, mergedIntoId: null }, select: { id: true, accountId: true, fullName: true, title: true, titleNormalized: true, buyingRole: true, stakeholderType: true, discoveredBy: true } });
  const eligible = CONFIG.readiness.eligibleRoles as readonly string[];

  const all = accounts.map((a) => {
    const cov = roleCoverage(byAccount.get(a.id) ?? []);
    const grp = stakeholderMap(titles.filter((t) => t.accountId === a.id).map((t) => ({ ...t, title: t.titleNormalized ?? t.title })), groups);
    const missingKey = cov.filter((c) => eligible.includes(c.key) && c.status === "missing");
    const missingAny = cov.filter((c) => c.status === "missing");
    // Key roles count double: they're the ones emailed.
    const gap = missingKey.length * 2 + missingAny.length;
    const next = missingKey[0] ?? missingAny[0] ?? null;
    const noDm = cov.some((c) => c.key === "decision_maker" && c.status === "missing");
    const noChamp = cov.some((c) => c.key === "champion" && c.status === "missing");
    return { a, cov, grp, gap, next, keyGap: missingKey.length > 0, noDm, noChamp };
  });
  const gapCount = all.filter((r) => r.keyGap).length;
  const dmCount = all.filter((r) => r.noDm).length;
  const champCount = all.filter((r) => !r.noDm && r.noChamp).length;
  const coveredCount = all.filter((r) => !r.keyGap).length;
  let rows = view === "gaps" ? all.filter((r) => r.keyGap) : view === "dm" ? all.filter((r) => r.noDm) : view === "champion" ? all.filter((r) => !r.noDm && r.noChamp) : view === "covered" ? all.filter((r) => !r.keyGap) : all;
  const tierRank = (t: string | null) => (t ? ["T1", "T2", "T3"].indexOf(t) : 9);
  rows = [...rows].sort((x, y) =>
    sort === "name" ? x.a.name.localeCompare(y.a.name)
      : sort === "priority" ? tierRank(x.a.tier) - tierRank(y.a.tier) || y.gap - x.gap
        : y.gap - x.gap || tierRank(x.a.tier) - tierRank(y.a.tier));

  const keep = (p: Record<string, string | undefined>) => {
    const next = new URLSearchParams(Object.entries({ tier: sp.tier, owner: sp.owner, sort: sp.sort, view: sp.view, q: sp.q, ...p }).filter(([, v]) => v) as [string, string][]);
    return `/accounts/coverage${next.size ? `?${next}` : ""}`;
  };
  const now = new Date();

  const pct = all.length ? Math.round((coveredCount / all.length) * 100) : 0;
  const filtered = Boolean(sp.tier || sp.q || sp.sort || (sp.owner && sp.owner !== "any"));

  return (
    <Page label="Buying-group coverage" className="cv7">
      <header className="pf-head cv7-head">
        <div>
          <h1 className="page-title">Coverage</h1>
          <p className="cv7-sum"><b className="tnum">{gapCount} {gapCount === 1 ? "company" : "companies"}</b> need a decision maker or a champion. <span className="muted">Grey means nobody found yet, not a no.</span></p>
        </div>
        <div className="cv7-right">
          <span className="cv7-pct tnum"><b>{pct}%</b> covered</span>
          <span className="cv7-of tnum">{coveredCount} of {all.length}</span>
          <Link href="/people" className="btn btn-primary">View people <ArrowRight size={16} aria-hidden /></Link>
        </div>
      </header>

      <ViewTabs label="Coverage views" items={[
        { key: "gaps", label: "Missing a key role", n: gapCount, href: keep({ view: undefined }), on: view === "gaps", title: "No decision maker or no champion found yet" },
        { key: "dm", label: "Decision maker first", n: dmCount, href: keep({ view: "dm" }), on: view === "dm" },
        { key: "champion", label: "Champion first", n: champCount, href: keep({ view: "champion" }), on: view === "champion" },
        { key: "covered", label: "Covered", n: coveredCount, href: keep({ view: "covered" }), on: view === "covered" },
        { key: "all", label: "All", n: all.length, href: keep({ view: "all" }), on: view === "all" },
      ]} />

      <div className="pf-bar2 cv7-bar">
        <SearchField placeholder="Search companies" />
        <QuickSelect f={{ key: "owner", label: "Owner", any: "Anyone", options: [...(meId ? [{ value: meId, label: "Mine" }] : []), { value: "none", label: "No owner" }, ...owners.filter((u) => u.id !== meId).map((u) => ({ value: u.id, label: u.name }))] }} value={sp.owner ?? owner ?? ""} anyValue={defaultMine(here) ? "any" : ""} />
        <QuickSelect f={{ key: "tier", label: "Priority", any: "Any", options: (["T1", "T2", "T3"] as const).map((t) => ({ value: t, label: tierLabel(t) })) }} />
        <QuickSelect f={{ key: "sort", label: "Sort", any: "Biggest gap", options: SORTS.slice(1) }} />
        {filtered && <Link href={view === "gaps" ? "/accounts/coverage" : `/accounts/coverage?view=${view}`} className="co7-reset">Reset</Link>}
        <span className="pf-bar2-r"><span className="pf-count tnum">{rows.length} {rows.length === 1 ? "company" : "companies"}</span></span>
      </div>

      <div className="pf-table">
        {rows.length === 0 ? (
          <EmptyNote
            title={view === "gaps" && !sp.q ? "Every company has its key roles" : "No companies match"}
            text={view === "gaps" && !sp.q ? <>Each one has at least a decision maker and a champion. <Link href={keep({ view: "all" })} className="td2-link">See all companies</Link></> : "Try another owner or priority."}
          />
        ) : (
          <div className="table-scroll">
            <table className="dir-table cv-table cv7-table">
              <thead>
                <tr>
                  <th>Company</th>
                  {ROLES.map((r) => <th key={r.key} title={eligible.includes(r.key) ? "Emailed" : "Shown for context, not emailed"}>{r.label}{!eligible.includes(r.key) && <span className="cv-ctx"> · context</span>}</th>)}
                  <th title="Stakeholder groups with at least one person: leadership, IT, finance, procurement, operations, data, risk, channel, HR">Groups</th>
                  <th>Owner</th>
                  <th>Next step</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ a, cov, grp, next }) => (
                  <tr key={a.id}>
                    <td>
                      <Link href={`/accounts/${a.id}?tab=people`} className="cv7-co">
                        <Avatar name={a.name} id={a.id} size={34} round />
                        <span><b>{a.name}</b><small>{[tierLabel(a.tier) || a.industry, a.outreachPausedUntil && a.outreachPausedUntil > now ? "paused" : null].filter(Boolean).join(" · ")}</small></span>
                      </Link>
                    </td>
                    {cov.map((c) => {
                      const best = [...c.people].sort((x, y) => STATUS_ORDER.indexOf(y.status) - STATUS_ORDER.indexOf(x.status))[0];
                      return (
                        <td key={c.key}>
                          <Link
                            href={`/accounts/${a.id}?tab=people&bg=table&role=${c.key}`}
                            className={`cv7-cell${c.people.length ? " ok" : ""}${eligible.includes(c.key) ? "" : " ctx"}`}
                            title={c.people.length ? c.people.map((p) => `${p.fullName}: ${STATUS_WORD[p.status].toLowerCase()}`).join("\n") : `No ${c.label.toLowerCase()} found yet`}
                            aria-label={`${c.label}: ${c.people.length ? c.people.map((p) => `${p.fullName}, ${STATUS_WORD[p.status].toLowerCase()}`).join("; ") : "none found"}`}
                          >
                            {c.people.length === 0 ? <><i aria-hidden />Missing</> : <><Check size={15} aria-hidden />{c.people.length} identified{best && best.status !== "found" && <small>{STATUS_WORD[best.status]}</small>}</>}
                          </Link>
                        </td>
                      );
                    })}
                    <td className="tnum cv-grp" title={grp.rows.map((r) => `${r.group.label}: ${r.people.map((p) => p.fullName).join(", ") || "nobody"}`).join("\n")}>
                      {grp.covered} / {grp.total}{grp.board.length > 0 && <span className="cv-sub"> · board {grp.board.length}</span>}
                    </td>
                    <td className="nowrap">{a.owner?.name ?? <span className="muted">Unassigned</span>}</td>
                    <td>
                      {next
                        ? <Link href={`/accounts/${a.id}?tab=people&bg=table&role=${next.key}`} className={`cv7-next${eligible.includes(next.key) ? " key" : ""}`}>Find a{/^[aeiou]/i.test(next.label) ? "n" : ""} {next.label.toLowerCase()} <ChevronRight size={15} aria-hidden /></Link>
                        : <span className="cv-sub">Fully covered</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Page>
  );
}
