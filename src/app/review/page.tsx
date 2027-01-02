import { humanize } from "@/lib/labels";
import { GetStartedGuide } from "@/components/home/get-started-guide";
import { tierLabel } from "@/lib/tier-label";
import { WhyThisEmail } from "@/components/why-this-email";
import type { DraftBrief } from "@/lib/outreach/brief";
import Link from "next/link";
import type { ReviewStatus, ReviewType } from "@prisma/client";
import { ArrowUpRight, Check, CircleX, ClipboardCheck, ExternalLink, TriangleAlert, UserCheck, UserX } from "lucide-react";
import { db } from "@/lib/db";
import { ActionButton, ActionForm } from "@/components/client";
import { ago, date } from "@/components/ui";
import { Badge as Kb, Collapse, ConfidenceTag, EmptyState, EvidenceStatus, FormField } from "@/components/kit";
import { AgeBar, Page, PageHead, PickMenu, Tile, Tiles, Toolbar, ViewTabs } from "@/components/layout/frame";
import { approveRejectionAction, keepCompanyAction, moreResearchAction, recheckWaitingPeopleAction, resolveIdentityAction, resolveReviewAction, reviewDraftAction } from "../actions";
import { DecideButton, DecisionKeys, KeyNav } from "./decide";
import { BodyEditor } from "./body-editor";
import { ApproveDraft } from "./approve-draft";
import { GroupHead, GroupKeys } from "./group-actions";
import { SearchField } from "@/components/layout/client";
import { groupByReason } from "@/lib/review-groups";
import { claimMatches, compareClaim, type ClaimMatch, type DraftClaim } from "@/lib/outreach/claim-match";
import { sourceWord } from "@/lib/evidence-status";
import { wordLimit } from "@/lib/outreach/weak-points";
import { reviewLabel } from "@/lib/review-labels";
import { reasonText } from "@/lib/plain-text";
import { DECISION_FILTER_HELP, DECISION_FILTER_LABEL, DECISION_KIND, summarizeWaiting, typesFor } from "@/lib/decisions";

export const metadata = { title: "Approvals" };
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

// The tiles are the main type filter: four groups that add up to everything waiting.
const PERSON: ReviewType[] = ["identity_conflict", "no_usable_person"];
const RULE_OUT: ReviewType[] = ["proposed_rejection", "possible_blocker"];
const DANGER = new Set<ReviewType>(["possible_blocker", "proposed_rejection", "bounce_breaker", "budget_exceeded"]);
const toneOf = (t: ReviewType) => (DANGER.has(t) ? "rose" : t === "draft_approval" ? "jade" : "lilac");
const DAY = 86_400_000;
const ageLabel = (d: Date) => { const days = Math.floor((Date.now() - d.getTime()) / DAY); return days >= 1 ? `${days}d` : ago(d).replace(/ ago$/, ""); };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ type?: string; kind?: string; status?: string; view?: string; pick?: string; list?: string; q?: string }> }) {
  const sp = await searchParams;
  // ?type= takes one type or a comma list (each tile's own list); ?kind= is the Checks / Sign-offs grouping.
  const kind = sp.kind === "exception" || sp.kind === "approval" ? sp.kind : undefined;
  const typeList = (sp.type ?? "").split(",").filter((t) => t in DECISION_KIND) as ReviewType[];
  const types = typeList.length ? typeList : kind ? typesFor(kind) : undefined;
  // A search narrows the list and the groups alike (a group action covers exactly the items listed).
  const q = sp.q?.trim() ?? "";
  const typeWhere = { ...(types ? { type: { in: types } } : {}), ...(q ? { OR: [{ account: { name: { contains: q, mode: "insensitive" as const } } }, { contact: { fullName: { contains: q, mode: "insensitive" as const } } }, { reason: { contains: q, mode: "insensitive" as const } }] } : {}) };
  // Waiting (default) or the last 14 days' decisions, read-only.
  const decided = sp.status === "decided";
  const since = new Date(Date.now() - 14 * DAY);
  const statusWhere = decided ? { status: { in: ["resolved", "dismissed"] as ReviewStatus[] }, resolvedAt: { gte: since } } : { status: "open" as const };
  const include = { account: true, contact: { include: { fieldStates: true } } } as const;
  const [counts, items, companies, lookalikes, handoffs, decidedCount, oldest] = await Promise.all([
    db.reviewItem.groupBy({ by: ["type"], where: { status: "open" }, _count: true }),
    db.reviewItem.findMany({ where: { ...statusWhere, ...typeWhere }, orderBy: decided ? [{ resolvedAt: "desc" }] : [{ dueAt: "asc" }, { createdAt: "asc" }], take: 50, include }),
    // Waiting elsewhere, so everything a person must decide is reachable from here.
    db.prospectSuggestion.count({ where: { status: "new", origin: { not: "lookalike" } } }),
    db.prospectSuggestion.count({ where: { status: "new", origin: "lookalike", researchStatus: { in: ["done", "failed"] } } }),
    db.handoff.count({ where: { acknowledgedAt: null, blocked: false } }),
    db.reviewItem.count({ where: { status: { in: ["resolved", "dismissed"] }, resolvedAt: { gte: since } } }),
    db.reviewItem.findFirst({ where: { status: "open" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
  ]);
  // A link to one item (Home, Today, Vega) always opens that item, even past the first 50.
  if (sp.pick && !items.some((i) => i.id === sp.pick)) {
    const picked = await db.reviewItem.findFirst({ where: { id: sp.pick, ...statusWhere, ...typeWhere }, include });
    if (picked) items.unshift(picked);
  }
  // Waiting items are grouped by reason unless "One by one" is chosen. Groups count everything
  // waiting in this filter (a group action covers all of it); the list keeps the queue's order
  // inside each group, and J / K follow the list as shown.
  const grouped = !decided && sp.list !== "one";
  const waitingAll = grouped ? await db.reviewItem.findMany({ where: { status: "open", ...typeWhere }, orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }], take: 500, select: { id: true, type: true, reason: true, account: { select: { name: true } }, contact: { select: { fullName: true } } } }) : [];
  const groups = groupByReason(waitingAll);
  if (grouped) {
    const pos = new Map(groups.flatMap((g, gi) => g.items.map((it, ii) => [it.id, gi * 10_000 + ii] as const)));
    items.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
  }
  const draftIds = items.map((i) => i.draftId).filter(Boolean) as string[];
  const drafts = await db.draft.findMany({ where: { id: { in: draftIds } } });
  const evidenceIds = drafts.flatMap((d) => (d.claims as { factIds: string[] }[]).flatMap((c) => c.factIds));
  const evidence = await db.evidence.findMany({ where: { id: { in: evidenceIds } } });
  const evById = new Map(evidence.map((e) => [e.id, e]));
  const waiting = summarizeWaiting(counts as { type: ReviewType; _count: number }[]);
  const total = waiting.total;
  const n = (ts: ReviewType[]) => ts.reduce((t, k) => t + (waiting.byType[k] ?? 0), 0);
  const shownTotal = types ? n(types) : total;
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const threeAgo = new Date(dayStart.getTime() - 3 * DAY);
  const base = { status: "open" as const, ...typeWhere };
  const [aToday, aFew, aOld] = await Promise.all([
    db.reviewItem.count({ where: { ...base, createdAt: { gte: dayStart } } }),
    db.reviewItem.count({ where: { ...base, createdAt: { gte: threeAgo, lt: dayStart } } }),
    db.reviewItem.count({ where: { ...base, createdAt: { lt: threeAgo } } }),
  ]);
  const href = (qq: Record<string, string | undefined>) => `/review?${new URLSearchParams(Object.entries({ type: sp.type, kind, status: decided ? "decided" : undefined, list: sp.list === "one" ? "one" : undefined, q: q || undefined, ...qq }).filter(([, v]) => v) as [string, string][])}`;
  const idx = Math.max(0, items.findIndex((i) => i.id === sp.pick));
  const r = items[idx];
  const prev = idx > 0 ? href({ pick: items[idx - 1].id }) : undefined;
  const next = idx < items.length - 1 ? href({ pick: items[idx + 1].id }) : undefined;
  // Where a decision lands you: the next item, else the one before, else the same filtered list.
  const after = next ?? prev ?? href({});
  const draft = r?.draftId ? drafts.find((d) => d.id === r.draftId) : undefined;
  // The version this draft replaced (the research changed before it was approved).
  const earlier = draft?.replacesId ? await db.draft.findUnique({ where: { id: draft.replacesId }, select: { subject: true, body: true, reviewerNote: true, createdAt: true } }) : null;
  const reports = r?.type === "possible_blocker" || r?.type === "proposed_rejection" ? ((r.payload as { reports?: { kind: string; claim: string; quote: string | null; sourceUrl: string; publishedAt: string }[] } | null)?.reports ?? []) : [];

  // Tiles: the four groups (they add up to everything waiting) and the list each one opens.
  const restTypes = (Object.keys(waiting.byType) as ReviewType[]).filter((t) => ![...PERSON, ...RULE_OUT, "draft_approval"].includes(t));
  const list = (ts: ReviewType[]) => `/review?${new URLSearchParams({ type: ts.join(","), ...(decided ? { status: "decided" } : {}) })}`;
  const same = (ts: ReviewType[]) => typeList.length > 0 && typeList.length === ts.length && ts.every((t) => typeList.includes(t));
  // The finer "Type" menu: All, the Checks / Sign-offs grouping, then each type that has something waiting.
  const typeLabel = typeList.length ? typeList.map((t) => reviewLabel(t)).join(" + ") : kind ? DECISION_FILTER_LABEL[kind] : "All types";
  const keep = (q: Record<string, string>) => `/review?${new URLSearchParams({ ...q, ...(decided ? { status: "decided" } : {}), ...(sp.list === "one" ? { list: "one" } : {}) })}`;
  const elsewhere = [
    companies > 0 && { href: "/discover", label: "Companies to approve", n: companies },
    lookalikes > 0 && { href: "/import/lookalikes?view=review", label: "Lookalikes to review", n: lookalikes },
    handoffs > 0 && { href: "/handoffs", label: "Hand-offs to accept", n: handoffs },
  ].filter(Boolean) as { href: string; label: string; n: number }[];
  const oldDays = oldest ? Math.floor((Date.now() - oldest.createdAt.getTime()) / DAY) : 0;
  const isEmail = !decided && r?.type === "draft_approval" && !!draft;
  // Each claim against its saved quote: matches word for word, reworded, or no source at all.
  const draftClaims = (Array.isArray(draft?.claims) ? draft.claims : []) as unknown as DraftClaim[];
  const quotesOf = (c: DraftClaim) => (c.factIds ?? []).map((id) => evById.get(id)?.quote);
  const matched = claimMatches(draftClaims, (id) => evById.get(id)?.quote);
  const byId = new Map(items.map((i) => [i.id, i]));
  const itemLink = (it: (typeof items)[number]) => {
    const old = !decided && Date.now() - it.createdAt.getTime() > 3 * DAY;
    return (
      <Link key={it.id} href={href({ pick: it.id })} scroll={false} className={`dz-item pf-li ${toneOf(it.type)}${it.id === r?.id ? " on" : ""}`} aria-current={it.id === r?.id ? "true" : undefined}>
        <span className="pf-li-k">{reviewLabel(it.type)}</span>
        <span className="pf-li-t"><span>{[it.contact?.fullName, it.account?.name].filter(Boolean).join(" · ") || reviewLabel(it.type)}</span><span className={`pf-li-age${old ? " old" : ""}`}>{ageLabel(decided && it.resolvedAt ? it.resolvedAt : it.createdAt)}</span></span>
        <span className="pf-li-s">{reasonText(it.reason)}</span>
        {it.dueAt && it.dueAt < new Date() && !decided && <span className="dz-over">Overdue · due {date(it.dueAt)}</span>}
      </Link>
    );
  };

  return (
    <Page className="rv2">
      <GetStartedGuide step={(sp as { gs?: string }).gs} />
      <PageHead eyebrow="Engage" title="Approvals"
        sub={total ? <><b className="tnum">{total}</b> waiting for you{oldest ? <> · oldest {oldDays >= 1 ? `${oldDays} day${oldDays === 1 ? "" : "s"}` : "from today"}</> : null}{types ? <> · showing <span className="tnum">{shownTotal}</span></> : null}. Only a person can decide these.</> : "Nothing waiting for you. New decisions land here with their reason and evidence."}
        more={n(["identity_conflict"]) > 0 ? (
          <>
            <ActionButton action={recheckWaitingPeopleAction} className="btn" title="Free: uses what we already have. Same title written differently, or an email on the company's own domain, counts as confirmed."><UserCheck size={14} /> Re-check waiting people</ActionButton>
          </>
        ) : undefined} />

      <Tiles label="Waiting, by type">
        <Tile tone="lilac" label="Right person?" value={n(PERSON)} note="job or company doesn't match, or no usable contact" href={list(PERSON)} on={same(PERSON)} />
        <Tile tone="rose" label="Rule out a company?" value={n(RULE_OUT)} note="a rule or bad news says so" href={list(RULE_OUT)} on={same(RULE_OUT)} />
        <Tile tone="jade" label="Emails to approve" value={waiting.emails} note="drafts waiting for your sign-off" href={list(["draft_approval"])} on={same(["draft_approval"])} />
        <Tile tone="olive" label="Everything else" value={n(restTypes)} note="replies, refreshed drafts, budget and data checks" href={n(restTypes) ? list(restTypes) : "/review"} on={restTypes.length > 0 && same(restTypes)} />
      </Tiles>

      <Toolbar sticky={false} views={
        <ViewTabs label="Status" items={[
          { key: "w", label: "Waiting", n: total, href: href({ status: undefined, pick: undefined }), on: !decided },
          { key: "d", label: "Recently decided", n: decidedCount, href: href({ status: "decided", pick: undefined }), on: decided, title: "Decided in the last 14 days, read-only" },
        ]} />
      }>
        {!decided && (
          <ViewTabs label="List" items={[
            { key: "g", label: "By reason", href: href({ list: undefined, pick: undefined }), on: sp.list !== "one", title: "Same type and reason together; rule-outs and people checks can be decided as a group" },
            { key: "o", label: "One by one", href: href({ list: "one", pick: undefined }), on: sp.list === "one" },
          ]} />
        )}
        <PickMenu label="Type" current={typeLabel} on={!!types}>
          <Link href={keep({})} aria-current={!types ? "true" : undefined}>All types <span className="tnum">{total}</span></Link>
          <Link href={keep({ kind: "exception" })} title={DECISION_FILTER_HELP.exception} aria-current={kind === "exception" && !typeList.length ? "true" : undefined}>{DECISION_FILTER_LABEL.exception} <span className="tnum">{waiting.checks}</span></Link>
          <Link href={keep({ kind: "approval" })} title={DECISION_FILTER_HELP.approval} aria-current={kind === "approval" && !typeList.length ? "true" : undefined}>{DECISION_FILTER_LABEL.approval} <span className="tnum">{waiting.signOffs}</span></Link>
          <hr />
          {[...counts].sort((a, b) => b._count - a._count).map((c) => (
            <Link key={c.type} href={keep({ type: c.type })} aria-current={typeList.length === 1 && typeList[0] === c.type ? "true" : undefined}>{reviewLabel(c.type)} <span className="tnum">{c._count}</span></Link>
          ))}
        </PickMenu>
      </Toolbar>
      <div className="pf-bar2 rv7-bar">
        <SearchField placeholder="Search the approval queue" />
        <span className="pf-bar2-r"><span className="pf-count tnum">{items.length}{items.length === 50 ? "+" : ""} shown</span>{q && <Link href={href({ q: undefined, pick: undefined })} className="co7-reset">Reset</Link>}</span>
      </div>

      {items.length === 0 ? (
        <div className="k-table-wrap"><EmptyState icon={<ClipboardCheck size={20} />}
          title={q ? "Nothing matches" : decided ? "Nothing decided in the last 14 days" : types ? "Nothing waiting here" : "Nothing waiting for you"}
          text={decided ? "Decisions made here show up for 14 days, with what was decided." : types ? `No open ${kind && !typeList.length ? DECISION_FILTER_LABEL[kind].toLowerCase() : typeList.map((t) => reviewLabel(t).toLowerCase()).join(" or ")} right now.` : "When the pipeline needs a decision, it lands here with its reason and evidence."}
          action={types || decided ? <Link href="/review" className="btn btn-secondary btn-sm">See everything waiting</Link> : undefined} />
          {elsewhere.length > 0 && <Elsewhere items={elsewhere} />}
        </div>
      ) : (
        <div className={`rv2-grid${isEmail ? " three" : ""}`}>
          <KeyNav prev={prev} next={after} />
          {!decided && <DecisionKeys />}
          {grouped && <GroupKeys />}

          <nav className="rv2-queue" aria-label="Decisions">
            <div className="rv2-qhead">
              <span className="tnum">{idx + 1} of {items.length}{items.length === 50 ? "+" : ""}</span>
              {!decided && <AgeBar today={aToday} few={aFew} old={aOld} />}
            </div>
            {grouped ? groups.map((g) => {
              const shown = g.items.flatMap((x) => byId.get(x.id) ?? []);
              const names = g.items.map((x) => (g.type === "identity_conflict" ? [x.contact?.fullName, x.account?.name] : [x.account?.name ?? x.contact?.fullName]).filter(Boolean).join(" · ") || reviewLabel(g.type));
              return (
                <section key={g.key} className="rv2-group" data-group={g.key} data-current={r && g.items.some((x) => x.id === r.id) ? "" : undefined} aria-label={`${g.reason ?? reviewLabel(g.type)}, ${g.items.length}`}>
                  <GroupHead kind={g.reason ? reviewLabel(g.type) : ""} reason={g.reason ?? reviewLabel(g.type)} ids={g.items.map((x) => x.id)} names={names} actions={g.actions} />
                  <Collapse group={[g.key, sp.type ?? "", kind ?? ""].join("|")}>{shown.map(itemLink)}</Collapse>
                  {g.items.length > shown.length && <p className="rv2-gmore">and {g.items.length - shown.length} more, listed once these are decided</p>}
                </section>
              );
            }) : (
            /* A decided item closes up when it leaves; another filter or view swaps the list at once. */
            <Collapse group={[sp.type ?? "", kind ?? "", decided ? "decided" : ""].join("|")}>{items.map(itemLink)}</Collapse>
            )}
            {elsewhere.length > 0 && <Elsewhere items={elsewhere} />}
          </nav>

          {r && (
            <section className="dz-pane rv2-pane" aria-label="Decision">
              <header className="rv2-head">
                <Kb tone={DANGER.has(r.type) ? "danger" : r.type === "draft_approval" ? "accent" : "warning"}>{reviewLabel(r.type)}</Kb>
                <h2>{reasonText(r.reason)}</h2>
                <p className="dz-meta">
                  {r.account && <Link href={`/accounts/${r.account.id}`}>{r.account.name}</Link>}
                  {r.account?.tier && <> · {tierLabel(r.account.tier)}</>} · opened {ago(r.createdAt)}{r.dueAt ? ` · due ${date(r.dueAt)}` : ""}
                </p>
              </header>

              {decided ? (
                <div className="dz-body">
                  <p className="dz-explain"><b>{r.status === "resolved" ? "Resolved" : "Dismissed"}</b>{r.resolvedAt ? ` ${ago(r.resolvedAt)}` : ""}{r.resolution ? ` · ${r.resolution}` : ""}</p>
                  <p className="dz-meta">Read-only: this decision is already made.{r.account ? <> <Link href={`/accounts/${r.account.id}`}>Open {r.account.name}</Link> to see what happened next.</> : ""}</p>
                </div>
              ) : (<>

              {(r.type === "possible_blocker" || r.type === "proposed_rejection") && (
                <div className="dz-body">
                  <p className="dz-explain">{r.type === "possible_blocker" ? "The research found news that might rule this company out, but only one source reports it. Nothing is ruled out until you decide." : "A rule would rule this company out. It stays paused, not rejected, until you decide. Keep it and the rule no longer stops it."}</p>
                  <ul className="dz-reports">
                    {reports.map((x, i) => (
                      <li key={i}>
                        <Kb tone="warning">{humanize(x.kind)}</Kb>
                        <p>{x.claim}</p>
                        {x.quote && <blockquote>“{x.quote}”</blockquote>}
                        <a href={x.sourceUrl} target="_blank" rel="noreferrer">{(() => { try { return new URL(x.sourceUrl).hostname.replace(/^www\./, ""); } catch { return x.sourceUrl; } })()} · {date(new Date(x.publishedAt))} <ExternalLink size={11} /></a>
                      </li>
                    ))}
                  </ul>
                  <ActionBar>
                    <span data-key="a"><DecideButton action={keepCompanyAction.bind(null, r.id)} label={<>Keep company <kbd>A</kbd></>} done="Kept" kind="primary" next={after} /></span>
                    <DecideButton action={moreResearchAction.bind(null, r.id)} label="Research again" done="Researching again" next={after} />
                    <span data-key="r"><DecideButton action={approveRejectionAction.bind(null, r.id)} label={<>Approve rejection <kbd>R</kbd></>} done="Ruled out" kind="danger" next={after} /></span>
                  </ActionBar>
                </div>
              )}

              {r.type === "identity_conflict" && r.contact && (
                <div className="dz-body">
                  <dl className="dz-fields">
                    {["email", "title", "company"].map((f) => {
                      const st = r.contact!.fieldStates.find((x) => x.field === f);
                      return <div key={f}><dt>{f[0].toUpperCase() + f.slice(1)}</dt><dd><ConfidenceTag status={st?.status ?? "unknown"} /> <span className="mono">{st?.value ?? "—"}</span></dd></div>;
                    })}
                    {(r.payload as { providerEmployer?: string } | null)?.providerEmployer && <div><dt>Provider says employer</dt><dd className="mono">{(r.payload as { providerEmployer: string }).providerEmployer}</dd></div>}
                  </dl>
                  <ActionBar>
                    <span data-key="a"><DecideButton action={resolveIdentityAction.bind(null, r.id, "confirm")} label={<><UserCheck size={14} /> Confirm identity <kbd>A</kbd></>} done="Identity confirmed" kind="primary" next={after} /></span>
                    <span data-key="r"><DecideButton action={resolveIdentityAction.bind(null, r.id, "drop")} label={<><UserX size={14} /> Drop contact <kbd>R</kbd></>} done="Contact dropped" next={after} /></span>
                  </ActionBar>
                </div>
              )}

              {isEmail && draft && (
                <ActionForm action={reviewDraftAction} className="dz-form rv2-email" resetOnSuccess={false} successHref={after}>
                  <input type="hidden" name="draftId" value={draft.id} />
                  <p className="dz-meta">To {r.contact ? <Link href={`/people/${r.contact.id}`}>{r.contact.fullName}</Link> : null}{r.contact?.titleNormalized ? ` · ${r.contact.titleNormalized}` : ""} · <span className="mono">{r.contact?.email}</span></p>
                  <FormField label="Subject"><input name="subject" defaultValue={draft.subject} className="glass-input" /></FormField>
                  <FormField label="Body" hint="Edits must keep the unsubscribe line and sender address."><BodyEditor name="body" initial={draft.body} limit={wordLimit(r.account?.sellerId)} /></FormField>
                  <FormField label="Note (optional): why you edited or rejected it"><input name="note" className="glass-input" placeholder="e.g. too long, wrong person, claim not strong enough" /></FormField>
                  <ActionBar>
                    <ApproveDraft key={draft.id} reworded={matched.reworded} noSource={matched.noSource} />
                  </ActionBar>
                </ActionForm>
              )}

              {r.type === "needs_human_reply" && (r.payload as { body?: string } | null)?.body && <blockquote className="dz-quote">“{(r.payload as { body: string }).body}”</blockquote>}

              {!["possible_blocker", "proposed_rejection", "identity_conflict", "draft_approval"].includes(r.type) && (
                <ActionBar>
                  <span data-key="a"><DecideButton action={resolveReviewAction.bind(null, r.id, "resolved", undefined)} label={<><Check size={14} /> Resolve <kbd>A</kbd></>} done="Resolved" kind="primary" next={after} /></span>
                  <span data-key="r"><DecideButton action={resolveReviewAction.bind(null, r.id, "dismissed", undefined)} label={<>Dismiss <kbd>R</kbd></>} done="Dismissed" kind="ghost" next={after} /></span>
                </ActionBar>
              )}
              </>)}
            </section>
          )}

          {isEmail && draft && (
            <aside className="rv2-evidence" aria-label="Evidence">
              <WhyThisEmail brief={draft.brief as unknown as DraftBrief | null} />
              {(draft.useCase || draft.painPoint) && <p className="dz-explain"><b>Angle:</b> {humanize(draft.useCase)}{draft.painPoint ? ` — ${draft.painPoint}` : ""}</p>}
              <section className="dz-claims">
                <h3>Claims in this email, with sources</h3>
                {draftClaims.length === 0 ? <p className="cm-none">No factual claims found</p> : (
                  <ol>
                    {draftClaims.map((c, i) => {
                      const match = matched.results[i];
                      const cmp = match === "reworded" ? compareClaim(c.text, quotesOf(c)) : null;
                      // The AI claim checker's verdict, kept only when it disagrees: a positive label comes from the quote alone.
                      const chk = Array.isArray(draft.claimCheck) ? (draft.claimCheck as { supported: boolean; reason: string }[])[i] : undefined;
                      return (
                        <li key={i}>
                          <MatchBadge match={match} />
                          {cmp ? (
                            <div className="cm-compare">
                              <p><span className="cm-k">Email</span>“{cmp.parts.map((p, j) => (p.added ? <u key={j}>{p.text}</u> : <span key={j}>{p.text}</span>))}”</p>
                              <p><span className="cm-k">Source</span>“{cmp.quote}”</p>
                              {cmp.onlyLeftOut && <p className="cm-note">Words from the source are left out, or the punctuation differs.</p>}
                            </div>
                          ) : <p>“{c.text}”</p>}
                          {chk && !chk.supported && <Kb tone="danger">Claim checker: not supported</Kb>}
                          {(c.factIds ?? []).map((id) => { const e = evById.get(id); return e ? <span key={id} className="dz-src dz-src-line"><EvidenceStatus status={e.status} /><a href={e.sourceUrl} target="_blank" rel="noreferrer">{e.publisher || hostOf(e.sourceUrl)} <ExternalLink size={10} aria-hidden /></a><span>{sourceWord(e.sourceType)}</span><span>{date(e.publishedAt)}</span></span> : <span key={id} className="dz-over">Missing fact</span>; })}
                        </li>
                      );
                    })}
                  </ol>
                )}
                {draftClaims.length > 0 && draft.claimCheck == null && <p className="dz-meta">Claim checker unavailable: read each claim against its source.</p>}
              </section>
              {earlier && (
                <details className="wte rv2-earlier">
                  <summary>Earlier version ({ago(earlier.createdAt)}){earlier.reviewerNote ? ` · ${earlier.reviewerNote.replace(/^Replaced before approval: /, "replaced because of ")}` : ""}</summary>
                  <p className="mt-2 font-semibold">{earlier.subject}</p>
                  <pre className="secondary mt-1 whitespace-pre-wrap font-sans text-sm">{earlier.body.split(/\n\n[^\n]*\n[^\n]* · /)[0]}</pre>
                </details>
              )}
            </aside>
          )}
        </div>
      )}
    </Page>
  );
}

const MATCH: Record<ClaimMatch, { label: string; Icon: typeof Check; title: string }> = {
  matches: { label: "Matches source", Icon: Check, title: "The email says what the saved quote says, word for word." },
  reworded: { label: "Reworded", Icon: TriangleAlert, title: "The email's words differ from the saved quote." },
  no_source: { label: "No source", Icon: CircleX, title: "No saved quote backs this claim." },
};
/** How a claim compares with its saved quote: always an icon and a word, never colour alone. */
function MatchBadge({ match }: { match: ClaimMatch }) {
  const { label, Icon, title } = MATCH[match];
  return <span className={`cm-badge ${match}`} title={title}><Icon size={12} aria-hidden /> {label}</span>;
}

/** The decision buttons: always visible at the bottom of the pane, with the keyboard keys. */
function ActionBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="dz-actions rv2-bar">
      <div className="rv2-bar-a">{children}</div>
      <p className="dz-keys"><kbd>J</kbd> next · <kbd>K</kbd> previous</p>
    </div>
  );
}

/** Decisions that are made on other pages, listed at the foot of the queue. */
function Elsewhere({ items }: { items: { href: string; label: string; n: number }[] }) {
  return (
    <div className="rv2-else">
      <small>Also waiting elsewhere</small>
      {items.map((x) => <Link key={x.href} href={x.href}>{x.label} <span className="tnum">{x.n}</span> <ArrowUpRight size={12} aria-hidden /></Link>)}
    </div>
  );
}
