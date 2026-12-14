import { tierLabel } from "@/lib/tier-label";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { CONFIG } from "@/lib/config";
import { activeSeller } from "@/lib/scope";
import { stakeholderMap, targetGroups } from "@/lib/buying-group/stakeholders";
import { ROLES, STATUS_ORDER, contactStatuses, roleCoverage, type CoverageStatus } from "@/lib/buying-group/coverage";
import { EmptyNote, Page, PageHead, Toolbar, ViewTabs } from "@/components/layout/frame";
import { QuickSelect } from "@/components/layout/client";
import { peopleInView } from "@/lib/people";
import { defaultMine, whoAmIHere } from "@/lib/my-role";

export const metadata = { title: "Buying-group coverage" };

const STATUS_WORD: Record<CoverageStatus, string> = { missing: "None found", found: "Found", planned: "Planned", contacted: "Contacted", engaged: "Engaged" };
const SORTS = [
  { value: "gap", label: "Biggest gap" },
  { value: "priority", label: "Priority" },
  { value: "name", label: "Name" },
];
const MAX_DOTS = 5;

type SP = { view?: string; tier?: string; owner?: string; sort?: string };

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
  const view = sp.view === "all" ? "all" : "gaps";
  const sort = SORTS.some((s) => s.value === sp.sort) ? sp.sort! : "gap";

  const where: Prisma.AccountWhereInput = {
    mergedIntoId: null,
    stage: { notIn: ["DISQUALIFIED"] },
    ...(sp.tier ? { tier: sp.tier as "T1" | "T2" | "T3" } : {}),
    ...(owner === "none" ? { ownerId: null } : owner ? { ownerId: owner } : {}),
  };
  const [accounts, owners] = await Promise.all([
    db.account.findMany({ where, orderBy: [{ tier: "asc" }, { intentScore: "desc" }], take: 300, select: { id: true, name: true, tier: true, outreachPausedUntil: true } }),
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
    return { a, cov, grp, gap, next, keyGap: missingKey.length > 0 };
  });
  const gapCount = all.filter((r) => r.keyGap).length;
  let rows = view === "gaps" ? all.filter((r) => r.keyGap) : all;
  const tierRank = (t: string | null) => (t ? ["T1", "T2", "T3"].indexOf(t) : 9);
  rows = [...rows].sort((x, y) =>
    sort === "name" ? x.a.name.localeCompare(y.a.name)
      : sort === "priority" ? tierRank(x.a.tier) - tierRank(y.a.tier) || y.gap - x.gap
        : y.gap - x.gap || tierRank(x.a.tier) - tierRank(y.a.tier));

  const keep = (p: Record<string, string | undefined>) => {
    const next = new URLSearchParams(Object.entries({ tier: sp.tier, owner: sp.owner, sort: sp.sort, view: sp.view, ...p }).filter(([, v]) => v) as [string, string][]);
    return `/accounts/coverage${next.size ? `?${next}` : ""}`;
  };
  const now = new Date();

  return (
    <Page label="Buying-group coverage">
      <PageHead
        eyebrow="Accounts"
        title="Coverage"
        sub={<><b className="tnum">{gapCount}</b> of <span className="tnum">{all.length}</span> companies missing a decision maker or champion</>}
        help="Grey means nobody found yet, not a no."
      />
      <Toolbar views={<ViewTabs label="Coverage views" items={[
        { key: "gaps", label: "Missing a key role", n: gapCount, href: keep({ view: undefined }), on: view === "gaps", title: "No decision maker or no champion found yet" },
        { key: "all", label: "All", n: all.length, href: keep({ view: "all" }), on: view === "all" },
      ]} />}>
        <div className="pf-bar2">
          <QuickSelect f={{ key: "owner", label: "Owner", any: "Anyone", options: [...(meId ? [{ value: meId, label: "Mine" }] : []), { value: "none", label: "No owner" }, ...owners.filter((u) => u.id !== meId).map((u) => ({ value: u.id, label: u.name }))] }} value={sp.owner ?? owner ?? ""} anyValue={defaultMine(here) ? "any" : ""} />
          <QuickSelect f={{ key: "tier", label: "Priority", any: "Any", options: (["T1", "T2", "T3"] as const).map((t) => ({ value: t, label: tierLabel(t) })) }} />
          <QuickSelect f={{ key: "sort", label: "Sort", any: "Biggest gap", options: SORTS.slice(1) }} />
          <span className="cv-legend" aria-label="Legend">
            {[...STATUS_ORDER].reverse().map((s) => <span key={s}><i className={`cv-dot s-${s}`} aria-hidden />{STATUS_WORD[s]}</span>)}
          </span>
        </div>
      </Toolbar>

      <div className="pf-table">
        {rows.length === 0 ? (
          <EmptyNote
            title={view === "gaps" ? "Every company has its key roles" : "No companies match"}
            text={view === "gaps" ? <>Each one has at least a decision maker and a champion. <Link href={keep({ view: "all" })} className="td2-link">See all companies</Link></> : "Try another owner or priority."}
          />
        ) : (
          <div className="table-scroll">
            <table className="dir-table cv-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th title="Stakeholder groups with at least one person: leadership, IT, finance, procurement, operations, data, risk, channel, HR">Groups</th>
                  {ROLES.map((r) => <th key={r.key} title={eligible.includes(r.key) ? "Emailed" : "Shown for context, not emailed"}>{r.label}{!eligible.includes(r.key) && <span className="cv-ctx"> · context</span>}</th>)}
                  <th>Next gap to fill</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ a, cov, grp, next }) => (
                  <tr key={a.id}>
                    <td className="cv-co">
                      <Link href={`/accounts/${a.id}?tab=people`}>{a.name}</Link>
                      <span className="cv-sub">{tierLabel(a.tier)}{a.outreachPausedUntil && a.outreachPausedUntil > now ? " · paused" : ""}</span>
                    </td>
                    <td className="tnum cv-grp" title={grp.rows.map((r) => `${r.group.label}: ${r.people.map((p) => p.fullName).join(", ") || "nobody"}`).join("\n")}>
                      <b>{grp.covered}</b>/{grp.total}{grp.board.length > 0 && <span className="cv-sub"> · board {grp.board.length}</span>}
                    </td>
                    {cov.map((c) => (
                      <td key={c.key}>
                        <Link
                          href={`/accounts/${a.id}?tab=people&bg=table&role=${c.key}`}
                          className="cv-cell"
                          title={c.people.length ? c.people.map((p) => `${p.fullName}: ${STATUS_WORD[p.status].toLowerCase()}`).join("\n") : `No ${c.label.toLowerCase()} found yet`}
                          aria-label={`${c.label}: ${c.people.length ? c.people.map((p) => `${p.fullName}, ${STATUS_WORD[p.status].toLowerCase()}`).join("; ") : "none found"}`}
                        >
                          {c.people.length === 0 ? <i className="cv-dot s-missing" aria-hidden /> : (
                            <>
                              {[...c.people].sort((x, y) => STATUS_ORDER.indexOf(y.status) - STATUS_ORDER.indexOf(x.status)).slice(0, MAX_DOTS).map((p) => <i key={p.id} className={`cv-dot s-${p.status}`} aria-hidden />)}
                              {c.people.length > MAX_DOTS && <span className="cv-more">+{c.people.length - MAX_DOTS}</span>}
                            </>
                          )}
                        </Link>
                      </td>
                    ))}
                    <td>
                      {next
                        ? <Link href={`/accounts/${a.id}?tab=people&bg=table&role=${next.key}`} className={`cv-next${eligible.includes(next.key) ? " key" : ""}`}>{next.label} ▸</Link>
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
