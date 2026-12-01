// "This is wrong" for company-profile items: funding rounds, financial figures and board members.
// A wrong item is kept (so research never adds it back) but hidden from the profile, from scoring and
// from emails, and can be restored. Funding and financials use their status ("invalid"); a board member
// keeps a marker in their influence note and is never contacted.

import { db } from "@/lib/db";

export type WrongKind = "funding" | "financial" | "board" | "competitor";
export const WRONG_PREFIX = "Marked wrong: ";
export const isWrongPerson = (influenceReason: string | null | undefined) => Boolean(influenceReason?.startsWith(WRONG_PREFIX));

/** Mark one item wrong. Returns its company, or null when it isn't visible to this person (scoped db). */
export async function markProfileWrong(kind: WrongKind, id: string, reason: string, by: string): Promise<{ accountId: string; label: string } | null> {
  const note = `${reason} (${by})`;
  if (kind === "funding") {
    const r = await db.fundingRound.findUnique({ where: { id }, select: { accountId: true, stage: true } });
    if (!r) return null;
    await db.fundingRound.update({ where: { id }, data: { status: "invalid" } });
    return { accountId: r.accountId, label: `${r.stage.replace(/_/g, " ")} round` };
  }
  if (kind === "financial") {
    const r = await db.companyFinancial.findUnique({ where: { id }, select: { accountId: true, fiscalYear: true, revenueUsd: true } });
    if (!r) return null;
    await db.companyFinancial.update({ where: { id }, data: { status: "invalid", note: `${WRONG_PREFIX}${note}` } });
    // The company's revenue came from this figure: clear it (the profile summary then takes the next good year).
    if (r.revenueUsd != null) await db.account.updateMany({ where: { id: r.accountId, revenueUsd: BigInt(Math.round(r.revenueUsd)) }, data: { revenueUsd: null } });
    return { accountId: r.accountId, label: `${r.fiscalYear} figures` };
  }
  if (kind === "competitor") {
    const l = await db.accountCompetitor.findUnique({ where: { id }, select: { accountId: true, competitor: { select: { name: true } } } });
    if (!l) return null;
    await db.accountCompetitor.update({ where: { id }, data: { status: "invalid", reason: `${WRONG_PREFIX}${note}` } });
    return { accountId: l.accountId, label: `${l.competitor.name} as a competitor` };
  }
  const c = await db.contact.findUnique({ where: { id }, select: { accountId: true, fullName: true, mergedIntoId: true } });
  if (!c || c.mergedIntoId) return null;
  await db.contact.update({ where: { id }, data: { state: "do_not_contact", influenceReason: `${WRONG_PREFIX}${note}` } });
  return { accountId: c.accountId, label: c.fullName };
}

/** Undo: the item counts again (as unconfirmed until research or a person confirms it). */
export async function restoreProfileItem(kind: WrongKind, id: string): Promise<{ accountId: string } | null> {
  if (kind === "funding") {
    const r = await db.fundingRound.findUnique({ where: { id }, select: { accountId: true } });
    if (!r) return null;
    await db.fundingRound.update({ where: { id }, data: { status: "probable" } });
    return r;
  }
  if (kind === "financial") {
    const r = await db.companyFinancial.findUnique({ where: { id }, select: { accountId: true, note: true } });
    if (!r) return null;
    await db.companyFinancial.update({ where: { id }, data: { status: "probable", note: r.note?.startsWith(WRONG_PREFIX) ? null : r.note } });
    return { accountId: r.accountId };
  }
  if (kind === "competitor") {
    const l = await db.accountCompetitor.findUnique({ where: { id }, select: { accountId: true } });
    if (!l) return null;
    await db.accountCompetitor.update({ where: { id }, data: { status: "probable", reason: "Restored by your team" } });
    return l;
  }
  const c = await db.contact.findUnique({ where: { id }, select: { accountId: true, influenceReason: true } });
  if (!c) return null;
  await db.contact.update({ where: { id }, data: { state: "new", influenceReason: isWrongPerson(c.influenceReason) ? null : c.influenceReason } });
  return { accountId: c.accountId };
}
