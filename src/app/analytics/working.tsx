// "What's working" › Drafting quality: what happens to companies on the way to an approved email,
// and what the team approves, rejects or rewrites. Rows that map to a Brain setting link to it.
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui";
import { Tile, Tiles } from "@/components/layout/frame";
import { BarList } from "@/components/layout/bars";
import type { Working, Row } from "@/lib/insights/working";

export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
export const usd = (n: number | null) => (n == null ? "—" : n < 0.01 && n > 0 ? "<$0.01" : `$${n.toFixed(2)}`);
const hours = (h: number | null) => (h == null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);

/** Written / approved / edited / rejected per group, with the approval rate and an optional Brain link. */
function ApprovalTable({ rows, first, brain }: { rows: Row[]; first: string; brain?: { href: string; label: string } }) {
  if (!rows.length) return <p className="wk-none">No emails reviewed in this period.</p>;
  return (
    <div className="table-scroll">
      <table className="dir-table wk-table">
        <thead><tr><th>{first}</th><th className="r">Written</th><th className="r">Approved</th><th className="r">Edited first</th><th className="r">Rejected</th><th className="r">Approval rate</th>{brain && <th aria-label="Adjust" />}</tr></thead>
        <tbody>{rows.map((r) => {
          const decided = r.approved + r.rejected;
          return (
            <tr key={r.label}>
              <td className="wk-name">{r.label}</td>
              <td className="r tnum">{r.total}</td>
              <td className="r tnum">{r.approved}</td>
              <td className="r tnum">{r.edited}</td>
              <td className="r tnum">{r.rejected}</td>
              <td className="r tnum wk-rate">{decided ? pct(r.approved, decided) : <span className="wk-wait">waiting</span>}</td>
              {brain && <td className="r"><Link href={brain.href} className="wk-adj" title={`Adjust ${r.label} in the Account Brain`}>{brain.label} ▸</Link></td>}
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

/** Reasons with counts, as a short ranked list. */
function Reasons({ items, empty }: { items: { reason: string; count: number }[]; empty: string }) {
  return items.length
    ? <ul className="wk-reasons">{items.map((r) => <li key={r.reason}><span>{r.reason}</span><b className="tnum">{r.count}</b></li>)}</ul>
    : <p className="wk-none">{empty}</p>;
}

export function DraftingTab({ w, words }: { w: Working; words: string }) {
  const d = w.drafts;
  const decided = d.approved + d.rejected;
  // The biggest drop between two steps: where to look first.
  let drop: { from: string; to: string; lost: number } | null = null;
  for (let i = 1; i < w.funnel.length; i++) {
    const lost = w.funnel[i - 1].value - w.funnel[i].value;
    if (lost > 0 && (!drop || lost > drop.lost)) drop = { from: w.funnel[i - 1].label, to: w.funnel[i].label, lost };
  }
  const stopTotal = w.stops.reduce((a, s) => a + s.count, 0);
  return (
    <>
      <Tiles label="Drafting quality">
        <Tile label="Approval rate" value={decided ? pct(d.approved, decided) : "—"} note={decided ? `${d.approved} approved, ${d.rejected} rejected` : "Nothing reviewed yet"} href="/review?type=draft_approval" />
        <Tile label="Approved without edits" value={d.approved ? pct(d.approvedAsIs, d.approved) : "—"} note={`${d.edited} needed edits first`} />
        <Tile label="Held by the checks" value={d.blocked} tone={d.blocked ? "olive" : undefined} note="Never shown for approval" />
        <Tile label="Typical time to decide" value={hours(w.wait.medianHours)} note={w.wait.oldestPendingDays != null ? `Oldest waiting ${w.wait.oldestPendingDays.toFixed(1)} days` : "None waiting"} />
      </Tiles>
      <div className="ov-two">
        <Card title="From company to approved email" sub={drop ? `Biggest drop: ${drop.lost} between “${drop.from}” and “${drop.to}”. Start there.` : `Each step, for companies added or worked on in ${words}`}>
          <BarList items={w.funnel.map((f) => ({ key: f.label, label: f.label, value: f.value, title: f.note }))} empty="No companies worked on in this period." />
          {d.replaced > 0 && <p className="ov-note">{d.replaced} replaced by a fresher version before approval.</p>}
          {w.stops.length > 0 && (
            <details className="wk-why">
              <summary>Why {stopTotal} compan{stopTotal === 1 ? "y" : "ies"} stopped on the way</summary>
              <Reasons items={w.stops} empty="" />
            </details>
          )}
        </Card>
        <Card title="Why emails are rejected" sub="The reason given in Approvals. The writer learns from these.">
          <Reasons items={w.rejections} empty="No rejections in this period." />
        </Card>
      </div>
      <Card title="Which use cases the team approves" sub="By what each email pitched" pad={false} action={<Link href="/brain?s=useCases" className="td2-link">Use cases in the Brain <ArrowRight size={13} /></Link>}>
        <ApprovalTable rows={w.byUseCase} first="Use case" brain={{ href: "/brain?s=useCases", label: "Adjust" }} />
      </Card>
      <Card title="Which email shapes the team approves" sub="By how each email was built (what led)" pad={false}>
        <ApprovalTable rows={w.byShape} first="Shape" />
      </Card>
      <p className="wk-also">
        <span><b className="tnum">{stopTotal}</b> companies stopped before an email · <Link href="/overview" className="td2-link">Where it stops</Link></span>
        <span><b className="tnum">{w.visitors.companies}</b> companies visited your website, <b className="tnum">{w.visitors.waiting}</b> waiting for approval, <b className="tnum">{w.visitors.added}</b> added · <Link href="/import/apollo" className="td2-link">Website visitors</Link></span>
      </p>
    </>
  );
}
