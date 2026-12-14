import { visitOnly } from "@/lib/discover/recommend";
import Link from "next/link";
import { ExternalLink, Globe, Plus, Radar, TrendingDown, TrendingUp, X } from "lucide-react";
import { db } from "@/lib/db";
import { ensureSellerPacks } from "@/lib/seller";
import { activeSeller } from "@/lib/scope";
import { industryTrends, type Momentum } from "@/lib/discover/trends";
import { DEFAULT_SCAN_DAYS, MIN_INDEPENDENT_EVENTS, NO_PROSPECTS_MESSAGE, bucketLabel } from "@/lib/discover/scan";
import { sellerFit } from "@/lib/seller/fit";
import { History, RefreshCw } from "lucide-react";
import { ActionButton, ActionForm, SelectAll, SubmitButton } from "@/components/client";
import { NeedsStrip } from "@/components/needs-strip";
import { needs } from "@/lib/admin/needs";
import { Card, Empty, ago, cx } from "@/components/ui";
import { Page, PageHead, Toolbar, ViewTabs } from "@/components/layout/frame";
import { FamilyChip, IntentPill, SectionLabel, type IntentLevel } from "@/components/v2";
import { addSuggestionAction, decideSuggestionsAction, dismissSuggestionAction, scanMarketAction } from "@/app/discover/actions";
import { RecommendedToday } from "./recommended";
import { JobNote } from "@/components/job-note";

export const metadata = { title: "Market signals" };

const MOMENTUM: Record<Momentum, { word: string; color: string }> = {
  // Growth is opportunity, so blue, never red (red is for conflicts and blockers only).
  rising: { word: "Rising", color: "var(--info)" },
  steady: { word: "Steady", color: "var(--muted)" },
  cooling: { word: "Cooling", color: "var(--warning)" },
  quiet: { word: "Quiet", color: "var(--text-muted)" },
};
const STATUS = ["new", "watching", "needs_check", "added", "dismissed", "excluded"] as const;
const STATUS_WORD: Record<string, string> = { new: "AI suggested", watching: "One signal so far", needs_check: "Size or country unknown", added: "Approved", dismissed: "Ignored", excluded: "Outside your rule" };

type Source = { url: string; quote: string; at: string; trigger: string; reports?: number; newSinceIgnored?: boolean };
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const ORIGINS = ["market", "lookalike", "website_visitor"] as const;
const ORIGIN_WORD: Record<string, string> = { market: "News & hiring", lookalike: "Similar companies", website_visitor: "Website visitors" };

const READY_WORD: Record<string, string> = { ready: "Ready to buy", emerging: "Emerging", early: "Early", none: "No need seen" };

// "Scan the market now" searches inside the request (time-budgeted to finish within this).
export const maxDuration = 300;

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<{ status?: string; industry?: string; origin?: string; seed?: string; view?: string }> }) {
  await ensureSellerPacks();
  const sp = await searchParams;
  const need = await needs(["ai", "search"]);
  // Three views: suggestions to decide on (default), the industry radar, and what was added from here.
  const view = sp.view === "radar" ? "radar" : sp.view === "added" || sp.status === "added" ? "added" : "suggest";
  const status = view === "added" ? "added" : (STATUS as readonly string[]).includes(sp.status ?? "") && sp.status !== "added" ? sp.status! : "new";
  const p = await activeSeller();
  const origin = (ORIGINS as readonly string[]).includes(sp.origin ?? "") ? sp.origin! : undefined;
  const scope = { sellerId: p.id, ...(origin ? { origin } : {}), ...(origin === "lookalike" && sp.seed ? { seed: sp.seed } : {}) };
  const [trends, counts, byOrigin, suggestions, lastScan] = await Promise.all([
    industryTrends(),
    db.prospectSuggestion.groupBy({ by: ["status"], where: scope, _count: true }),
    db.prospectSuggestion.groupBy({ by: ["origin"], where: { sellerId: p.id, status: "new" }, _count: true }),
    db.prospectSuggestion.findMany({ where: { ...scope, status, ...(sp.industry ? { bucket: sp.industry } : {}) }, orderBy: [{ score: "desc" }, { updatedAt: "desc" }], take: 200 }),
    db.pipelineEvent.findFirst({ where: { step: "discover.scan" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, reason: true } }),
  ]);
  // A website visit alone isn't enough to suggest a company: it needs a second source. Those wait under
  // Website visitors (or here, when that source is picked on purpose).
  const visitOnlyHidden = origin === "website_visitor" ? 0 : suggestions.filter((x) => visitOnly(x)).length;
  const shown = (origin === "website_visitor" ? suggestions : suggestions.filter((x) => !visitOnly(x))).slice(0, 60);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const rising = trends.filter((t) => t.momentum === "rising");
  const under = trends.filter((t) => t.underCovered);
  const maxHeat = Math.max(1, ...trends.map((t) => t.heat));
  const link = (q: Record<string, string | undefined>) => `/discover?${new URLSearchParams(Object.entries({ status: view === "added" ? undefined : status === "new" ? undefined : status, industry: sp.industry, origin, seed: origin === "lookalike" ? sp.seed : undefined, ...q }).filter(([, v]) => v) as [string, string][])}`;
  const viewHref = (v: string) => `/discover${v === "suggest" ? "" : `?view=${v}`}`;

  return (
    <Page className="ms2">
      <PageHead
        eyebrow="Prospecting"
        title="Market signals"
        sub={<>{lastScan ? <>Last scan {ago(lastScan.createdAt)}</> : "No scan yet"} · <span className="tnum">{count("new")}</span> suggested · <span className="tnum">{rising.length}</span> rising {rising.length === 1 ? "industry" : "industries"}{under.length ? <> · <span className="tnum">{under.length}</span> under-covered</> : null}. Approving starts research only; emails still need your approval.</>}
        actions={<ActionButton action={scanMarketAction} className="btn btn-primary" disabled={!need.ok} title={need.blocker ?? undefined}><Globe size={16} /> Scan the market now</ActionButton>}
      />
      <NeedsStrip list={need.list} />
      <JobNote sellerId={p.id} kinds={["scan_market", "daily_run"]} />
      <Toolbar sticky={false} views={<ViewTabs items={[
        { key: "suggest", label: "Suggestions", n: count("new"), href: viewHref("suggest"), on: view === "suggest" },
        { key: "radar", label: "Industry radar", n: rising.length, href: viewHref("radar"), on: view === "radar", title: "Rising industries" },
        { key: "added", label: "Added from here", n: count("added"), href: viewHref("added"), on: view === "added" },
      ]} />}>
        <Link href="/import" className="btn btn-ghost btn-sm">Other ways in ›</Link>
      </Toolbar>
      {view === "suggest" && <RecommendedToday p={p} live={p.id === "test" || (await (await import("@/lib/admin/research-clients")).researchAllowed(p.id))} />}

      {view === "radar" && (
      <Card title={<span className="inline-flex items-center gap-2"><Radar size={18} /> Industry radar</span>} sub="Buying events in the last 30 days against the 60 days before, plus what's happening in your own accounts">
        {trends.every((t) => t.momentum === "quiet" && !t.internalTriggers) ? (
          <Empty icon={<Radar size={22} />} title="No market data yet" sub="Run a scan to see which industries are heating up." />
        ) : (
          <div className="table-wrap">
            <table className="data rd-table">
              <thead><tr><th>Industry</th><th>Events, last 30 days</th><th className="text-right">Before (per month)</th><th className="text-right">Held</th><th>Momentum</th></tr></thead>
              <tbody>
                {trends.filter((t) => t.momentum !== "quiet" || t.internalTriggers || t.hotAccounts).sort((x, y) => y.heat - x.heat).map((t) => {
                  const m = MOMENTUM[t.momentum];
                  const up = t.recent > t.prior;
                  return (
                    <tr key={t.key}>
                      <td>
                        <Link href={link({ industry: t.key, status: "new" })} className="strong">{t.label}</Link>
                        <div className="rd-tags">{t.underCovered && <span className="rd-tag">Under-covered</span>}{t.packTier === "secondary" && <span className="rd-tag">Secondary in your pack</span>}</div>
                        <details className="rd-more">
                          <summary>Why</summary>
                          <p>{t.narrative}</p>
                          {t.evidence.length > 0 && (
                            <ul>
                              {t.evidence.map((e) => (
                                <li key={e.url + e.company}><a href={e.url} target="_blank" rel="noreferrer" aria-label="Open source"><ExternalLink size={12} /></a> {e.claim} <span className="muted">· {ago(e.at)}</span></li>
                              ))}
                            </ul>
                          )}
                        </details>
                      </td>
                      <td><span className="rd-bar"><i style={{ width: `${Math.round((t.heat / maxHeat) * 100)}%`, background: m.color }} /></span><span className="tnum">{t.recent}</span></td>
                      <td className="text-right tnum">{t.prior.toFixed(t.prior % 1 ? 1 : 0)} <span className={up ? "rd-up" : "rd-down"}>{t.recent === t.prior ? "" : up ? "▲" : "▼"}</span></td>
                      <td className="text-right tnum">{t.held}</td>
                      <td><span className="rd-mom" style={{ color: m.color }}>{t.momentum === "rising" ? <TrendingUp size={13} /> : t.momentum === "cooling" ? <TrendingDown size={13} /> : null} {m.word}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      )}

      {view !== "radar" && (
      <section>
        <SectionLabel count={shown.length}>{sp.industry ? `Companies · ${bucketLabel(sp.industry)}` : view === "added" ? "Approved from here" : "Companies to look at"}</SectionLabel>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Link href={link({ origin: undefined, seed: undefined })} className={cx("chip", !origin && "chip-active")} style={!origin ? { ["--c" as string]: "var(--accent-section)" } : undefined}>All sources</Link>
          {ORIGINS.map((o) => (
            <Link key={o} href={link({ origin: o, seed: undefined })} className={cx("chip", origin === o && "chip-active")} style={origin === o ? { ["--c" as string]: "var(--accent-section)" } : undefined}>
              {ORIGIN_WORD[o]} <span className="tnum">{byOrigin.find((b) => b.origin === o)?._count ?? 0}</span>
            </Link>
          ))}
          {origin === "lookalike" && sp.seed && <Link href={link({ seed: undefined })} className="chip"><X size={12} /> like {sp.seed}</Link>}
        </div>
        {view === "suggest" && <div className="mb-4 flex flex-wrap items-center gap-2">
          {STATUS.filter((s) => s !== "added").map((s) => (
            <Link key={s} href={link({ status: s })} className={cx("chip", s === status && "chip-active")} style={s === status ? { ["--c" as string]: "var(--accent-section)" } : undefined}>
              {STATUS_WORD[s]} <span className="tnum">{count(s)}</span>
            </Link>
          ))}
          {sp.industry && <Link href={link({ industry: undefined })} className="chip"><X size={12} /> {bucketLabel(sp.industry)}</Link>}
        </div>}
        {visitOnlyHidden > 0 && (
          <p className="muted mb-3 text-xs">{visitOnlyHidden} compan{visitOnlyHidden === 1 ? "y" : "ies"} only visited your website, with no other signal yet, so {visitOnlyHidden === 1 ? "it isn't" : "they aren't"} suggested here. {visitOnlyHidden === 1 ? "It appears" : "They appear"} once a second source agrees. <Link href="/import/apollo" style={{ color: "var(--accent-indigo)" }}>See website visitors</Link></p>
        )}
        {shown.length === 0 ? (
          <Card><Empty icon={<Globe size={22} />} title={status === "new" ? NO_PROSPECTS_MESSAGE : `Nothing here: ${STATUS_WORD[status].toLowerCase()}`} sub={status === "new" ? "New suggestions appear here as they are found." : undefined} /></Card>
        ) : (
          <ActionForm action={decideSuggestionsAction}>
          {status === "new" && (
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-semibold"><SelectAll name="ids" label="Select all" /> Select all</label>
              <SubmitButton className="btn btn-primary btn-sm">Approve selected — start research</SubmitButton>
              <SubmitButton className="btn btn-secondary btn-sm" name="do" value="skip">Skip selected</SubmitButton>
              <span className="muted text-xs">Nothing is researched or contacted until you approve it.</span>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {shown.map((s) => {
              const sources = (s.sources as Source[]) ?? [];
              const fit = sellerFit({ industry: s.industry, employees: s.employees, country: s.country }, p).fit;
              const fresh = sources.filter((x) => x.newSinceIgnored);
              const look = s.origin === "lookalike";
              const researching = look && (s.researchStatus === "queued" || s.researchStatus === "running");
              return (
                <article key={s.id} className="glass-card-static card-pad min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      {s.status === "new" && !researching && <input type="checkbox" name="ids" value={s.id} className="mt-1" aria-label={`Select ${s.name}`} />}
                      <div className="min-w-0">
                      <h3 className="truncate font-semibold" style={{ color: "var(--text-primary)" }}>{s.name} <span className="chip ml-1 align-middle">{ORIGIN_WORD[s.origin] ?? s.origin}</span>
                        {s.version > 1 && <span className="ds-mark" title={`Revised ${s.version - 1} time${s.version > 2 ? "s" : ""} with stronger sources`}><RefreshCw size={12} /></span>}
                        {s.resurfacedAt && <span className="ds-mark warn" title="Previously ignored"><History size={12} /></span>}
                      </h3>
                      <div className="muted text-xs">
                        {[s.domain, s.industry, s.country, s.employees != null ? `${s.employees.toLocaleString()} employees` : "size unknown"].filter(Boolean).join(" · ")}
                      </div>
                      </div>
                    </div>
                    {look ? (
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {researching ? <span className="lk-busy">Researching</span> : <span className="lk-fit"><b className="tnum">{s.fitScore ?? "—"}</b><small>fit</small></span>}
                        {s.readiness && <span className="muted text-xs">{READY_WORD[s.readiness] ?? s.readiness}</span>}
                      </span>
                    ) : (
                      <span className="flex shrink-0 flex-col items-end gap-1"><IntentPill level={s.level as IntentLevel} score={s.score} />{fit != null && <span className="muted text-xs tnum">Fit {fit}</span>}</span>
                    )}
                  </div>
                  {s.resurfacedAt && (
                    <details className="ds-prev mt-3">
                      <summary><History size={13} /> Previously ignored{s.decidedAt ? ` on ${day(s.decidedAt)}` : ""}: back on new evidence</summary>
                      <ul className="mt-2 space-y-1 text-xs">
                        {fresh.map((x) => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer" className="underline">{(() => { try { return new URL(x.url).hostname.replace(/^www\./, ""); } catch { return "source"; } })()}</a> · {day(new Date(x.at))} · &ldquo;{x.quote.slice(0, 140)}&rdquo;</li>)}
                      </ul>
                    </details>
                  )}
                  {s.origin === "market" && <p className="mt-2 text-xs muted">{sources.length} independent signal{sources.length === 1 ? "" : "s"}{sources.some((x) => (x.reports ?? 1) > 1) ? ` · ${sources.reduce((n, x) => n + (x.reports ?? 1), 0)} reports grouped` : ""}</p>}
                  <p className="mt-3 text-sm" style={{ color: "var(--text-secondary)" }}><span className="font-semibold" style={{ color: "var(--text-primary)" }}>{s.origin === "lookalike" ? "Why: " : "Why now: "}</span>{s.whyNow}</p>
                  {look && <p className="mt-2 text-xs"><Link href={`/import/lookalikes?seed=${encodeURIComponent(s.seed ?? "")}`} className="underline">See the full evidence and research{s.reasons.length ? ` (${s.reasons.length} reasons)` : ""}</Link></p>}
                  {s.families.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{s.families.map((f) => <FamilyChip key={f} family={f} />)}</div>}
                  {s.reason && <p className="mt-2 text-xs" style={{ color: "var(--intent-hot)" }}>{s.reason}</p>}
                  {sources.length > 0 && (
                    <details className="more mt-2">
                      <summary>{sources.length} source{sources.length > 1 ? "s" : ""}</summary>
                      <ul className="mt-2 space-y-1.5 text-sm">
                        {sources.map((x) => (
                          <li key={x.url} className="flex min-w-0 items-start gap-2">
                            <a href={x.url} target="_blank" rel="noreferrer" className="shrink-0 pt-0.5" aria-label="Open source"><ExternalLink size={14} /></a>
                            <span className="min-w-0 break-words">&ldquo;{x.quote}&rdquo; <span className="muted text-xs">· {day(new Date(x.at))}{(x.reports ?? 1) > 1 ? ` · ${x.reports} reports of this event` : ""}</span></span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {s.status === "added" && s.accountId ? (
                      <Link href={`/accounts/${s.accountId}`} className="btn btn-secondary">Open company</Link>
                    ) : s.status !== "added" ? (
                      <>
                        {(s.status === "new" || s.status === "dismissed") && !researching && <ActionButton action={addSuggestionAction.bind(null, s.id)} className="btn btn-primary"><Plus size={15} /> Approve &amp; start research</ActionButton>}
                        {s.status !== "dismissed" && s.status !== "excluded" && <ActionButton action={dismissSuggestionAction.bind(null, s.id)} className="btn btn-secondary">Ignore</ActionButton>}
                      </>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
          </ActionForm>
        )}
        {view === "suggest" && (
          <details className="lk-more mt-4"><summary>How suggestions are chosen</summary>
            <p className="muted mt-2 text-sm">A company is suggested only if it matches who you target in the Account Brain and has at least {MIN_INDEPENDENT_EVENTS} independent signals; many reports of the same announcement count once. Every weekday morning the daily run scans the news, reads careers job lists and re-checks your top accounts, then ranks the best into Recommended today (set the sources in the Account Brain → Daily prospecting).</p>
          </details>
        )}
      </section>
      )}
    </Page>
  );
}
