// Get started: one four-step flow for everyone in an account. New accounts work through it; a person
// joining a set-up account sees the same steps already ticked, with how to change or add to them.
// Admin settings that block research are a notice, never a step. Existing people see what they saw before.
import { afterAll, describe, expect, it } from "vitest";
import { GS_LAUNCH, adminNotice, buildSteps, getStartedState, isNewHere, shouldShow, type GsFacts } from "@/lib/get-started";
import { baseDb } from "@/lib/db-base";

const empty: GsFacts = { brainReady: false, brainMissing: ["Overview: what they do", "Industries: at least one, with match words"], companies: 0, researched: 0, researching: 0, topCompanyId: null, emailsWaiting: 0, emailsApproved: 0 };
const setUp: GsFacts = { brainReady: true, brainMissing: [], companies: 87, researched: 24, researching: 3, topCompanyId: "acc_1", emailsWaiting: 5, emailsApproved: 2 };

describe("the four steps", () => {
  it("are the same four, in order, for a new account", () => {
    const s = buildSteps(empty);
    expect(s.map((x) => x.key)).toEqual(["brain", "companies", "research", "email"]);
    expect(s.every((x) => !x.done)).toBe(true);
    expect(s[0].text).toContain("Still needed: Overview: what they do; Industries: at least one, with match words.");
    expect(s[0].actions[0]).toEqual({ label: "Open the Account Brain", href: "/brain" });
  });

  it("say what is already in place for a set-up account, and how to change or add to it", () => {
    const s = buildSteps(setUp);
    expect(s.every((x) => x.done)).toBe(true);
    expect(s[0].text).toBe("Done. The Account Brain is filled in and your data is up to date for now. If you want to change anything, update the Brain here.");
    expect(s[0].actions[0].label).toBe("Update the Brain");
    expect(s[1].text).toBe("Done. 87 companies have been added. You can also add more companies this way:");
    expect(s[1].actions.map((a) => a.label)).toEqual(["Upload a list", "Describe companies", "Add one company"]);
    expect(s[2].actions[0]).toEqual({ label: "Open the top company", href: "/accounts/acc_1" });
    expect(s[3].text).toBe("Done. 2 emails approved so far. 5 more are waiting for review.");
  });

  it("offer the real ways to add companies, done or not", () => {
    for (const f of [empty, setUp]) expect(buildSteps(f)[1].actions.map((a) => a.href)).toEqual(["/import/upload", "/import/describe", "/accounts?gs=add"]);
  });

  it("show research in progress while it runs, and a skipped step as skipped for that person only", () => {
    const s = buildSteps({ ...empty, brainReady: true, brainMissing: [], companies: 12, researching: 12 }, ["email"]);
    expect(s[2].text).toBe("Researching 12 companies now. This ticks when the first one is ready.");
    expect(s[3]).toMatchObject({ done: false, skipped: true });
  });
});

describe("the admin notice", () => {
  it("lists only what is missing, and is never a step", () => {
    expect(adminNotice({ cap: null, researchOn: false, aiReady: true, searchReady: true, sample: false })).toEqual(["set a monthly spending limit for this account", "switch on live research for this account"]);
    expect(adminNotice({ cap: 0, researchOn: true, aiReady: false, searchReady: false, sample: false })).toEqual(["raise this account's monthly spending limit above $0", "connect AI and web search"]);
    expect(adminNotice({ cap: 5, researchOn: true, aiReady: true, searchReady: true, sample: false })).toEqual([]);
    expect(adminNotice({ cap: null, researchOn: false, aiReady: false, searchReady: false, sample: true })).toEqual([]);
  });
});

describe("who sees the card", () => {
  const base = { allDone: false, isNew: false, hidden: false, legacyDismissed: false, opened: false };
  it("existing people: as before, until the steps are done or they hid the old checklist", () => {
    expect(shouldShow(base)).toBe(true);
    expect(shouldShow({ ...base, legacyDismissed: true })).toBe(false);
    expect(shouldShow({ ...base, allDone: true })).toBe(false);
  });
  it("someone new sees it even when the account is fully set up, until they hide it", () => {
    expect(shouldShow({ ...base, allDone: true, isNew: true })).toBe(true);
    expect(shouldShow({ ...base, allDone: true, isNew: true, hidden: true })).toBe(false);
  });
  it("reopening from the account menu always shows it", () => {
    expect(shouldShow({ ...base, allDone: true, hidden: true, opened: true })).toBe(true);
  });
});

describe("new to an account", () => {
  const stamp = Date.now();
  const emails = { old: `gs-old-${stamp}@trilliantdigital.com`, fresh: `gs-new-${stamp}@trilliantdigital.com`, joined: `gs-joined-${stamp}@trilliantdigital.com` };
  const CID = `gs-test-${stamp}`.slice(0, 40);
  afterAll(async () => {
    await baseDb.signInEvent.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await baseDb.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await baseDb.client.deleteMany({ where: { id: CID } });
  });

  it("someone who signed in before launch is not new; someone who never had, or joined the account after, is", async () => {
    const before = new Date(GS_LAUNCH.getTime() - 86_400_000);
    await baseDb.client.create({ data: { id: CID, name: "GS Test", createdAt: before } });
    const old = await baseDb.user.create({ data: { name: "Old", email: emails.old } });
    const fresh = await baseDb.user.create({ data: { name: "Fresh", email: emails.fresh } });
    const joined = await baseDb.user.create({ data: { name: "Joined", email: emails.joined } });
    await baseDb.signInEvent.createMany({ data: [{ email: emails.old, ok: true, createdAt: before }, { email: emails.joined, ok: true, createdAt: before }] });
    await baseDb.userClient.createMany({ data: [
      { userId: old.id, clientId: CID, createdAt: before },
      { userId: fresh.id, clientId: CID, createdAt: before },
      { userId: joined.id, clientId: CID, createdAt: new Date(GS_LAUNCH.getTime() + 3_600_000) },
    ] });
    expect(await isNewHere(old, CID)).toBe(false);
    expect(await isNewHere(fresh, CID)).toBe(true);
    expect(await isNewHere(joined, CID)).toBe(true);
  });

  it("an empty account shows every step open, and the card to everyone", async () => {
    const old = await baseDb.user.findUniqueOrThrow({ where: { email: emails.old } });
    const st = await getStartedState({ clientId: CID, me: old, prefs: {} });
    expect(st.steps.map((s) => s.done)).toEqual([false, false, false, false]);
    expect(st.show).toBe(true);
    expect(st.left).toBe(4);
    expect(st.facts.companies).toBe(0);
  });

  it("the welcome pop-up opens once per person for everyone, new or not", async () => {
    const [old, fresh] = await Promise.all([emails.old, emails.fresh].map((email) => baseDb.user.findUniqueOrThrow({ where: { email } })));
    expect((await getStartedState({ clientId: CID, me: old, prefs: {} })).welcome, "someone who used the app before sees it too").toBe(true);
    expect((await getStartedState({ clientId: CID, me: fresh, prefs: {} })).welcome).toBe(true);
    expect((await getStartedState({ clientId: CID, me: fresh, prefs: { gs: { [CID]: { welcomed: true } } } })).welcome, "seen").toBe(false);
    expect((await getStartedState({ clientId: CID, me: old, prefs: { gs: { other: { welcomed: true } } } })).welcome, "seen in another account: not again").toBe(false);
  });

  it("in an account created after launch, everyone is new there (including someone who used the app before)", async () => {
    const old = await baseDb.user.findUniqueOrThrow({ where: { email: emails.old } });
    await baseDb.client.update({ where: { id: CID }, data: { createdAt: new Date(GS_LAUNCH.getTime() + 60_000) } });
    expect(await isNewHere(old, CID)).toBe(true);
    expect((await getStartedState({ clientId: CID, me: old, prefs: {} })).welcome).toBe(true);
  });
});
