// "Get started" on Home: one four-step flow, the same for everyone in an account.
// A new account works through the steps; a person joining an account that is already set up
// sees the same steps, already ticked, with what is there and how to change or add to it.
// Admin settings that block research (spending limit, live research, connections) are a notice,
// never a step. Progress that belongs to a person (skipped steps, hidden card) lives in
// User.prefs.gs, keyed by account. No schema of its own.

import { baseDb } from "@/lib/db-base";

/** People whose first sign-in came after this, or who were added to an account after it, count as new there. */
export const GS_LAUNCH = new Date("2027-01-02T00:00:00Z");

export const GS_KEYS = ["brain", "companies", "research", "email"] as const;
export type GsKey = (typeof GS_KEYS)[number];
export const isGsKey = (v: unknown): v is GsKey => typeof v === "string" && (GS_KEYS as readonly string[]).includes(v);

/** Per account, per person. */
export type GsPersonal = { skipped?: string[]; hidden?: boolean };
export type GsPrefs = Record<string, GsPersonal>;

export type GsAction = { label: string; href: string };
export type GsStep = {
  key: GsKey;
  n: number;
  title: string;
  /** Done for the account. */
  done: boolean;
  /** Skipped by this person (shown as ticked for them only). */
  skipped: boolean;
  text: string;
  actions: GsAction[];
  /** "Help me navigate": the page where the step is done, with a short guide at the top. */
  guide: string;
};

export type GsFacts = {
  brainReady: boolean;
  brainMissing: string[];
  companies: number;
  researched: number;
  researching: number;
  topCompanyId: string | null;
  emailsWaiting: number;
  emailsApproved: number;
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/** Where each step's "Help me navigate" opens. */
export const GUIDE_HREF: Record<GsKey, string> = {
  brain: "/brain?gs=brain",
  companies: "/import?gs=companies",
  research: "/accounts?flow=researched&gs=research",
  email: "/review?gs=email",
};

/** The four steps, worded for their state. Pure: unit-tested. */
export function buildSteps(f: GsFacts, skipped: readonly string[] = []): GsStep[] {
  const sk = (k: GsKey) => skipped.includes(k);
  const missing = f.brainMissing.slice(0, 3).join("; ") + (f.brainMissing.length > 3 ? ` and ${f.brainMissing.length - 3} more` : "");
  return [
    {
      key: "brain", n: 1, title: "Account Brain", done: f.brainReady, skipped: sk("brain"), guide: GUIDE_HREF.brain,
      text: f.brainReady
        ? "Done. The Account Brain is filled in and your data is up to date for now. If you want to change anything, update the Brain here."
        : `Tell the app what this account sells and who it targets. Research waits until this is complete.${missing ? ` Still needed: ${missing}.` : ""}`,
      actions: [{ label: f.brainReady ? "Update the Brain" : "Open the Account Brain", href: "/brain" }],
    },
    {
      key: "companies", n: 2, title: "Companies", done: f.companies > 0, skipped: sk("companies"), guide: GUIDE_HREF.companies,
      text: f.companies > 0
        ? `Done. ${plural(f.companies, "company has", "companies have")} been added. You can also add more companies this way:`
        : "Add the companies you want to reach. Research starts on its own once they're in.",
      actions: [
        { label: "Upload a list", href: "/import/upload" },
        { label: "Describe companies", href: "/import/describe" },
        { label: "Add one company", href: "/accounts?gs=add" },
      ],
    },
    {
      key: "research", n: 3, title: "Research", done: f.researched > 0, skipped: sk("research"), guide: GUIDE_HREF.research,
      text: f.researched > 0
        ? `Done. ${plural(f.researched, "company is", "companies are")} researched: fit score, why now, the score out of 100 and the people found.`
        : f.researching > 0
          ? `Researching ${plural(f.researching, "company", "companies")} now. This ticks when the first one is ready.`
          : f.companies > 0
            ? "Research starts on its own once the Account Brain is complete and research is allowed to run."
            : "Once companies are added, each one is researched: fit score, why now, the score out of 100 and the people to contact.",
      actions: f.researched > 0
        ? [{ label: "Open the top company", href: f.topCompanyId ? `/accounts/${f.topCompanyId}` : "/accounts?flow=researched" }, { label: "See all researched", href: "/accounts?flow=researched" }]
        : [{ label: "See companies", href: "/accounts" }],
    },
    {
      key: "email", n: 4, title: "First email", done: f.emailsApproved > 0, skipped: sk("email"), guide: GUIDE_HREF.email,
      text: f.emailsApproved > 0
        ? `Done. ${plural(f.emailsApproved, "email", "emails")} approved so far.${f.emailsWaiting ? ` ${plural(f.emailsWaiting, "more is", "more are")} waiting for review.` : ""}`
        : f.emailsWaiting > 0
          ? `${plural(f.emailsWaiting, "email is", "emails are")} waiting for your review. Approving one is the first contact with a real person.`
          : "Emails are drafted for the people found in research. They wait in Approvals until someone approves them.",
      actions: [{ label: f.emailsApproved > 0 ? "See Approvals" : "Go to Approvals", href: "/review" }],
    },
  ];
}

/**
 * Whether the card shows. A person who hid it never sees it again (they can reopen it from the
 * account menu). Until the account's steps are all done it shows as before (today's checklist,
 * and anyone who hid that keeps it hidden). Once they are done it shows only to someone new.
 */
export function shouldShow(o: { allDone: boolean; isNew: boolean; hidden: boolean; legacyDismissed: boolean; opened: boolean }): boolean {
  if (o.opened) return true;
  if (o.hidden) return false;
  if (!o.allDone) return o.isNew || !o.legacyDismissed;
  return o.isNew;
}

/** What blocks research, in words, for the notice above the steps. Pure: unit-tested. */
export function adminNotice(o: { cap: number | null; researchOn: boolean; aiReady: boolean; searchReady: boolean; sample: boolean }): string[] {
  if (o.sample) return [];
  const out: string[] = [];
  if (o.cap == null) out.push("set a monthly spending limit for this account");
  else if (o.cap <= 0) out.push("raise this account's monthly spending limit above $0");
  if (!o.researchOn) out.push("switch on live research for this account");
  if (!o.aiReady || !o.searchReady) out.push(`connect ${!o.aiReady && !o.searchReady ? "AI and web search" : !o.aiReady ? "AI" : "web search"}`);
  return out;
}

export type GsState = {
  clientId: string;
  steps: GsStep[];
  left: number;
  allDone: boolean;
  notice: string[];
  isNew: boolean;
  show: boolean;
};

/** Everything the Home card needs, for the account in view and the person looking. */
export async function getStartedState(opts: { clientId: string; me: { id: string; email: string } | null; prefs: { dismissed?: string[]; gs?: GsPrefs }; opened?: boolean }): Promise<GsState> {
  const { clientId: cid, me, prefs } = opts;
  const inClient = { sellerId: cid, mergedIntoId: null };
  const [brain, companies, researched, researching, top, emailsWaiting, emailsApproved, client] = await Promise.all([
    brainReadiness(cid),
    baseDb.account.count({ where: inClient }),
    baseDb.account.count({ where: { ...inClient, briefs: { some: {} } } }),
    baseDb.account.count({ where: { ...inClient, pipelineStatus: { in: ["queued", "running"] } } }),
    baseDb.account.findFirst({ where: { ...inClient, briefs: { some: {} } }, orderBy: [{ priorityScore: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }], select: { id: true } }),
    baseDb.draft.count({ where: { status: "pending_review", contact: { account: { sellerId: cid } } } }),
    baseDb.draft.count({ where: { status: { in: ["approved", "sent"] }, contact: { account: { sellerId: cid } } } }),
    baseDb.client.findUnique({ where: { id: cid }, select: { monthlyBudgetUsd: true } }),
  ]);
  const facts: GsFacts = {
    brainReady: brain.ready,
    brainMissing: brain.missing,
    companies,
    researched, researching, topCompanyId: top?.id ?? null, emailsWaiting, emailsApproved,
  };
  const mine = prefs.gs?.[cid] ?? {};
  const steps = buildSteps(facts, mine.skipped ?? []);
  const allDone = steps.every((s) => s.done);
  const left = steps.filter((s) => !s.done && !s.skipped).length;

  // Admin settings that stop research. Mock services and the sample account never search for real.
  const { SAMPLE_ID } = await import("@/lib/sample");
  const mock = process.env.ADAPTER_MODE === "mock";
  let notice: string[] = [];
  if (!allDone && !mock && cid !== SAMPLE_ID) {
    const [{ researchOnIds }, { integrationKeyStates }] = await Promise.all([import("@/lib/admin/research-clients"), import("@/lib/integration-keys")]);
    const [on, keys] = await Promise.all([researchOnIds().catch(() => [] as string[]), integrationKeyStates().catch(() => new Map())]);
    const ready = (k: string) => { const s = keys.get(k); return Boolean(s?.enabled && s.ready); };
    notice = adminNotice({ cap: client?.monthlyBudgetUsd ?? null, researchOn: on.includes(cid), aiReady: ready("openrouter"), searchReady: ready("search"), sample: false });
  }

  const isNew = me ? await isNewHere(me, cid) : false;
  const show = shouldShow({ allDone, isNew, hidden: Boolean(mine.hidden), legacyDismissed: Boolean(prefs.dismissed?.includes("get-started")), opened: Boolean(opts.opened) });
  return { clientId: cid, steps, left, allDone, notice, isNew, show };
}

/** The newest saved Account Brain (complete or not), as the client setup checklist reads it. */
async function brainReadiness(cid: string): Promise<{ ready: boolean; missing: string[] }> {
  try {
    const [{ ensureSellerPacks, sellerFor }, { readiness }] = await Promise.all([import("@/lib/seller"), import("@/lib/seller/brain")]);
    await ensureSellerPacks();
    const latest = await baseDb.sellerPackRevision.findFirst({ where: { sellerId: cid }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { pack: true } });
    return latest?.pack ? readiness(latest.pack as unknown as Parameters<typeof readiness>[0]) : readiness(sellerFor(cid));
  } catch {
    return { ready: false, missing: ["Fill in the Account Brain"] };
  }
}

/** New to this account: added to it after launch, or never signed in before launch. */
export async function isNewHere(me: { id: string; email: string }, clientId: string): Promise<boolean> {
  const [membership, earlier] = await Promise.all([
    baseDb.userClient.findUnique({ where: { userId_clientId: { userId: me.id, clientId } }, select: { createdAt: true } }).catch(() => null),
    baseDb.signInEvent.findFirst({ where: { email: { equals: me.email, mode: "insensitive" }, ok: true, createdAt: { lt: GS_LAUNCH } }, select: { id: true } }).catch(() => ({ id: "error" })),
  ]);
  if (membership && membership.createdAt >= GS_LAUNCH) return true;
  return !earlier;
}
