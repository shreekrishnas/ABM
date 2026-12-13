import Link from "next/link";
import { ActionButton } from "@/components/client";
import { NeedsStrip } from "@/components/needs-strip";
import { mapLimit } from "@/lib/concurrency";
import { JobNote } from "@/components/job-note";
import { needs } from "@/lib/admin/needs";
import { Card, PageHeader } from "@/components/ui";
import { SuggestionReview } from "@/components/import-layers";
import { ensureSellerPacks } from "@/lib/seller";
import { fetchApolloVisitorsAction } from "@/app/discover/actions";
import { companyFacts, customerCheck, earliestVisit, listVisitorCompanies, parseRange, revenueText, visitorFreshness } from "@/lib/web/visitor-prospects";
import { VisitorsTable, type VisitorRow } from "./visitors-table";
import { rankTopVisitors } from "@/lib/web/top-visitors";
import { checkApolloAction } from "./actions";

export const metadata = { title: "Website visitors" };
export const maxDuration = 300;

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const short = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export default async function ApolloImportPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await ensureSellerPacks();
  const sp = await searchParams;
  // Without a chosen range, show every visitor company Apollo has dated (its visit dates can be months back).
  const { from, to } = parseRange(sp.from, sp.to, new Date(), sp.from ? null : await earliestVisit());
  const need = await needs(["apollo"]);
  // Technical detail (why a pull failed, how the tracking is set up) is for Super Admins only.
  const sup = Boolean((await (await import("@/lib/me")).getMe())?.superAdmin);
  // The visitor list is found automatically (an account list named "…visitor…") unless one is configured.
  const ready = need.ok;
  const [companies, fresh, pullError] = await Promise.all([
    listVisitorCompanies(from, to),
    visitorFreshness(),
    // The daily automatic pull's last problem, so a silent stop is visible here.
    (await import("@/lib/db-base")).baseDb.pipelineEvent.findFirst({ where: { step: "apollo.visitors", outcome: "error", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }, orderBy: { createdAt: "desc" }, select: { reason: true, createdAt: true } }).catch(() => null),
  ]);
  const DAY = 86_400_000;
  const stale = fresh.newestVisit ? (Date.now() - fresh.newestVisit.getTime()) / DAY > 7 : false;
  // A few at a time: all at once queued hundreds of database calls on one connection and some timed out.
  const rows: VisitorRow[] = await mapLimit(
    companies, 4, async (c) => {
      const chk = await customerCheck(c.name, c.domain);
      // From this client's own records only (its company record, research or Apollo enrichment); never looked up here.
      const facts = await companyFacts(c, chk.account);
      const prospects = (c.enrichment?.rows ?? []).filter((r) => r["First Name"]).map((r) => ({ name: [r["First Name"], r["Last Name"]].filter(Boolean).join(" "), title: r["Job Title"] ?? "", linkedin: r["Person LinkedIn URL"] ?? "", email: r["Email"] ?? "" }));
      return {
        key: c.key, name: c.name, domain: c.domain, visits: c.visits, lastVisit: short(c.lastVisit), pages: c.pages,
        inPipeline: chk.inPipeline, customer: chk.customer,
        revenue: facts.revenue ? revenueText(facts.revenue) : null,
        employees: facts.employees ? { text: facts.employees.value, note: facts.employees.source } : null,
        status: c.enrichment?.status ?? null, message: c.enrichment?.message ?? null,
        enrichedAt: c.enrichment ? short(c.enrichment.enrichedAt) : null, importedAt: c.enrichment?.importedAt ? short(c.enrichment.importedAt) : null,
        prospects,
      };
    },
  );
  // Top 5 to act on first. When Apollo's newest visit is over a week old, rank the latest week it has.
  const latestRef = fresh.newestVisit && Date.now() - fresh.newestVisit.getTime() > 7 * DAY ? new Date(fresh.newestVisit.getTime() + DAY) : new Date();
  const top = rankTopVisitors(companies.map((c, i) => ({ key: c.key, name: c.name, domain: c.domain, visits: c.visits, lastVisit: c.lastVisit, pages: c.pages, inPipeline: rows[i].inPipeline, customer: rows[i].customer, accountId: c.accountId })), latestRef);
  const latestWeek = latestRef.getTime() < Date.now() - DAY;
  return (
    <div className="page-enter">
      <PageHeader
        eyebrow="Prospecting · Website visitors"
        title="Companies visiting your website"
        sub="Pick companies, find the right people at them with Apollo, then download them as Excel or add them to the ABM pipeline. Nothing is added until you choose."
        actions={ready ? <div className="flex flex-wrap gap-2"><ActionButton action={checkApolloAction} className="btn btn-secondary">Check Apollo connection</ActionButton><ActionButton action={fetchApolloVisitorsAction} className="btn btn-primary">Fetch visitors from Apollo now</ActionButton></div> : undefined}
      />
      <NeedsStrip list={need.list} />
      <JobNote sellerId={await (await import("@/lib/scope")).activeSellerId()} kinds={["apollo_fetch"]} />
      {!ready && (
        <Card title="Turn on Apollo" className="mb-5">
          <p className="secondary text-sm">Add your Apollo key and switch Apollo on. Then, in Apollo, save website visitors to an account list with &quot;visitor&quot; in its name; it is found automatically.</p>
          <Link href="/admin/integrations" className="btn btn-primary btn-sm mt-3">Turn on Apollo</Link>
        </Card>
      )}
      {top.length > 0 && (
        <Card className="mb-5" title={latestWeek ? `Top ${top.length} from the latest week of visits` : `Top ${top.length} this week`} sub={latestWeek ? `Apollo's newest visit is from ${short(fresh.newestVisit!)}. Ranked by visits, pages looked at and how recent.` : "Act on these first. Ranked by visits, pages looked at and how recent; customers left out."}>
          <ol className="grid gap-2">
            {top.map((v, i) => (
              <li key={v.key} className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-xl border px-3 py-2.5" style={{ borderColor: "var(--border-subtle)" }}>
                <span className="tnum w-6 shrink-0 text-sm font-semibold" style={{ color: "var(--text-secondary)" }}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    {v.accountId ? <Link href={`/accounts/${v.accountId}`} className="font-semibold" style={{ color: "var(--text-primary)" }}>{v.name}</Link> : <span className="font-semibold" style={{ color: "var(--text-primary)" }}>{v.name}</span>}
                    {v.domain && <span className="muted text-xs">{v.domain}</span>}
                  </div>
                  <p className="secondary mt-0.5 text-xs">{v.why.join(" · ")}</p>
                </div>
                <span className="text-xs" style={{ color: v.inPipeline ? "var(--success-strong)" : "var(--text-secondary)" }}>{v.inPipeline ? "In pipeline" : "Select it in the list below to add"}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}
      <Card className="mb-5">
        <form className="mb-4 flex flex-wrap items-end gap-3" method="get">
          <label className="grid gap-1 text-sm"><span className="secondary">From</span><input className="glass-input" type="date" name="from" defaultValue={ymd(from)} /></label>
          <label className="grid gap-1 text-sm"><span className="secondary">To</span><input className="glass-input" type="date" name="to" defaultValue={ymd(to)} /></label>
          <button className="btn btn-secondary" type="submit">Show visitors</button>
        </form>
        <p className="muted mb-3 text-xs">
          {fresh.lastFetch ? <>Last fetched from Apollo {short(fresh.lastFetch)}, {fresh.lastFetch.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST · </> : <>Not fetched from Apollo yet · </>}
          {fresh.newestVisit ? <>newest visit we have: <b className={stale ? "text-[var(--warning,var(--olive-ink))]" : undefined}>{short(fresh.newestVisit)}</b></> : "no dated visits yet"}
          {pullError && (!fresh.lastFetch || pullError.createdAt > fresh.lastFetch) && <><br /><b className="text-[var(--danger)]">{sup ? `The automatic pull failed ${short(pullError.createdAt)}:` : `Website visitors could not be updated on ${short(pullError.createdAt)}.`}</b>{sup ? ` ${pullError.reason}` : null}</>}
          {stale && <> · nothing newer has come in for over a week.</>}
        </p>
        {rows.length ? (
          <VisitorsTable rows={rows} range={{ from: ymd(from), to: ymd(to) }} />
        ) : (
          <p className="secondary text-sm">No identified companies visited between {short(from)} and {short(to)}.{fresh.newestVisit && fresh.newestVisit < from ? ` The newest visit we have is from ${short(fresh.newestVisit)}: Apollo hasn't sent anything newer.` : " Try a wider range."}{ready ? " You can also fetch visitors from Apollo now." : ""}</p>
        )}
        {fresh.undated.length > 0 && (
          <details className="mt-3 text-xs">
            <summary className="muted cursor-pointer">{fresh.undated.length} visitor{fresh.undated.length === 1 ? "" : "s"} with no visit date from Apollo (not counted in date ranges)</summary>
            <p className="secondary mt-1">{fresh.undated.join(", ")}</p>
          </details>
        )}
      </Card>
      <h2 className="mb-2 text-base font-semibold">Waiting for approval</h2>
      <SuggestionReview origin="website_visitor" emptyText={ready ? "No visitor companies waiting for approval." : "Visitor companies appear here once Apollo is on."} />
    </div>
  );
}
