import Link from "next/link";
import { Activity, Brain, ClipboardCheck, DollarSign, Library, Mail, Megaphone, Plug, Send, Users } from "lucide-react";
import { db } from "@/lib/db";
import { getMe } from "@/lib/me";
import { aiPause } from "@/lib/admin/ai-pause";
import { integrations } from "@/lib/admin/integrations";
import { activeSellerState } from "@/lib/scope";
import { emailReadiness } from "@/lib/email/readiness";
import { ensureSellerPacks } from "@/lib/seller";
import { ago } from "@/components/ui";
import { Page, PageHead } from "@/components/layout/frame";
import { SearchField } from "@/components/layout/client";
import type { Icon } from "@/lib/nav";
import { plural } from "@/lib/plain-text";

export const metadata = { title: "Admin overview" };
export const dynamic = "force-dynamic";

type Row = { key: string; href: string; icon: Icon; title: string; status: string; ok: boolean; sa?: boolean; info?: boolean };

const AUTONOMY: Record<string, string> = { review_all: "A person approves every email", auto_t3: "Broad-priority emails that pass every check go out", auto_all: "Emails that pass every check go out" };

/** Admin: workspace setup as a checklist with live status. Rows that need attention come first. */
export default async function AdminHome({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await ensureSellerPacks();
  const me = await getMe();
  const sup = Boolean(me?.superAdmin);
  const full = Boolean(me?.fullSuperAdmin);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const brain = await activeSellerState();
  const [list, paused, users, clients, spend, queued, campaigns, senders, docs, brainEdit, er] = await Promise.all([
    integrations(),
    aiPause(),
    db.user.count({ where: { status: "active" } }),
    db.client.count(),
    db.ledgerEntry.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { amountMicros: true } }),
    db.account.count({ where: { pipelineStatus: "queued", mergedIntoId: null } }),
    db.campaign.count({ where: { active: true } }),
    db.senderProfile.count({ where: { active: true } }),
    db.knowledgeDoc.count({ where: { sellerId: brain.id } }),
    db.sellerPackRevision.findFirst({ where: { sellerId: brain.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }).catch(() => null),
    emailReadiness(brain.id),
  ]);
  const used = list.filter((i) => i.state !== "planned");
  // Sample mode (test copies) runs on stand-in services: on, as far as setup goes.
  const isOn = (st: string) => st === "connected" || st === "sample";
  const live = used.filter((i) => isOn(i.state)).length;
  const off = used.filter((i) => !isOn(i.state)).map((i) => i.name.replace(" (AI)", ""));
  const usd = (spend._sum.amountMicros ?? 0) / 1_000_000;

  const rows: Row[] = [
    { key: "brain", href: "/brain", icon: Brain, title: "Account Brain", ok: brain.ready, status: brain.ready ? `Complete${brainEdit?.createdAt ? ` · edited ${ago(brainEdit.createdAt)}` : ""}` : "Not finished: research, scoring and drafting wait for it" },
    { key: "email", href: "/settings?s=email-readiness", icon: Mail, title: "Email readiness", ok: er.ready, status: er.ready ? "Approved emails can go out" : `Held until done: ${er.missing.join(", ")}` },
    { key: "senders", href: "/settings?s=senders", icon: Send, title: "Senders", ok: senders > 0, status: senders ? `${senders} active` : "None yet: add a sender before importing" },
    { key: "campaigns", href: "/settings?s=campaigns", icon: Megaphone, title: "Campaigns", ok: campaigns > 0, status: campaigns ? `${campaigns} active` : "None yet" },
    { key: "approval", href: "/settings?s=approval", icon: ClipboardCheck, title: "Approval rules", ok: true, info: true, status: AUTONOMY[brain.pack.autonomy] ?? "A person approves every email" },
    { key: "knowledge", href: "/settings/knowledge", icon: Library, title: "Knowledge base", ok: docs > 0, status: docs ? `${docs.toLocaleString()} document${docs === 1 ? "" : "s"}` : "No documents yet" },
    { key: "integrations", href: "/admin/integrations", icon: Plug, title: "Integrations", sa: true, ok: off.length === 0, status: `${live} of ${used.length} on${off.length ? ` · off: ${off.slice(0, 3).join(", ")}${off.length > 3 ? "…" : ""}` : ""}` },
    { key: "team", href: "/team", icon: Users, title: "Team & Access", sa: true, ok: true, info: true, status: `${plural(users, "person")} · ${clients} client${clients === 1 ? "" : "s"}` },
    ...(full ? [
      { key: "health", href: "/team?tab=system", icon: Activity, title: "System health", sa: true, ok: !paused, status: `${paused ? "AI paused" : "AI on"} · ${queued} compan${queued === 1 ? "y" : "ies"} in the queue` },
      { key: "spend", href: "/team?tab=system", icon: DollarSign, title: "Usage & spend", sa: true, ok: true, info: true, status: `$${usd.toFixed(2)} recorded this month` },
    ] : []),
  ].filter((r) => !r.sa || sup);
  // Needs attention first; otherwise the order above.
  const q = (await searchParams).q?.trim().toLowerCase() ?? "";
  const hit = (r: Row) => !q || `${r.title} ${r.status}`.toLowerCase().includes(q);
  const sorted = [...rows.filter((r) => !r.ok), ...rows.filter((r) => r.ok)].filter(hit);
  const checks = rows.filter((r) => !r.info);
  const done = checks.filter((r) => r.ok).length;
  const attention = rows.filter((r) => !r.ok).length;

  return (
    <Page className="ad2">
      <PageHead
        eyebrow="Admin"
        title="Overview"
        sub={<>Setup is <b className="tnum">{done} of {checks.length}</b> complete{attention ? <> · <span className="ad2-att">{attention} need{attention === 1 ? "s" : ""} attention</span></> : " · nothing needs attention"}.</>}
      />
      <div className="pf-bar2 ad7-bar">
        <SearchField placeholder="Find a setup step" />
        <span className="pf-bar2-r"><span className="pf-count tnum">{sorted.length} shown</span>{q && <Link href="/admin" className="co7-reset">Reset</Link>}</span>
      </div>
      {sorted.length === 0 && <p className="muted text-sm">No setup step matches.</p>}
      <ul className="ad2-list" aria-label="Workspace setup">
        {sorted.map((r) => {
          const I = r.icon;
          return (
            <li key={r.key}>
              <Link href={r.href} className={r.ok ? "ad2-row" : "ad2-row bad"}>
                <span className="ad2-ic" aria-hidden><I size={17} /></span>
                <span className="ad2-t">{r.title}{r.sa && <span className="ad2-sa" title="Super Admin only">Super Admin</span>}</span>
                <span className="ad2-s">{!r.info && <i className={r.ok ? "ok" : "no"} aria-label={r.ok ? "Done" : "Needs attention"} />}{r.status}</span>
                <span className="ad2-go">Open ›</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Page>
  );
}
