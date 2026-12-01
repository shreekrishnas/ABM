import Link from "next/link";
import type React from "react";
import { Building2, Cpu, ExternalLink, FilePlus2, Landmark, RefreshCw, Trash2, TrendingUp, UsersRound, type LucideIcon } from "lucide-react";
import type { FieldStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { ActionButton, ActionForm, Modal, SubmitButton } from "@/components/client";
import { Card, FieldBadge, date } from "@/components/ui";
import { CATEGORY_LABEL, CATEGORY_ORDER, WEB_PLUMBING, matchTech, type TechCategory } from "@/lib/profile/catalog";
import { HEALTH_LABEL, HEALTH_TONE, bestPerYear, type HealthLabel } from "@/lib/profile/health";
import { FX_TO_USD, formatAmount, formatUsd } from "@/lib/profile/money";
import { addFinancialRecordAction, markProfileWrongAction, refreshProfileAction, removeFinancialRecordAction, restoreProfileItemAction } from "./profile-actions";
import { isWrongPerson } from "@/lib/profile/wrong";
import { comparisonHeadline, competitorComparison } from "@/lib/profile/competitors";

/** One highlighted block of the profile: icon, title and a short summary on top, content below. */
function Panel({ icon: Icon, title, meta, extra, children }: { icon: LucideIcon; title: string; meta?: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border p-4" style={{ borderColor: "var(--border-subtle)", background: "var(--surface-card-elevated)" }}>
      <header className="mb-3 flex flex-nowrap items-start gap-3 border-b pb-3" style={{ borderColor: "var(--border-subtle)" }}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg" style={{ background: "var(--accent-primary-soft)", color: "var(--accent-primary)" }}><Icon size={16} aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{title}</h3>{extra}</div>
          {meta ? <div className="muted mt-0.5 text-xs">{meta}</div> : null}
        </div>
      </header>
      {children}
    </section>
  );
}
const SOURCE_LABEL: Record<string, string> = { website: "Website", job_post: "Job post", case_study: "Company site", press: "Press", provider: "BuiltWith", import: "Import" };
const STAKEHOLDER_LABEL: Record<string, string> = { board_member: "Board", independent_director: "Independent director", adviser: "Adviser", investor: "Investor", executive: "Executive director" };
const ROUND_LABEL = (s: string) => s.replace(/^series_(\w)$/, (_, l: string) => `Series ${l.toUpperCase()}`).replace("pre_seed", "Pre-seed").replace("private_equity", "Private equity").replace(/^\w/, (c) => c.toUpperCase());
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

/** "This is wrong": asks why, then hides the item and keeps research from adding it back. */
function WrongButton({ kind, id, what, label = "This is wrong" }: { kind: "funding" | "financial" | "board" | "competitor"; id: string; what: string; label?: string }) {
  return (
    <Modal trigger={<>{label}</>} triggerClass="btn btn-ghost btn-sm" title={`Mark ${what} as wrong`} eyebrow="Correct the research">
      <ActionForm action={markProfileWrongAction.bind(null, kind, id)} className="grid gap-3">
        <label className="grid gap-1 text-sm">
          <span>What is wrong?</span>
          <textarea name="reason" rows={3} required minLength={3} maxLength={300} className="glass-textarea" placeholder="For example: this is a different company with a similar name" />
        </label>
        <p className="muted text-xs">It will be hidden from this page, scoring and emails, and research won't add it back. You can restore it below.</p>
        <SubmitButton>Mark as wrong</SubmitButton>
      </ActionForm>
    </Modal>
  );
}

function Sources({ urls }: { urls: string[] }) {
  if (!urls.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-x-2">
      {urls.slice(0, 3).map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs">{host(u)}<ExternalLink size={10} aria-hidden /></a>)}
    </span>
  );
}

/** Revenue and profit by year, funding, technology stack and board, each with its source and status. */
export async function ProfileCard({ accountId }: { accountId: string }) {
  const [account, allFins, allRounds, techs, allBoard, comparison] = await Promise.all([
    db.account.findUniqueOrThrow({ where: { id: accountId }, select: { id: true, name: true, tier: true, employees: true, financialHealth: true, financialNote: true, profileUpdatedAt: true, technologies: true } }),
    db.companyFinancial.findMany({ where: { accountId }, orderBy: [{ fiscalYear: "desc" }] }),
    db.fundingRound.findMany({ where: { accountId }, orderBy: [{ announcedAt: "desc" }] }),
    db.techUse.findMany({ where: { accountId }, orderBy: [{ name: "asc" }] }),
    db.contact.findMany({ where: { accountId, mergedIntoId: null, OR: [{ stakeholderType: { not: "executive" } }, { discoveredBy: "board_research" }] }, orderBy: [{ stakeholderType: "asc" }, { fullName: "asc" }] }),
    competitorComparison(accountId),
  ]);
  const headline = comparisonHeadline(comparison.rows);
  // Items the team marked wrong are listed separately (restorable) and left out of everything else.
  const fins = allFins.filter((f) => f.status !== "invalid");
  const rounds = allRounds.filter((r) => r.status !== "invalid");
  const board = allBoard.filter((p) => !isWrongPerson(p.influenceReason));
  const wrong = [
    ...allFins.filter((f) => f.status === "invalid").map((f) => ({ kind: "financial" as const, id: f.id, label: `${f.fiscalYear} revenue and profit`, why: f.note?.replace(/^Marked wrong: /, "") ?? null })),
    ...allRounds.filter((r) => r.status === "invalid").map((r) => ({ kind: "funding" as const, id: r.id, label: `${ROUND_LABEL(r.stage)} funding round${r.announcedAt ? `, ${date(r.announcedAt)}` : ""}`, why: null })),
    ...allBoard.filter((p) => isWrongPerson(p.influenceReason)).map((p) => ({ kind: "board" as const, id: p.id, label: `${p.fullName}, ${p.title ?? "board member"}`, why: p.influenceReason!.replace(/^Marked wrong: /, "") })),
    ...comparison.wrong.map((w) => ({ kind: "competitor" as const, id: w.linkId, label: `${w.name} as a competitor`, why: null })),
  ];
  const years = bestPerYear(fins.map((f) => ({ ...f, fiscalYear: f.fiscalYear })));
  const rowFor = (fy: string, source: string) => fins.find((f) => f.fiscalYear === fy && f.source === source)!;
  const others = (fy: string, source: string) => fins.filter((f) => f.fiscalYear === fy && f.source !== source);
  const health = (account.financialHealth ?? "unknown") as HealthLabel;
  // Imported names are filed through the catalog (Microsoft 365, Azure, GTM…); a name research also
  // found shows once with both sources; website building blocks (libraries, tags, certificates) fold away.
  const byCat = new Map<string, { name: string; sources: string[]; detail: string | null; urls: string[] }[]>();
  for (const t of techs) byCat.set(t.category, [...(byCat.get(t.category) ?? []), { name: t.name, sources: t.sources, detail: t.detail, urls: t.evidenceUrls }]);
  const plumbing: string[] = [];
  let importedShown = 0;
  for (const n of account.technologies.filter((t) => !techs.some((x) => x.name.toLowerCase() === t.toLowerCase()))) {
    const entry = matchTech(n);
    const known = entry && [...byCat.values()].flat().find((x) => x.name === entry.name);
    if (known) { if (!known.sources.includes("import")) known.sources.push("import"); continue; }
    if (!entry && WEB_PLUMBING.test(n)) { plumbing.push(n); continue; }
    const cat = entry?.category ?? "other";
    const name = entry?.name ?? n;
    if ((byCat.get(cat) ?? []).some((x) => x.name === name)) continue;
    byCat.set(cat, [...(byCat.get(cat) ?? []), { name, sources: ["import"], detail: entry && entry.name !== n ? `From the uploaded file as “${n}”` : "From the uploaded file", urls: [] }]);
    importedShown++;
  }
  const imported = { length: importedShown };
  const cats = CATEGORY_ORDER.filter((c) => byCat.has(c));
  const latestRound = rounds[0];
  const totalUsd = rounds.reduce((t, r) => t + (r.amountUsd ?? 0), 0);

  return (
    <Card
      id="profile"
      title={<span className="inline-flex items-center gap-2"><Building2 size={16} aria-hidden /> Company profile</span>}
      sub={account.profileUpdatedAt ? `Researched ${date(account.profileUpdatedAt)} · every figure links to its source; filed records outrank the web` : "Not researched yet: runs with the pipeline, or refresh now"}
      action={
        <span className="flex flex-wrap gap-2">
          <Modal trigger={<><FilePlus2 size={14} /> Add financial record</>} triggerClass="btn btn-secondary btn-sm" title="Add a financial record" eyebrow="Authentic financial data">
            <ActionForm action={addFinancialRecordAction} className="grid gap-3">
              <input type="hidden" name="accountId" value={account.id} />
              <p className="muted text-xs">Figures from an audited annual report, a filing obtained from the company registry, or a licensed data provider. Saved as verified, with your name and the document, and preferred over web figures for the same year.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-xs">Fiscal year<input name="fiscalYear" className="glass-input" placeholder="FY2024-25" required /></label>
                <label className="grid gap-1 text-xs">Currency<select name="currency" className="glass-input" defaultValue="INR">{Object.keys(FX_TO_USD).map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="grid gap-1 text-xs">Figures are in<select name="unit" className="glass-input" defaultValue="crore">{["units", "thousand", "lakh", "million", "crore", "billion"].map((u) => <option key={u} value={u}>{u}</option>)}</select></label>
                <label className="grid gap-1 text-xs">Revenue<input name="revenue" inputMode="decimal" className="glass-input" placeholder="4,520" /></label>
                <label className="grid gap-1 text-xs">Net profit (− for loss)<input name="netProfit" inputMode="decimal" className="glass-input" placeholder="410" /></label>
                <label className="grid gap-1 text-xs">EBITDA<input name="ebitda" inputMode="decimal" className="glass-input" /></label>
                <label className="grid gap-1 text-xs">Total assets<input name="totalAssets" inputMode="decimal" className="glass-input" /></label>
                <label className="grid gap-1 text-xs">Total debt<input name="totalDebt" inputMode="decimal" className="glass-input" /></label>
                <label className="grid gap-1 text-xs">Period end<input name="periodEnd" type="date" className="glass-input" /></label>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-xs">Source<select name="kind" className="glass-input" defaultValue="filing"><option value="filing">Filing or annual report</option><option value="provider">Licensed data provider</option></select></label>
                <label className="grid gap-1 text-xs sm:col-span-2">Document or provider<input name="document" className="glass-input" placeholder="Audited annual report FY2024-25 / MCA AOC-4 filing / provider name" required /></label>
              </div>
              <label className="grid gap-1 text-xs">Link or reference (optional)<input name="reference" className="glass-input" placeholder="https://… or filing SRN" /></label>
              <label className="grid gap-1 text-xs">Note (optional)<input name="note" className="glass-input" placeholder="e.g. consolidated figures" /></label>
              <div className="flex justify-end"><SubmitButton className="btn btn-primary btn-sm">Save record</SubmitButton></div>
            </ActionForm>
          </Modal>
          <ActionButton action={refreshProfileAction.bind(null, account.id)} className="btn btn-secondary btn-sm" title="Search for financials, funding, technologies and the board again now (charged to this company's research budget)"><RefreshCw size={14} /> Refresh</ActionButton>
        </span>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 content-start gap-4">
          <Panel icon={TrendingUp} title="Revenue and profit" extra={<span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ color: HEALTH_TONE[health].fg, background: HEALTH_TONE[health].bg }}>{HEALTH_LABEL[health]}</span>} meta={account.financialNote && health !== "unknown" ? account.financialNote : undefined}>
            {years.length === 0 ? <p className="muted text-xs">No annual figures found yet. Listed companies are found from results and filings; for private companies, add a filed record.</p> : (
              <div className="table-wrap">
                <table className="data text-xs">
                  <thead><tr><th>Year</th><th>Revenue</th><th>Net profit</th><th>Margin</th><th>Source</th></tr></thead>
                  <tbody>
                    {years.map((y) => {
                      const r = rowFor(y.fiscalYear, y.source);
                      const margin = r.revenue && r.netProfit != null ? r.netProfit / r.revenue : null;
                      const alt = others(y.fiscalYear, y.source);
                      return (
                        <tr key={r.id}>
                          <td className="font-semibold">{r.fiscalYear}</td>
                          <td className="tnum whitespace-nowrap" title={r.revenueUsd ? `≈ ${formatUsd(r.revenueUsd)}` : undefined}>{formatAmount(r.revenue, r.currency)}</td>
                          <td className="tnum whitespace-nowrap" style={{ color: r.netProfit != null && r.netProfit < 0 ? "var(--danger-strong)" : undefined }}>{formatAmount(r.netProfit, r.currency)}</td>
                          <td className="tnum">{margin == null ? "—" : `${(margin * 100).toFixed(1)}%`}</td>
                          <td className="min-w-[9rem]">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              {r.source === "web" ? <FieldBadge status={r.status as FieldStatus} /> : <span className="rounded px-1.5 py-0.5 text-xs font-semibold" style={{ background: "var(--success-bg)", color: "var(--success-strong)" }}>{r.source === "filing" ? "Filed record" : "Provider"}</span>}
                              {r.source === "web" ? <Sources urls={r.sourceUrls} /> : <span className="muted" title={r.note ?? undefined}>{r.publisher}{r.addedBy ? ` · ${r.addedBy}` : ""}</span>}
                              {r.source === "web" && <WrongButton kind="financial" id={r.id} what={`the ${r.fiscalYear} figures`} />}
                              {r.source !== "web" && <ActionButton action={removeFinancialRecordAction.bind(null, r.id)} className="btn btn-ghost btn-sm" confirm={`Remove the ${r.fiscalYear} record?`} title="Remove this record"><Trash2 size={12} /></ActionButton>}
                              {alt.length > 0 && <span className="muted" title={alt.map((a) => `${a.source}: ${formatAmount(a.revenue, a.currency)}`).join("; ")}>+{alt.length} other source{alt.length === 1 ? "" : "s"}</span>}
                            </span>
                            {r.note && r.source === "web" && <div className="muted mt-1" style={{ color: /check/.test(r.note) ? "var(--warning-strong)" : undefined }}>{r.note}</div>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-5 grid gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h4 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>Compared with competitors</h4>
                {headline && <span className="text-xs font-semibold" style={{ color: "var(--accent-primary)" }}>{headline}</span>}
              </div>
              {comparison.rows.length < 2 ? (
                <p className="muted text-xs">Competitors are found and compared when the company profile is researched.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data text-xs">
                    <thead><tr><th>Company</th><th>Revenue and source</th><th>Growth</th><th>Margin</th></tr></thead>
                    <tbody>
                      {comparison.rows.map((r) => (
                        <tr key={r.linkId ?? "self"} style={r.kind === "company" ? { background: "var(--surface-card-header)" } : undefined}>
                          <td className="min-w-[9rem]">
                            {r.kind === "competitor" && r.accountId ? <Link href={`/accounts/${r.accountId}`} className="font-semibold" style={{ color: "var(--text-primary)" }}>{r.name}</Link> : <span className="font-semibold" style={{ color: "var(--text-primary)" }}>{r.name}</span>}
                            {r.how && <span className="muted block">{r.how}</span>}
                            {r.kind === "competitor" && r.linkId && <span className="mt-1 block"><WrongButton kind="competitor" id={r.linkId} what={`${r.name} as a competitor`} label="Not a competitor" /></span>}
                          </td>
                          <td className="tnum whitespace-nowrap">{r.revenue != null ? <>{formatAmount(r.revenue, r.currency!)}<span className="muted block">{r.fiscalYear}{r.currency !== "USD" && r.revenueUsd != null ? ` · ≈ ${formatUsd(r.revenueUsd)}` : ""}</span><span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-normal">{r.status && <FieldBadge status={r.status as FieldStatus} />}<Sources urls={r.sourceUrls.slice(0, 1)} /></span></> : <span className="muted">Not published</span>}</td>
                          <td className="tnum" style={{ color: r.growth == null ? undefined : r.growth >= 0 ? "var(--success-strong)" : "var(--danger-strong)" }}>{r.growth == null ? "—" : `${r.growth >= 0 ? "+" : ""}${(r.growth * 100).toFixed(1)}%`}</td>
                          <td className="tnum">{r.margin == null ? "—" : `${(r.margin * 100).toFixed(1)}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {comparison.rows.length >= 2 && <p className="muted text-xs">Compared on the latest year each company published. Amounts in other currencies are shown in US dollars at fixed rates, for comparison only.</p>}
            </div>
          </Panel>

          <Panel icon={Landmark} title="Funding" meta={rounds.length > 0 ? `${rounds.length} round${rounds.length === 1 ? "" : "s"}${totalUsd ? ` · ≈ ${formatUsd(totalUsd)} disclosed` : ""}${latestRound?.announcedAt ? ` · latest ${date(latestRound.announcedAt)}` : ""}` : undefined}>
            {rounds.length === 0 ? <p className="muted text-xs">No funding rounds found{account.tier === "T3" ? " (funding is researched for T1 and T2 companies)" : ""}.</p> : (
              <ul className="grid gap-2">
                {rounds.map((r) => (
                  <li key={r.id} className="min-w-0 rounded-xl border-l-[3px] px-3 py-2.5 text-xs" style={{ borderColor: "var(--accent-primary)", background: "var(--surface-card-header)" }}>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <b style={{ color: "var(--text-primary)" }}>{ROUND_LABEL(r.stage)}</b>
                      <span className="tnum font-semibold" style={{ color: "var(--text-primary)" }}>{r.amount != null ? formatAmount(r.amount, r.currency) : "Amount undisclosed"}</span>
                      {r.announcedAt && <span className="muted">{date(r.announcedAt)}</span>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <FieldBadge status={r.status as FieldStatus} />
                      <Sources urls={r.sourceUrls} />
                      <WrongButton kind="funding" id={r.id} what={`this ${ROUND_LABEL(r.stage)} round`} />
                    </div>
                    {r.investors.length > 0 && <div className="secondary mt-1 break-words leading-relaxed">Investors: {r.investors.map((i, n) => <span key={i}>{n > 0 && ", "}{r.leadInvestors.includes(i) ? <b>{i} (lead)</b> : i}</span>)}</div>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid min-w-0 content-start gap-4">
          <Panel icon={Cpu} title="Technology stack" meta={techs.length + imported.length > 0 ? `${techs.length + imported.length} found` : undefined}>
            {cats.length === 0 ? <p className="muted text-xs">No technologies found yet. The website is checked for installed tools; job posts and case studies name back-office systems.</p> : (
              <dl className="grid gap-2">
                {cats.map((c) => (
                  <div key={c} className="grid gap-1 sm:grid-cols-[9rem_1fr]">
                    <dt className="muted text-xs font-semibold">{CATEGORY_LABEL[c as TechCategory]}</dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {byCat.get(c)!.map((t) => (
                        <span key={t.name} className="rounded-md border px-1.5 py-0.5 text-xs" style={{ borderColor: "var(--border-subtle)" }} title={[t.detail, ...t.urls.slice(0, 2)].filter(Boolean).join("\n")}>
                          <span style={{ color: "var(--text-primary)" }}>{t.name}</span>
                          <span className="muted"> · {t.sources.map((s) => SOURCE_LABEL[s] ?? s).join(", ")}</span>
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {plumbing.length > 0 && (
              <details className="mt-2 text-xs">
                <summary className="muted cursor-pointer">Website building blocks from the import ({plumbing.length}): libraries, tags and certificates, not business systems</summary>
                <p className="secondary mt-1">{plumbing.join(" · ")}</p>
              </details>
            )}
          </Panel>

          <Panel icon={UsersRound} title="Board and advisers" meta={board.length > 0 ? `${board.length} ${board.length === 1 ? "person" : "people"}` : undefined}>
            {board.length === 0 ? <p className="muted text-xs">No board members or advisers found{account.tier === "T3" ? " (researched for T1 and T2 companies)" : ""}.</p> : (
              <ul className="grid gap-2">
                {board.map((p) => (
                  <li key={p.id} className="border-b pb-2 text-xs last:border-b-0 last:pb-0" style={{ borderColor: "var(--border-subtle)" }}>
                    <div className="flex flex-wrap items-center gap-2">
                      <b style={{ color: "var(--text-primary)" }}>{p.fullName}</b>
                      <span className="secondary">{p.title}</span>
                      <span className="rounded px-1.5 py-0.5 text-xs" style={{ background: "var(--indigo-bg)", color: "var(--indigo-strong)" }}>{STAKEHOLDER_LABEL[p.stakeholderType] ?? p.stakeholderType}</span>
                      <WrongButton kind="board" id={p.id} what={p.fullName} />
                    </div>
                    {p.influenceReason && <div className="muted mt-0.5">{p.influenceReason.split(". Source:")[0]}</div>}
                  </li>
                ))}
              </ul>
            )}
            {board.length > 0 && <p className="muted mt-2 text-xs">Directors and advisers are shown for context and account planning; they are never emailed by a sequence.</p>}
          </Panel>
        </div>
      </div>
      {wrong.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="muted cursor-pointer">Marked wrong ({wrong.length}): hidden, and research won't add them back</summary>
          <ul className="mt-2 grid gap-2">
            {wrong.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-2">
                <span><span className="line-through">{w.label}</span>{w.why && <span className="muted text-xs"> · {w.why}</span>}</span>
                <ActionButton action={restoreProfileItemAction.bind(null, w.kind, w.id)} className="btn btn-ghost btn-sm">Restore</ActionButton>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
