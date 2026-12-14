import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { Page, PageHead } from "@/components/layout/frame";
import { activeSellerId } from "@/lib/scope";
import { canEditClient } from "@/lib/client-access";
import { DEFAULT_SELLER_ID, builtInPack, ensureSellerPacks, loadSeller, packSource } from "@/lib/seller";
import { listRevisions, versionUsage } from "@/lib/seller/edit";
import { PackEditor, type RevisionRow } from "./pack-editor";

export const metadata = { title: "Edit seller profile" };
export const dynamic = "force-dynamic";

export default async function EditSellerPage({ searchParams }: { searchParams: Promise<{ seller?: string }> }) {
  const sellerId = (await searchParams).seller ?? (await activeSellerId());
  if (!builtInPack(sellerId)) notFound();
  // Only someone who may edit that client's Account Brain sees (or saves) its profile, whatever the address says.
  if (!(await canEditClient(sellerId))) notFound();
  await ensureSellerPacks();
  const { pack, version } = loadSeller(sellerId);
  const source = packSource(sellerId);
  const revisions = await listRevisions(sellerId);
  const usage = await versionUsage(sellerId, [...new Set(revisions.map((r) => r.version))]);
  const rows: RevisionRow[] = revisions.map((r) => ({
    id: r.id,
    version: r.version,
    changed: r.changed,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
    isReset: r.pack == null,
    facts: usage.get(r.version)?.facts ?? 0,
    drafts: usage.get(r.version)?.drafts ?? 0,
  }));
  return (
    <Page>
      <Link href="/brain?s=profile" className="pf-back"><ArrowLeft size={14} /> Account Brain</Link>
      <PageHead
        eyebrow="Advanced editor"
        title={`Edit ${pack.name}`}
        help="Every save is a new version that runs use at once; any earlier version can be restored."
        sub={<>Active version <code className="mono">{version}</code> · {rows.length} saved version{rows.length === 1 ? "" : "s"}.</>}
      />
      {/* Remount on a new active version so the form starts from what was saved. */}
      <PackEditor key={version} sellerId={sellerId} base={pack} builtIn={source.source === "built-in"} source={{ rejected: source.rejected?.problems ?? null }} revisions={rows} />
    </Page>
  );
}
