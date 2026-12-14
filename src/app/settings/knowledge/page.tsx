import { humanize } from "@/lib/labels";
import Link from "next/link";
import { Plus, RefreshCw, Trash2, X } from "lucide-react";
import { db } from "@/lib/db";
import { ensureSellerPacks } from "@/lib/seller";
import { activeSellerState } from "@/lib/scope";
import { canEditClient } from "@/lib/client-access";
import { getAdapters } from "@/lib/adapters";
import { ensureIndexed, knowledgeStats } from "@/lib/knowledge/rag/store";
import { Card, ago } from "@/components/ui";
import { Page, PageHead, PickMenu, Pager, Toolbar, ViewTabs } from "@/components/layout/frame";
import { SearchField } from "@/components/layout/client";
import { ActionButton } from "@/components/client";
import { deleteDocumentAction, reindexAction } from "./actions";
import { AddDocumentForm, KIND_LABEL, KnowledgeSearch } from "./kb-client";

export const metadata = { title: "Knowledge base" };
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const ORIGIN_LABEL: Record<string, string> = { built_in: "Built in", upload: "Added", learned: "Learned from replies" };

export default async function KnowledgePage({ searchParams }: { searchParams: Promise<{ origin?: string; q?: string; kind?: string; page?: string; add?: string }> }) {
  const sp0 = await searchParams;
  const origin = ["built_in", "upload", "learned"].includes(sp0.origin ?? "") ? sp0.origin : undefined;
  const q = sp0.q?.trim() ?? "";
  const kind = sp0.kind && KIND_LABEL[sp0.kind] ? sp0.kind : undefined;
  const page = Math.max(1, Number(sp0.page) || 1);
  const PER = 50;
  await ensureSellerPacks();
  // The client in view, with its own brain: nothing is indexed (written) for a client whose brain is unfinished.
  const { id: clientId, pack: sp, ready } = await activeSellerState();
  const canEdit = await canEditClient(clientId);
  const embedder = getAdapters().embedder;
  let indexError: string | null = null;
  try {
    if (ready) await ensureIndexed(sp);
  } catch (e) {
    indexError = e instanceof Error ? e.message.slice(0, 200) : String(e);
  }
  const where = { sellerId: clientId, ...(origin ? { origin } : {}), ...(kind ? { kind } : {}), ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}) };
  const [stats, docs, total] = await Promise.all([
    knowledgeStats(clientId),
    db.knowledgeDoc.findMany({
      where,
      skip: (page - 1) * PER,
      take: PER,
      orderBy: [{ origin: "desc" }, { kind: "asc" }, { title: "asc" }],
      select: { id: true, title: true, kind: true, origin: true, approved: true, url: true, updatedAt: true, _count: { select: { chunks: true } } },
    }),
    db.knowledgeDoc.count({ where }),
  ]);
  const adding = canEdit && sp0.add === "1";
  const href = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ origin, q: q || undefined, kind, add: adding ? "1" : undefined, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/settings/knowledge${u.size ? `?${u}` : ""}`;
  };
  const count = (o: string) => stats.byKind.filter((b) => b.origin === o).reduce((a, b) => a + b._count, 0);
  const otherModel = stats.models.filter((m) => m.model !== embedder.model);

  const all = count("built_in") + count("upload") + count("learned");
  return (
    <Page className="kb2">
      <PageHead
        eyebrow="Admin"
        title="Knowledge base"
        sub={<>What drafts can draw on: research, the writing playbook, personas, objection answers and your own material. <span className="tnum">{count("built_in")}</span> built in · <span className="tnum">{count("upload")}</span> added · <span className="tnum">{count("learned")}</span> learned · <span className="tnum">{stats.chunks.toLocaleString()}</span> chunks{stats.lastUpdated ? `, updated ${ago(stats.lastUpdated)}` : ""} · search {embedder.live ? "by meaning" : "by words"}.</>}
        actions={<>
          {canEdit && <Link href={href({ add: adding ? undefined : "1" })} scroll={false} className={adding ? "btn btn-secondary" : "btn btn-primary"}>{adding ? <><X size={15} /> Close</> : <><Plus size={15} /> Add document</>}</Link>}
          {canEdit && ready && <ActionButton action={reindexAction} className="btn btn-secondary"><RefreshCw size={15} /> Re-index</ActionButton>}
        </>}
      />
      {!ready && <p className="read-surface mb-4 rounded-xl px-4 py-3 text-sm" role="status">{sp.name || clientId}&apos;s Account Brain isn&apos;t complete yet, so its built-in documents aren&apos;t added. Documents you add here are kept for this client only.{canEdit && <> <Link href={`/brain?client=${encodeURIComponent(clientId)}`} className="underline">Finish the Account Brain</Link></>}</p>}

      {indexError && <p className="read-surface mb-4 rounded-xl px-4 py-3 text-sm" role="alert" style={{ color: "var(--stop, var(--rose-ink))" }}>Indexing failed: {indexError}. Drafts are still written, without the knowledge base.</p>}

      {otherModel.length > 0 && <p className="muted mt-2 text-xs">{otherModel.reduce((a, m) => a + m.chunks, 0)} chunks were embedded with another model ({otherModel.map((m) => m.model).join(", ")}). Re-index to switch them to {embedder.model}.</p>}

      <div className="kb2-grid">
        <section className="kb2-docs" aria-label="Documents">
          <Toolbar sticky={false} views={<ViewTabs items={[["", "All", all], ["built_in", "Built in", count("built_in")], ["upload", "Added", count("upload")], ["learned", "Learned", count("learned")]].map(([k, l, n]) => ({ key: String(k) || "all", label: l, n: Number(n), href: href({ origin: (k as string) || undefined, page: undefined }), on: (origin ?? "") === k }))} />}>
            <SearchField placeholder="Search titles" />
            <PickMenu label="Type" current={kind ? KIND_LABEL[kind] : "All types"} on={Boolean(kind)}>
              <Link href={href({ kind: undefined, page: undefined })} aria-current={!kind ? "true" : undefined}>All types</Link>
              {Object.entries(KIND_LABEL).map(([k, l]) => <Link key={k} href={href({ kind: k, page: undefined })} aria-current={kind === k ? "true" : undefined}>{l}</Link>)}
            </PickMenu>
          </Toolbar>
          <div className="pf-table">
            {docs.length === 0 ? <p className="muted so-pad text-sm">{q || kind ? "No documents match. Clear the search or type filter." : "No documents here yet."}</p> : (
            <div className="table-scroll">
              <table className="data">
                <thead><tr><th>Document</th><th>Kind</th><th>From</th><th className="text-right">Chunks</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td className="max-w-[360px]">
                        <span className="strong">{d.title}</span>
                        {d.approved && <span className="chip ml-2">may be stated</span>}
                        {d.url && <a href={d.url} target="_blank" rel="noreferrer" className="muted ml-2 text-xs underline">source</a>}
                      </td>
                      <td className="text-xs">{KIND_LABEL[d.kind] ?? humanize(d.kind)}</td>
                      <td className="text-xs">{ORIGIN_LABEL[d.origin] ?? d.origin}</td>
                      <td className="tnum text-right">{d._count.chunks}</td>
                      <td className="muted whitespace-nowrap text-xs">{ago(d.updatedAt)}</td>
                      <td>{canEdit && d.origin !== "built_in" && <ActionButton action={deleteDocumentAction.bind(null, d.id)} className="btn btn-icon" title="Remove" confirm={`Remove "${d.title}" from the knowledge base?`}><Trash2 size={15} aria-label="Remove" /></ActionButton>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </div>
          <Pager from={total ? (page - 1) * PER + 1 : 0} to={Math.min(total, page * PER)} total={total} prev={page > 1 ? href({ page: String(page - 1) }) : undefined} next={page * PER < total ? href({ page: String(page + 1) }) : undefined} />
        </section>
        <aside className="kb2-rail">
          {adding ? (
            <Card title="Add a document" sub="Case studies, call notes, objection answers, emails that got replies. The more of your own, the better the drafts.">
              <AddDocumentForm />
            </Card>
          ) : (
            <Card title="Ask the knowledge base" sub="The same search the writer runs before each message. Type what a message is about.">
              <KnowledgeSearch />
            </Card>
          )}
        </aside>
      </div>
    </Page>
  );
}
