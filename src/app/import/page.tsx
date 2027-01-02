import Link from "next/link";
import { GetStartedGuide } from "@/components/home/get-started-guide";
import { ArrowRight, FileSpreadsheet, MousePointerClick, ScanSearch, Shapes } from "lucide-react";
import { ago } from "@/components/ui";
import { db } from "@/lib/db";
import { ensureSellerPacks } from "@/lib/seller";
import { activeSellerId } from "@/lib/scope";
import { IMPORT_PAGES } from "@/lib/nav";
import { EmptyNote, Page, PageHead } from "@/components/layout/frame";
import { SearchField } from "@/components/layout/client";

export const metadata = { title: "All ways in" };

/** When to use each way in: the situation you are in, then what happens. */
const WHEN: Record<string, { when: string; what: string; go: string }> = {
  "/import/upload": { when: "You have a list of names or websites", what: "Map your columns, preview, import. Re-uploads update records and never duplicate them.", go: "Upload" },
  "/import/describe": { when: "You know the profile, not the names", what: "Describe the companies in plain words. Criteria are drafted for you to check, then matches wait for your approval.", go: "Describe" },
  "/import/lookalikes": { when: "You have a best customer", what: "Enter one website. Companies with the same business model are found and scored, and wait for your approval.", go: "Find" },
  "/import/apollo": { when: "Companies are already looking at you", what: "Companies visiting your website. Find the right people, then add the ones you want to the pipeline.", go: "Open" },
};

/** Card icons, as in the v7 reference (the rail keeps its own). */
const ICON: Record<string, typeof Shapes> = { "/import/upload": FileSpreadsheet, "/import/describe": ScanSearch, "/import/lookalikes": Shapes, "/import/apollo": MousePointerClick };

type Stats = Partial<Record<"accountsCreated" | "accountsUpdated" | "accountsUnchanged" | "contactsCreated" | "contactsUpdated" | "contactsUnchanged", number>>;

/** Prospecting hub: choose a way in by situation, see what is waiting, and what each import led to. */
export default async function ImportHub({ searchParams }: { searchParams: Promise<{ q?: string; gs?: string }> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  await ensureSellerPacks();
  const sid = await activeSellerId();
  const apollo = (await (await import("@/lib/admin/needs")).needs(["apollo"])).ok;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [searched, lookalikes, visitors, market, added30, batches] = await Promise.all([
    db.prospectSuggestion.count({ where: { sellerId: sid, origin: "discovery", status: "new" } }),
    db.prospectSuggestion.count({ where: { sellerId: sid, origin: "lookalike", status: "new" } }),
    db.prospectSuggestion.count({ where: { sellerId: sid, origin: "website_visitor", status: "new" } }),
    db.prospectSuggestion.count({ where: { sellerId: sid, origin: { notIn: ["discovery", "lookalike", "website_visitor"] }, status: "new" } }),
    db.account.count({ where: { createdAt: { gte: since }, mergedIntoId: null } }),
    db.importBatch.findMany({ where: q ? { OR: [{ filename: { contains: q, mode: "insensitive" } }, { campaign: { name: { contains: q, mode: "insensitive" } } }, { sender: { name: { contains: q, mode: "insensitive" } } }] } : {}, orderBy: { createdAt: "desc" }, take: 25, include: { campaign: { select: { name: true } }, sender: { select: { name: true } } } }),
  ]);
  const extras = await (await import("@/lib/extras")).showExtras();
  const waitingOf: Record<string, number> = { "/import/describe": searched, "/import/lookalikes": lookalikes, "/import/apollo": visitors };
  const waiting = searched + lookalikes + visitors + market;
  const firstWaiting = [["/import/describe", searched], ["/import/lookalikes", lookalikes], ["/import/apollo", visitors], ["/discover", market]].find(([, n]) => Number(n) > 0)?.[0] as string | undefined;
  const ways = IMPORT_PAGES.filter((p) => extras || !p.extra);

  return (
    <Page className="ih2">
      <GetStartedGuide step={sp.gs} />
      <PageHead
        eyebrow="Prospecting"
        title="Bring companies in"
        sub={
          <>
            <span className="tnum">{added30.toLocaleString()}</span> {added30 === 1 ? "company" : "companies"} added in the last 30 days
            {waiting > 0 && firstWaiting && <> · <Link href={firstWaiting} className="vz-link"><span className="tnum">{waiting}</span> waiting for your approval ›</Link></>}
          </>
        }
      />

      <section className="ih2-ways" aria-label="Ways in">
        {ways.map((p) => {
          const w = WHEN[p.href] ?? { when: p.label, what: p.blurb, go: "Open" };
          const n = waitingOf[p.href] ?? 0;
          const Icon = ICON[p.href] ?? p.icon;
          const off = p.href === "/import/apollo" && !apollo;
          return (
            <Link key={p.href} href={p.href} className="ih2-way">
              <span className="ih2-ic" aria-hidden><Icon size={18} /></span>
              <span className="ih2-name"><b>{p.label}</b><small>{w.when}</small></span>
              <span className="ih2-what">{w.what}</span>
              <span className="ih2-st">
                {off ? <span className="ih2-tag">Not connected</span> : n > 0 ? <span className="ih2-tag on"><span className="tnum">{n}</span> to approve</span> : null}
              </span>
              <span className="ih2-go">{w.go} <ArrowRight size={14} aria-hidden /></span>
            </Link>
          );
        })}
      </section>

      <section aria-labelledby="ih2-recent" id="history">
        <div className="ih2-sh">
          <h2 id="ih2-recent" className="ih2-h">Recent imports</h2>
          <span className="muted text-sm">What each file added and updated</span>
        </div>
        <div className="pf-bar2 ih7-bar">
          <SearchField placeholder="Search past imports" />
          <span className="pf-bar2-r"><span className="pf-count tnum">{batches.length} shown</span>{q && <Link href="/import#history" className="co7-reset">Reset</Link>}</span>
        </div>
        <div className="pf-table">
          {batches.length === 0 && q ? (
            <EmptyNote title="No imports match" text="Try a file, campaign or sender name." />
          ) : batches.length === 0 ? (
            <EmptyNote title="Nothing imported yet" text="Upload a file to bring in your first companies." action={<Link href="/import/upload" className="btn btn-primary btn-sm">Upload a file</Link>} />
          ) : (
            <div className="table-scroll">
              <table className="data ih2-t">
                <thead>
                  <tr><th>File</th><th>Campaign · sender</th><th className="num">Rows</th><th className="num">Companies new</th><th className="num">Updated</th><th className="num">Unchanged</th><th className="num">People new</th><th className="num">Rejected</th><th>Status</th><th>When</th></tr>
                </thead>
                <tbody>
                  {batches.map((b) => {
                    const s = b.stats as Stats;
                    const errs = (b.errors as { row: number; error: string }[] | null) ?? [];
                    return (
                      <tr key={b.id}>
                        <td className="strong"><span className="ih2-file" title={b.filename}>{b.filename}</span>{b.source !== "csv" && <small className="muted"> · {b.source}</small>}</td>
                        <td className="text-xs">{b.campaign?.name ?? "—"}{b.sender?.name && <div className="muted">{b.sender.name}</div>}</td>
                        <td className="num tnum">{b.rows}</td>
                        <td className="num tnum">{s.accountsCreated ?? 0}</td>
                        <td className="num tnum">{s.accountsUpdated ?? 0}</td>
                        <td className="num tnum muted">{s.accountsUnchanged ?? 0}</td>
                        <td className="num tnum">{s.contactsCreated ?? 0}</td>
                        <td className="num tnum" title={errs.slice(0, 10).map((e) => `Row ${e.row}: ${e.error}`).join("\n") || undefined}>{b.rejected ? <span className="ih2-bad">{b.rejected}</span> : 0}</td>
                        <td><span className={`ih-st ${b.status}`}>{b.status === "done" ? "Done" : b.status === "failed" ? "Failed" : b.status === "processing" ? `Researching ${b.processed}/${b.toProcess}` : "Uploading"}</span></td>
                        <td className="muted whitespace-nowrap text-xs">{ago(b.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </Page>
  );
}
