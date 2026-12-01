"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { logAction, refresh } from "@/lib/action-utils";
import { newContext } from "@/lib/pipeline/context";
import { unscoped } from "@/lib/scope";
import { FX_TO_USD, normFiscalYear, parseUnit, toAbsolute, toUsd, type Unit } from "@/lib/profile/money";
import type { ActionState } from "@/app/actions";

/** Research the company profile again now (all parts this tier gets), charged to the company's budget. */
export async function refreshProfileAction(accountId: string): Promise<ActionState> {
  // The scoped read is the access check: a user only refreshes companies they can see.
  const account = await db.account.findUnique({ where: { id: accountId } });
  if (!account) return { ok: false, message: "Company not found" };
  await logAction("profile.refresh", { accountId });
  const { researchAllowed } = await import("@/lib/admin/research-clients");
  if (!(await researchAllowed(account.sellerId))) return { ok: false, message: account.sellerId === "test" ? "The Test client uses sample data only: no live research" : "Live research is not available for this account right now." };
  const { startJob } = await import("@/lib/jobs");
  const { decider } = await import("@/lib/action-utils");
  return startJob("profile_refresh", { sellerId: account.sellerId, accountId, label: `Refresh profile: ${account.name}`, createdBy: await decider() });
}

/** Financial capacity is part of fit: re-score after the profile changes. */
async function rescore(accountId: string) {
  const { rescoreFit } = await import("@/lib/pipeline/fit-research");
  const a = await db.account.findUnique({ where: { id: accountId } });
  if (a) await unscoped(() => rescoreFit(a));
}

const num = z.union([z.literal(""), z.coerce.number().finite()]).transform((v) => (v === "" ? null : v));

const recordSchema = z.object({
  accountId: z.string().min(1),
  fiscalYear: z.string().trim().min(2, "Enter the fiscal year, e.g. FY2024-25"),
  periodEnd: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).transform((v) => v || null),
  currency: z.string().refine((c) => Boolean(FX_TO_USD[c]), "Choose a currency"),
  unit: z.enum(["units", "thousand", "lakh", "million", "crore", "billion"]),
  revenue: num, netProfit: num, ebitda: num, totalAssets: num, totalDebt: num,
  kind: z.enum(["filing", "provider"]),
  document: z.string().trim().min(3, "Say which document or provider the figures come from").max(300),
  reference: z.string().trim().max(500).optional(),
  note: z.string().trim().max(500).optional(),
});

/**
 * A legally obtained financial record: figures from an audited annual report, a government
 * filing (e.g. bought from the company registry) or a licensed data provider. These outrank web
 * research for the same fiscal year and are marked verified, with who added them and from what.
 */
export async function addFinancialRecordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const raw = Object.fromEntries(["accountId", "fiscalYear", "periodEnd", "currency", "unit", "revenue", "netProfit", "ebitda", "totalAssets", "totalDebt", "kind", "document", "reference", "note"].map((k) => [k, String(fd.get(k) ?? "").replace(/,/g, k === "document" || k === "note" || k === "reference" ? "," : "")]));
  const p = recordSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const d = p.data;
  const account = await db.account.findUnique({ where: { id: d.accountId } });
  if (!account) return { ok: false, message: "Company not found" };
  const fy = normFiscalYear(d.fiscalYear);
  if (!fy) return { ok: false, message: "Fiscal year not recognised: write it like FY2024-25, FY25 or 2025" };
  if (Number(fy.slice(2)) > new Date().getUTCFullYear() + 1) return { ok: false, message: `${fy} is in the future` };
  if (d.revenue == null && d.netProfit == null && d.totalAssets == null) return { ok: false, message: "Enter at least revenue, net profit or total assets" };
  if (d.revenue != null && d.revenue <= 0) return { ok: false, message: "Revenue must be above zero" };
  const unit = parseUnit(d.unit) as Unit;
  const abs = (v: number | null) => toAbsolute(v, unit);
  const revenue = abs(d.revenue);
  const netProfit = abs(d.netProfit);
  if (revenue != null && netProfit != null && Math.abs(netProfit) > revenue * 1.5) return { ok: false, message: "Net profit is larger than revenue: check the figures and the unit" };
  const reference = d.reference && /^https?:\/\//.test(d.reference) ? d.reference : null;
  await logAction("financials.add", { accountId: d.accountId });
  const { getMe } = await import("@/lib/me");
  const me = await getMe();
  const data = {
    periodEnd: d.periodEnd ? new Date(`${d.periodEnd}T00:00:00Z`) : null, currency: d.currency,
    revenue, netProfit, ebitda: abs(d.ebitda), totalAssets: abs(d.totalAssets), totalDebt: abs(d.totalDebt),
    revenueUsd: toUsd(revenue, d.currency), netProfitUsd: toUsd(netProfit, d.currency),
    provider: d.kind === "provider" ? d.document : null, sourceUrls: reference ? [reference] : [], quotes: [],
    publisher: d.document, status: "verified" as const, reports: 1, addedBy: me?.email ?? "a team member",
    note: [d.kind === "filing" ? `From: ${d.document}` : `Provider: ${d.document}`, d.reference && !reference ? `Reference: ${d.reference}` : null, d.note].filter(Boolean).join(" · "),
  };
  await db.companyFinancial.upsert({
    where: { accountId_fiscalYear_source: { accountId: d.accountId, fiscalYear: fy, source: d.kind } },
    create: { accountId: d.accountId, fiscalYear: fy, source: d.kind, ...data },
    update: data,
  });
  const { refreshProfileSummary } = await import("@/lib/profile/run");
  await refreshProfileSummary(d.accountId);
  await rescore(d.accountId);
  refresh(`/accounts/${d.accountId}`);
  return { ok: true, message: `${fy} saved as a verified ${d.kind === "filing" ? "filed" : "provider"} record; it now outranks web figures for that year` };
}

export async function removeFinancialRecordAction(id: string): Promise<ActionState> {
  const row = await db.companyFinancial.findUnique({ where: { id }, include: { account: { select: { id: true } } } });
  // Scoped: the account include only resolves for companies this user can see.
  if (!row || !(await db.account.findUnique({ where: { id: row.accountId }, select: { id: true } }))) return { ok: false, message: "Record not found" };
  if (row.source === "web") return { ok: false, message: "Web figures can't be deleted; flag the source fact instead" };
  await logAction("financials.remove", { accountId: row.accountId });
  await db.companyFinancial.delete({ where: { id } });
  const { refreshProfileSummary } = await import("@/lib/profile/run");
  await refreshProfileSummary(row.accountId);
  await rescore(row.accountId);
  refresh(`/accounts/${row.accountId}`);
  return { ok: true, message: `${row.fiscalYear} record removed` };
}

/** "This is wrong" on a funding round, a year's figures or a board member: hidden, never re-added by research, restorable. */
export async function markProfileWrongAction(kind: "funding" | "financial" | "board" | "competitor", id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 3) return { ok: false, message: "Say briefly what is wrong" };
  if (reason.length > 300) return { ok: false, message: "Keep the reason under 300 characters" };
  const { getMe } = await import("@/lib/me");
  const me = await getMe();
  const { markProfileWrong } = await import("@/lib/profile/wrong");
  const r = await markProfileWrong(kind, id, reason, me?.email ?? "a team member");
  if (!r) return { ok: false, message: "Item not found" };
  await logAction("profile.mark_wrong", { accountId: r.accountId, detail: `${kind} ${id}: ${reason}` });
  const { refreshProfileSummary } = await import("@/lib/profile/run");
  await refreshProfileSummary(r.accountId);
  await rescore(r.accountId);
  refresh(`/accounts/${r.accountId}`);
  return { ok: true, message: kind === "competitor" ? `${r.label} removed. Research won't suggest it again; the next refresh finds another.` : `${r.label} marked wrong. It's hidden and research won't add it back.` };
}

export async function restoreProfileItemAction(kind: "funding" | "financial" | "board" | "competitor", id: string): Promise<ActionState> {
  const { restoreProfileItem } = await import("@/lib/profile/wrong");
  const r = await restoreProfileItem(kind, id);
  if (!r) return { ok: false, message: "Item not found" };
  await logAction("profile.restore", { accountId: r.accountId, detail: `${kind} ${id}` });
  const { refreshProfileSummary } = await import("@/lib/profile/run");
  await refreshProfileSummary(r.accountId);
  await rescore(r.accountId);
  refresh(`/accounts/${r.accountId}`);
  return { ok: true, message: "Restored. It counts as unconfirmed until it's checked again." };
}
