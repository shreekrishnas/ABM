import Link from "next/link";
import { ActionButton } from "@/components/client";
import { NeedsStrip } from "@/components/needs-strip";
import { mapLimit } from "@/lib/concurrency";
import { JobNote } from "@/components/job-note";
import { needs } from "@/lib/admin/needs";
import { Card } from "@/components/ui";
import { Page, PageHead, Toolbar, ViewTabs } from "@/components/layout/frame";
import { activeSellerId } from "@/lib/scope";
import { db } from "@/lib/db";
import { SuggestionReview } from "@/components/import-layers";
import { ensureSellerPacks } from "@/lib/seller";
import { fetchApolloVisitorsAction } from "@/app/discover/actions";
import { companyFacts, customerCheck, earliestVisit, listVisitorCompanies, parseRange, revenueText, visitorFreshness } from "@/lib/web/visitor-prospects";
import { VisitorsTable, type VisitorRow } from "./visitors-table";
import { checkApolloAction } from "./actions";

export const metadata = { title: "Website visitors" };
export const maxDuration = 300;

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const short = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export default async function ApolloImportPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; view?: string }> }) {
  await ensureSellerPacks();
  const sp = await searchParams;
  // Without a chosen range, show every visitor company Apollo has dated (its visit dates can be months back).
  const { from, to } = parseRange(sp.from, sp.to, new Date(), sp.from ? null : await earliestVisit());
  const need = await needs(["apollo"]);
  // Technical detail (why a pull failed, how the tracking is set up) is for Super Admins only.
  const sup = Boolean((await (await import("@/lib/me")).getMe())?.superAdmin);
  // The visitor list is found automatically (an account list named "…visitor…") unless one is configured.
  const ready = need.ok;
  const sid = await activeSellerId();
  const waitingView = sp.view === "waiting";
  const [companies, fresh, pullError, waitingN] = await Promise.all([
    listVisitorCompanies(from, to),
    visitorFreshness(),
    // The daily automatic pull's last problem, so a silent stop is visible here.
    (await import("@/lib/db-base")).baseDb.pipelineEvent.findFirst({ where: { step: "apollo.visitors", outcome: "error", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }, orderBy: { createdAt: "desc" }, select: { reason: true, createdAt: true } }).catch(() => null),
    db.prospectSuggestion.count({ where: { sellerId: sid, origin: "website_visitor", status: "new" } }),
  ]);
  const DAY = 86_400_000;
  const stale = fresh.newestVisit ? (Date.now() - fresh.newestVisit.getTime()) / DAY > 7 : false;
  // Most visits first, then the most recent: the companies to act on lead the list.
  companies.sort((a, b) => b.visits - a.visits || b.lastVisit.getTime() - a.lastVisit.getTime());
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
  return (
    <Page className="wv2">
      <PageHead
        eyebrow="Prospecting"
        title="Companies visiting your website"
        sub="Pick companies, find the right people at them with Apollo, then download them as Excel or add them to the ABM pipeline. Nothing is added until you choose."
        actions={ready ? <>
          <span className="wv2-conn" title="Apollo is switched on for this client"><i aria-hidden /> Apollo connected</span>
          <ActionButton action={fetchApolloVisitorsAction} className="btn btn-primary">Fetch visitors now</ActionButton>
        </> : <span className="wv2-conn off"><i aria-hidden /> Apollo is off</span>}
        more={ready ? <ActionButton action={checkApolloAction} className="btn btn-ghost">Check Apollo connection</ActionButton> : undefined}
      />
      <NeedsStrip list={need.list} />
      <JobNote sellerId={sid} kinds={["apollo_fetch"]} />
      {!ready && (
        <Card title="Turn on Apollo">
          <p className="secondary text-sm">Add your Apollo key and switch Apollo on. Then, in Apollo, save website visitors to an account list with &quot;visitor&quot; in its name; it is found automatically.</p>
          <Link href="/admin/integrations" className="btn btn-primary btn-sm mt-3">Turn on Apollo</Link>
        </Card>
      )}
      <Toolbar
        sticky={false}
        views={<ViewTabs items={[
          { key: "all", label: "Visitors", n: rows.length, href: `/import/apollo${sp.from ? `?from=${ymd(from)}&to=${ymd(to)}` : ""}`, on: !waitingView },
          { key: "waiting", label: "Waiting for approval", n: waitingN, href: "/import/apollo?view=waiting", on: waitingView },
        ]} />}
      >
        {!waitingView && (
          <form className="wv2-range" method="get">
            <label><span>From</span><input className="glass-input" type="date" name="from" defaultValue={ymd(from)} /></label>
            <label><span>To</span><input className="glass-input" type="date" name="to" defaultValue={ymd(to)} /></label>
            <button className="btn btn-secondary btn-sm" type="submit">Show</button>
          </form>
        )}
      </Toolbar>
      {waitingView ? (
        <SuggestionReview origin="website_visitor" emptyText={ready ? "No visitor companies waiting for approval." : "Visitor companies appear here once Apollo is on."} />
      ) : (
      <Card>
        <p className="muted mb-3 text-xs">          {fresh.lastFetch ? <>Last fetched from Apollo {short(fresh.lastFetch)}, {fresh.lastFetch.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST · </> : <>Not fetched from Apollo yet · </>}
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
      )}
    </Page>
  );
}
