import Link from "next/link";
import { peopleInView } from "@/lib/people";
import { PeekPanel, closeHref, peekHref } from "@/components/peek/panel";
import type { OppStage } from "@prisma/client";
import { AlertTriangle, ArrowDown, ArrowUp, Columns3, List, MoreHorizontal, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { ActionForm, Modal, SubmitButton } from "@/components/client";
import { OppMoveItems } from "@/components/opp-mover";
import { Avatar, date, money } from "@/components/ui";
import { EmptyNote, Page, PageHead, Seg, Tile, Tiles } from "@/components/layout/frame";
import { QuickSelect, SearchField } from "@/components/layout/client";
import { defaultMine, whoAmIHere } from "@/lib/my-role";
import { createOpportunityAction, setDealDetailsAction } from "../../actions";
import { LIKELIHOOD, attention } from "@/lib/crm/opportunities";
import { plural } from "@/lib/plain-text";

export const metadata = { title: "Deals" };

const COLUMNS: { id: OppStage; label: string; tone: string }[] = [
  { id: "discovery", label: "Discovery", tone: "muted" },
  { id: "qualification", label: "Qualification", tone: "lilac" },
  { id: "proposal", label: "Proposal", tone: "jade" },
  { id: "negotiation", label: "Negotiation", tone: "olive" },
  { id: "won", label: "Won", tone: "jade" },
  { id: "lost", label: "Lost", tone: "rose" },
];
const ORDER = Object.fromEntries(COLUMNS.map((c, i) => [c.id, i])) as Record<OppStage, number>;

type SP = { account?: string; peek?: string; owner?: string; view?: string; attn?: string; q?: string; sort?: string; dir?: string };
type SortKey = "value" | "close" | "stage" | "owner";

/** Deals (docs/design/redesign/01-engage.md §5): the board to scan, the list to sort, and what needs attention. */
export default async function OpportunitiesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { account, peek } = sp;
  const keep = { account, view: sp.view, owner: sp.owner, attn: sp.attn, q: sp.q };
  const here = await whoAmIHere();
  // Reps start on their own deals ("Mine"); "any" in the address means everyone's.
  const owner = sp.owner === "any" ? undefined : sp.owner ?? (defaultMine(here) ? here.id ?? undefined : undefined);
  const q = sp.q?.trim();
  const [all, accounts, owners] = await Promise.all([
    db.opportunity.findMany({
      where: { ...(account ? { accountId: account } : {}), ...(owner === "none" ? { ownerId: null } : owner ? { ownerId: owner } : {}), ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { account: { name: { contains: q, mode: "insensitive" } } }] } : {}) },
      include: { account: true, owner: true }, orderBy: { updatedAt: "desc" },
    }),
    db.account.findMany({ where: { mergedIntoId: null, relationship: { not: "competitor" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    peopleInView({ where: { opportunities: { some: {} } } }).catch(() => [] as { id: string; name: string }[]),
  ]);
  const now = new Date();
  // The tiles always describe the deals in scope (owner, account, search), not the attention filter.
  const open = all.filter((o) => !["won", "lost"].includes(o.stage));
  const won = all.filter((o) => o.stage === "won");
  const lost = all.filter((o) => o.stage === "lost");
  const abm = open.filter((o) => o.source === "abm");
  const winRate = won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 100) : 0;
  const weighted = open.reduce((a, o) => a + o.amountUsd * (LIKELIHOOD[o.stage] ?? 0), 0);
  const needs = open.filter((o) => attention(o, now)).length;
  const attn = sp.attn === "1";
  const opps = attn ? all.filter((o) => attention(o, now)) : all;
  const view = sp.view === "list" ? "list" : "board";

  const href = (patch: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, peek: undefined, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/crm/opportunities${p.size ? `?${p}` : ""}`;
  };
  const meId = here.id;

  // A card's ⋯: move it, or set the close date when it has none (the same actions as before).
  const cardMenu = (o: (typeof opps)[number]) => (
    <details className="pf-more op-more">
      <summary className="btn btn-ghost btn-icon btn-sm" aria-label={`Actions for ${o.name}`}><MoreHorizontal size={15} /></summary>
      <div className="pf-menu" role="menu">
        {!o.closeDate && !o.closedAt && (
          <ActionForm action={setDealDetailsAction.bind(null, o.id)} className="op-setdate2">
            <label htmlFor={`cd-${o.id}`}>Set close date</label>
            <span><input id={`cd-${o.id}`} type="date" name="closeDate" className="glass-input" required /><SubmitButton className="op-save">Save</SubmitButton></span>
          </ActionForm>
        )}
        {!["won", "lost"].includes(o.stage) && <OppMoveItems id={o.id} stage={o.stage} />}
        <Link href={peekHref("/crm/opportunities", keep, "a", o.accountId)} scroll={false}>Preview the company</Link>
        <Link href={`/accounts/${o.accountId}?tab=crm`}>Open the company&apos;s deals</Link>
      </div>
    </details>
  );

  // ── List view: sortable by value, close date, stage and owner ──
  const sort = (["value", "close", "stage", "owner"].includes(sp.sort ?? "") ? sp.sort : "value") as SortKey;
  const asc = sp.dir ? sp.dir === "asc" : sort === "close" || sort === "stage" || sort === "owner";
  const key = (o: (typeof opps)[number]): number | string => sort === "value" ? o.amountUsd : sort === "close" ? (o.closedAt ?? o.closeDate)?.getTime() ?? Number.MAX_SAFE_INTEGER : sort === "stage" ? ORDER[o.stage] : (o.owner?.name ?? "~");
  const rows = [...opps].sort((a, b) => { const x = key(a), y = key(b); const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y)); return asc ? c : -c; });
  const Th = ({ k, children }: { k: SortKey; children: React.ReactNode }) => {
    const on = sort === k;
    return <th aria-sort={on ? (asc ? "ascending" : "descending") : undefined}><Link href={href({ sort: k, dir: on ? (asc ? "desc" : "asc") : undefined })} scroll={false} className={`dir-sort${on ? " on" : ""}`}>{children}{on && (asc ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}</Link></th>;
  };

  return (
    <Page className="op-page">
      <PeekPanel peek={peek} close={closeHref("/crm/opportunities", keep)} />
      <PageHead
        eyebrow="Engage"
        title="Deals"
        help="Opening a deal moves the account to Opportunity and pauses automated outreach. Closed-lost goes to the watchlist and is recycled after 90 days."
        actions={
          <Modal trigger={<><Plus size={16} /> New deal</>} title="Create a deal" eyebrow="Pipeline" triggerClass="btn btn-primary">
            <ActionForm action={createOpportunityAction} className="grid gap-3">
              <div><label className="field-label" htmlFor="oa">Account</label><select id="oa" name="accountId" required className="glass-select" defaultValue={account ?? ""}><option value="" disabled>Choose an account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
              <div><label className="field-label" htmlFor="on">Name</label><input id="on" name="name" required className="glass-input" placeholder="Platform — annual" /></div>
              <div className="grid grid-cols-3 gap-3">
                <div><label className="field-label" htmlFor="oam">Amount (USD)</label><input id="oam" name="amountUsd" inputMode="numeric" className="glass-input" placeholder="50000" /></div>
                <div><label className="field-label" htmlFor="os">Stage</label><select id="os" name="stage" className="glass-select">{COLUMNS.slice(0, 4).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
                <div><label className="field-label" htmlFor="oc">Close date</label><input id="oc" name="closeDate" type="date" className="glass-input" /></div>
              </div>
              <div className="flex justify-end"><SubmitButton>Create</SubmitButton></div>
            </ActionForm>
          </Modal>
        }
      />

      <Tiles label="Pipeline">
        <Tile tone="jade" label="Open pipeline" value={money(open.reduce((a, o) => a + o.amountUsd, 0))} note={`${open.length} open · ${money(Math.round(weighted))} weighted`} />
        <Tile tone="lilac" label="ABM-sourced" value={money(abm.reduce((a, o) => a + o.amountUsd, 0))} note={`${plural(abm.length, "deal")} from the program`} />
        <Tile tone="jade" label="Won" value={money(won.reduce((a, o) => a + o.amountUsd, 0))} note={plural(won.length, "deal")} />
        <Tile tone="olive" label="Win rate" value={`${winRate}%`} note={`${won.length} won · ${lost.length} lost`} />
      </Tiles>

      <div className="pf-bar2 op-bar">
        <Seg label="Show as" items={[{ key: "board", label: <><Columns3 size={13} /> Board</>, href: href({ view: undefined }), on: view === "board" }, { key: "list", label: <><List size={13} /> List</>, href: href({ view: "list" }), on: view === "list" }]} />
        <SearchField placeholder="Search deal or company" />
        <QuickSelect f={{ key: "owner", label: "Owner", any: "Everyone", options: [...(meId ? [{ value: meId, label: "Mine" }] : []), ...owners.filter((u) => u.id !== meId).map((u) => ({ value: u.id, label: u.name })), { value: "none", label: "No owner" }] }} value={sp.owner ?? owner ?? ""} anyValue={defaultMine(here) ? "any" : ""} />
        <Link href={href({ attn: attn ? undefined : "1" })} scroll={false} className={`op-attn${attn ? " on" : ""}`} aria-pressed={attn} title="Close date passed or missing, no owner, or no change in 21 days">
          <AlertTriangle size={13} aria-hidden /> Needs attention <span className="tnum">{needs}</span>
        </Link>
        <span className="pf-bar2-r"><span className="pf-count tnum">{opps.length} deal{opps.length === 1 ? "" : "s"}</span></span>
      </div>
      {account && <p className="op-scope">Filtered to one account · <Link href={href({ account: undefined })}>show all</Link></p>}

      {opps.length === 0 ? (
        <div className="pf-table"><EmptyNote title={attn ? "Nothing needs attention" : "No deals here"} text={attn ? "Every open deal has an owner, a close date in the future and recent activity." : "Create one with New deal, or loosen the filters."} /></div>
      ) : view === "board" ? (
        <div className="op-board2">
          {COLUMNS.map((col) => {
            const items = opps.filter((o) => o.stage === col.id);
            const flagged = items.filter((o) => attention(o, now)).length;
            return (
              <section key={col.id} className={`op-col2${items.length ? "" : " empty"}`} aria-label={col.label}>
                <header>
                  <span className={`op-t ${col.tone}`}><i />{col.label}</span>
                  <small className="tnum">{money(items.reduce((a, o) => a + o.amountUsd, 0))} · {items.length}{flagged > 0 && <b title={`${flagged} need attention`}> · ⚠ {flagged}</b>}</small>
                </header>
                <div className="op-cards">
                  {items.map((o) => {
                    const warn = attention(o, now);
                    return (
                      <article key={o.id} className={`op-card2${warn ? " warn" : ""}`}>
                        <div className="op-c-top">
                          <Avatar name={o.account.name} id={o.account.id} size={22} />
                          <Link href={peekHref("/crm/opportunities", keep, "a", o.accountId)} scroll={false} className="op-acct">{o.account.name}</Link>
                          {cardMenu(o)}
                        </div>
                        <h3 title={o.name}>{o.name}</h3>
                        <div className="op-c-amt"><b className="tnum">{money(o.amountUsd)}</b>{o.source !== "abm" && <span className="op-src">{o.source}</span>}</div>
                        <p className="op-c-meta">{o.owner?.name ?? "No owner"} · {o.closedAt ? `closed ${date(o.closedAt)}` : o.closeDate ? `close ${date(o.closeDate)}` : <span className="op-nodate">⚠ no close date</span>}</p>
                        {warn && o.closeDate && <p className="op-c-warn" title={warn}>⚠ {warn}</p>}
                        {o.lostReason && <p className="op-lost">{o.lostReason}</p>}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="pf-table">
          <div className="table-scroll">
            <table className="dir-table op-table">
              <thead><tr><th>Deal</th><Th k="stage">Stage</Th><Th k="value">Value</Th><Th k="close">Close date</Th><Th k="owner">Owner</Th><th>Attention</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((o) => {
                  const warn = attention(o, now);
                  const col = COLUMNS[ORDER[o.stage]];
                  return (
                    <tr key={o.id}>
                      <td><span className="dir-co"><Avatar name={o.account.name} id={o.account.id} size={28} /><span className="min-w-0"><b>{o.name}</b><small><Link href={peekHref("/crm/opportunities", keep, "a", o.accountId)} scroll={false}>{o.account.name}</Link>{o.source !== "abm" ? ` · ${o.source}` : ""}</small></span></span></td>
                      <td className="nowrap"><span className={`op-t ${col.tone}`}><i />{col.label}</span></td>
                      <td className="tnum nowrap">{money(o.amountUsd)}</td>
                      <td className="nowrap">{o.closedAt ? `closed ${date(o.closedAt)}` : o.closeDate ? date(o.closeDate) : <span className="op-nodate">No close date</span>}</td>
                      <td className="dir-own">{o.owner?.name ?? <span className="muted">No owner</span>}</td>
                      <td className="op-l-warn">{warn ?? <span className="muted">—</span>}</td>
                      <td className="op-l-act">{cardMenu(o)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Page>
  );
}
