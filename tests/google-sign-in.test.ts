// Sign in with Google, end to end through the two route handlers, against a stand-in Google:
// Google proves who someone is, and only people on the team list (Team & Access) who are active get
// a session. Also: deactivating, removing and signing people out take effect at once.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const jar = new Map<string, string>();
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k)! } : undefined), getAll: () => [...jar].map(([name, value]) => ({ name, value })), set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));

import { baseDb } from "@/lib/db-base";
import { SESSION_COOKIE, sessionToken, verify, type Session } from "@/lib/auth";
import { GOOGLE_STATE_COOKIE } from "@/lib/google-auth";
import { MODE_COOKIE } from "@/lib/me";
import { checkSession } from "@/lib/session";
import { clearScopeCache } from "@/lib/scope";
import { proxy } from "@/proxy";
import { GET as startGoogle } from "@/app/login/google/route";
import { GET as googleCallback } from "@/app/login/google/callback/route";
import { setUserStatusAction, signOutAllAction, signOutEverywhereAction, updateUserAction } from "@/app/team/actions";
import { fakeGoogle } from "./support/fake-google";

const SECRET = "test-secret-for-google";
const CLIENT = "test-client.apps.googleusercontent.com";
const KEYS = ["AUTH_SECRET", "AUTH_REQUIRED", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APP_URL", "AUTH_EMAIL_DOMAINS"] as const;
const prev = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
let g: Awaited<ReturnType<typeof fakeGoogle>>;
const realFetch = globalThis.fetch;
beforeAll(() => {
  Object.assign(process.env, { AUTH_SECRET: SECRET, AUTH_REQUIRED: "true", GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: "test-google-secret", AUTH_EMAIL_DOMAINS: "trilliantdigital.com" });
  delete process.env.APP_URL;
});
afterAll(() => {
  for (const k of KEYS) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k]; }
  globalThis.fetch = realFetch;
});

const ADMIN = "admin@trilliantdigital.com";
const MEMBER = "member@trilliantdigital.com";
const ids: Record<string, string> = {};
beforeEach(async () => {
  const tables = await baseDb.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await baseDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await baseDb.client.create({ data: { id: "manch", name: "Manch" } });
  ids.admin = (await baseDb.user.create({ data: { name: "Admin", email: ADMIN, superAdmin: true } })).id;
  ids.member = (await baseDb.user.create({ data: { name: "Member", email: MEMBER } })).id;
  await baseDb.userClient.create({ data: { userId: ids.member, clientId: "manch", role: "rep" } });
  g = await fakeGoogle(CLIENT);
  globalThis.fetch = g.fetcher;
  jar.clear();
  clearScopeCache();
});

const BROWSER = { host: "localhost:3000", "user-agent": "vitest", "x-forwarded-for": "203.0.113.7" };

/** The whole sign-in as a browser does it: open /login/google, "pick" the account at Google, land on the callback. */
async function signIn(claims: Record<string, unknown> | null, o: { next?: string; tamperState?: boolean; dropCookie?: boolean; googleError?: string } = {}) {
  const start = await startGoogle(new Request(`http://localhost:3000/login/google${o.next ? `?next=${encodeURIComponent(o.next)}` : ""}`, { headers: BROWSER }));
  expect(start.status).toBe(303);
  const authUrl = start.headers.get("location")!;
  const stateCookie = /abm_google=([^;]+)/.exec(start.headers.get("set-cookie") ?? "")?.[1];
  expect(stateCookie, "state cookie").toBeTruthy();
  const back = g.approve(authUrl);
  if (claims) g.signsIn({ nonce: back.nonce, ...claims });
  const q = new URLSearchParams(o.googleError ? { error: o.googleError, state: back.state } : { code: back.code, state: o.tamperState ? "someone-elses-state" : back.state });
  const res = await googleCallback(new NextRequest(`http://localhost:3000/login/google/callback?${q}`, { headers: { ...BROWSER, ...(o.dropCookie ? {} : { cookie: `${GOOGLE_STATE_COOKIE}=${stateCookie}` }) } }));
  const to = new URL(res.headers.get("location")!);
  const session = /abm_session=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1] || null;
  return { res, to, authUrl: new URL(authUrl), session, error: to.searchParams.get("e") };
}

const person = (email: string, sub: string, extra: Record<string, unknown> = {}) => ({ sub, email, name: "Someone", hd: email.split("@")[1], ...extra });

describe("Sign in with Google", () => {
  it("authorised administrator: session cookie, lands where they were going, account linked, sign-in logged", async () => {
    const r = await signIn(person(ADMIN, "g-admin"), { next: "/team" });
    expect(r.res.status).toBe(303);
    expect(r.to.pathname).toBe("/team");
    expect(r.session).toBeTruthy();
    expect(r.res.headers.get("set-cookie")).toMatch(/abm_session=[^;]+;.*HttpOnly/i);
    const s = await verify<Session>(r.session!, SECRET);
    expect(s).toMatchObject({ email: ADMIN, m: "google", v: 0 });
    expect(s!.exp - Date.now()).toBeLessThanOrEqual(7 * 86_400_000);
    expect((await checkSession(r.session)).ok).toBe(true);
    const u = await baseDb.user.findUniqueOrThrow({ where: { email: ADMIN } });
    expect((u.prefs as { googleSub?: string }).googleSub).toBe("g-admin");
    expect(u.lastSignInAt).toBeTruthy();
    expect(await baseDb.signInEvent.count({ where: { email: ADMIN, ok: true, reason: "google" } })).toBe(1);
  });

  it("the return address opened again after signing in carries on into the app, and logs no failure", async () => {
    const r = await signIn(person(ADMIN, "g-admin"));
    const again = await googleCallback(new NextRequest(`http://localhost:3000/login/google/callback?code=used&state=used`, { headers: { ...BROWSER, cookie: `${SESSION_COOKIE}=${r.session}` } }));
    expect(again.status).toBe(303);
    expect(new URL(again.headers.get("location")!).pathname).toBe("/");
    expect(again.headers.get("set-cookie")).toBeNull();
    expect(await baseDb.signInEvent.count({ where: { ok: false } })).toBe(0);
  });

  it("sends people to Google's account chooser with PKCE, and the state cookie only travels to the callback", async () => {
    const start = await startGoogle(new Request("http://localhost:3000/login/google", { headers: BROWSER }));
    const u = new URL(start.headers.get("location")!);
    expect(u.searchParams.get("prompt")).toBe("select_account");
    expect(u.searchParams.get("redirect_uri")).toBe("http://localhost:3000/login/google/callback");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(start.headers.get("set-cookie")).toMatch(/Path=\/login\/google;.*HttpOnly/i);
  });

  it("authorised team member: signed in with their own access only", async () => {
    const r = await signIn(person(MEMBER, "g-member"));
    expect(r.session).toBeTruthy();
    const { scopeFor } = await import("@/lib/scope");
    expect((await scopeFor(MEMBER, true, null, 0)).ids).toEqual(["manch"]);
    // Super Admin mode can't be switched on by a team member, even with the cookie.
    expect((await scopeFor(MEMBER, true, null, 0)).all).toBe(false);
  });

  it("a personal Google account, or another organisation's, is refused and logged", async () => {
    for (const claims of [person("someone@gmail.com", "g-x", { hd: undefined }), person(MEMBER, "g-personal", { hd: undefined }), person("eve@othercorp.com", "g-eve")]) {
      const r = await signIn(claims);
      expect(r.error, claims.email as string).toBe("domain");
      expect(r.session).toBeNull();
    }
    expect(await baseDb.signInEvent.count({ where: { ok: false } })).toBe(3);
  });

  it("a Google account from the organisation that nobody added is refused", async () => {
    const r = await signIn(person("stranger@trilliantdigital.com", "g-stranger"));
    expect(r.error).toBe("not_member");
    expect(r.session).toBeNull();
    expect(await baseDb.user.count({ where: { email: "stranger@trilliantdigital.com" } })).toBe(0);
    expect(await baseDb.signInEvent.count({ where: { email: "stranger@trilliantdigital.com", ok: false, reason: "not on the team" } })).toBe(1);
  });

  it("deactivated and removed people are refused, each with its own message", async () => {
    await baseDb.user.update({ where: { id: ids.member }, data: { status: "inactive" } });
    expect((await signIn(person(MEMBER, "g-member"))).error).toBe("deactivated");
    await baseDb.user.update({ where: { id: ids.member }, data: { status: "removed" } });
    const r = await signIn(person(MEMBER, "g-member"));
    expect(r.error).toBe("removed");
    expect(r.session).toBeNull();
  });

  it("once linked, a different Google account for the same address is refused until an admin resets the link", async () => {
    expect((await signIn(person(MEMBER, "g-member"))).session).toBeTruthy();
    expect((await signIn(person(MEMBER, "g-impostor"))).error).toBe("mismatch");
    jar.set(SESSION_COOKIE, await sessionToken(ADMIN, SECRET, 0));
    jar.set(MODE_COOKIE, "super");
    const fd = new FormData();
    fd.set("name", "Member"); fd.set("email", MEMBER); fd.set("resetGoogle", "on");
    expect((await updateUserAction(ids.member, null, fd))?.ok).toBe(true);
    expect((await signIn(person(MEMBER, "g-new-account"))).session).toBeTruthy();
  });

  it("refuses a forged token, a code from another browser, an expired attempt and a cancelled one", async () => {
    // A token whose nonce doesn't belong to this attempt (a replayed token) is refused.
    expect((await signIn({ ...person(ADMIN, "g-admin"), nonce: "from-another-attempt" })).error).toBe("google");
    // A token signed with a key Google doesn't publish is refused.
    const otherKey = await (async () => {
      const start = await startGoogle(new Request("http://localhost:3000/login/google", { headers: BROWSER }));
      const back = g.approve(start.headers.get("location")!);
      g.signsIn({ nonce: back.nonce, ...person(ADMIN, "g-admin") }, { key: "other" });
      const c = /abm_google=([^;]+)/.exec(start.headers.get("set-cookie")!)![1];
      return googleCallback(new NextRequest(`http://localhost:3000/login/google/callback?code=${back.code}&state=${back.state}`, { headers: { ...BROWSER, cookie: `${GOOGLE_STATE_COOKIE}=${c}` } }));
    })();
    expect(new URL(otherKey.headers.get("location")!).searchParams.get("e")).toBe("google");
    expect(otherKey.headers.get("set-cookie")).not.toMatch(/abm_session=[^;]/);
    expect((await signIn(person(ADMIN, "g-admin"), { tamperState: true })).error).toBe("expired");
    expect((await signIn(person(ADMIN, "g-admin"), { dropCookie: true })).error).toBe("expired");
    const cancelled = await signIn(null, { googleError: "access_denied" });
    expect(cancelled.error).toBe("cancelled");
    expect(cancelled.session).toBeNull();
  });

  it("never sends people off-site or back into the sign-in pages after signing in", async () => {
    for (const next of ["https://evil.example/", "//evil.example", "/\\evil.example", "/login/google"]) {
      const r = await signIn(person(ADMIN, "g-admin"), { next });
      expect(r.to.host, next).toBe("localhost:3000");
      expect(r.to.pathname, next).not.toMatch(/^\/login/);
    }
  });

  it("says plainly when Google sign-in isn't set up, and issues nothing", async () => {
    delete process.env.GOOGLE_CLIENT_SECRET;
    try {
      const start = await startGoogle(new Request("http://localhost:3000/login/google", { headers: BROWSER }));
      expect(new URL(start.headers.get("location")!).searchParams.get("e")).toBe("not_setup");
      expect(start.headers.get("set-cookie")).toBeNull();
    } finally {
      process.env.GOOGLE_CLIENT_SECRET = "test-google-secret";
    }
  });
});

describe("taking access away works at once", () => {
  const asAdmin = async () => { jar.set(SESSION_COOKIE, await sessionToken(ADMIN, SECRET, 0)); jar.set(MODE_COOKIE, "super"); clearScopeCache(); };
  const gate = async (token: string, path = "/accounts") => proxy(new NextRequest(`http://localhost:3000${path}`, { headers: { cookie: `${SESSION_COOKIE}=${token}` } }));
  const passes = (r: Response) => r.headers.get("x-middleware-next") === "1";

  it("deactivating signs the person out on their next request; reactivating doesn't bring the old session back", async () => {
    const { session } = await signIn(person(MEMBER, "g-member"));
    expect(passes(await gate(session!))).toBe(true);
    await asAdmin();
    expect((await setUserStatusAction(ids.member, "inactive"))?.ok).toBe(true);
    expect(passes(await gate(session!))).toBe(false);
    expect((await gate(session!, "/api/jobs/mine")).status).toBe(307);
    expect((await setUserStatusAction(ids.member, "active"))?.ok).toBe(true);
    expect((await checkSession(session)).ok).toBe(false);
    expect((await signIn(person(MEMBER, "g-member"))).session).toBeTruthy();
    expect(await baseDb.auditEntry.count({ where: { action: { in: ["user.deactivate", "user.restore"] }, actorEmail: ADMIN } })).toBe(2);
  });

  it("removing takes away client access and Super Admin too, and is logged with what they had", async () => {
    await baseDb.user.update({ where: { id: ids.member }, data: { superAdmin: true, superAdminClients: ["manch"] } });
    await asAdmin();
    expect((await setUserStatusAction(ids.member, "removed"))?.ok).toBe(true);
    const u = await baseDb.user.findUniqueOrThrow({ where: { id: ids.member }, include: { clients: true } });
    expect(u).toMatchObject({ status: "removed", superAdmin: false, superAdminClients: [] });
    expect(u.clients).toEqual([]);
    const a = await baseDb.auditEntry.findFirstOrThrow({ where: { action: "user.remove" } });
    expect((a.before as { clients: unknown[] }).clients).toHaveLength(1);
  });

  it("an admin can't deactivate or remove themselves", async () => {
    await asAdmin();
    for (const s of ["inactive", "removed"] as const) expect((await setUserStatusAction(ids.admin, s))?.ok).toBe(false);
  });

  it("signing one person out everywhere, and everyone out, ends existing sessions", async () => {
    const a = await signIn(person(MEMBER, "g-member"));
    await asAdmin();
    expect((await signOutEverywhereAction(ids.member))?.ok).toBe(true);
    expect(await checkSession(a.session)).toEqual({ ok: false, reason: "ended" });
    const b = await signIn(person(MEMBER, "g-member"));
    const c = await signIn(person(ADMIN, "g-admin"));
    jar.set(SESSION_COOKIE, c.session!);
    await signOutAllAction().catch(() => undefined); // ends with a redirect to /login
    expect((await checkSession(b.session)).ok).toBe(false);
    expect((await checkSession(c.session)).ok).toBe(false);
    expect(await baseDb.auditEntry.count({ where: { action: { in: ["user.sign_out_everywhere", "security.sign_out_all"] } } })).toBe(2);
  });

  it("changing someone's email signs them out and unlinks their Google account", async () => {
    const r = await signIn(person(MEMBER, "g-member"));
    await asAdmin();
    const fd = new FormData();
    fd.set("name", "Member Renamed"); fd.set("email", "member.new@trilliantdigital.com");
    expect((await updateUserAction(ids.member, null, fd))?.ok).toBe(true);
    expect((await checkSession(r.session)).ok).toBe(false);
    const u = await baseDb.user.findUniqueOrThrow({ where: { id: ids.member } });
    expect(u).toMatchObject({ name: "Member Renamed", email: "member.new@trilliantdigital.com" });
    expect((u.prefs as { googleSub?: string } | null)?.googleSub).toBeUndefined();
    // Another domain, or an address already on the team, is refused.
    fd.set("email", "x@gmail.com");
    expect((await updateUserAction(ids.member, null, fd))?.ok).toBe(false);
    fd.set("email", ADMIN);
    expect((await updateUserAction(ids.member, null, fd))?.ok).toBe(false);
  });

  it("a team member can't use the admin actions", async () => {
    const { session } = await signIn(person(MEMBER, "g-member"));
    jar.set(SESSION_COOKIE, session!);
    jar.set(MODE_COOKIE, "super");
    clearScopeCache();
    expect((await setUserStatusAction(ids.admin, "inactive"))?.ok).toBe(false);
    expect((await signOutEverywhereAction(ids.admin))?.ok).toBe(false);
    expect((await baseDb.user.findUniqueOrThrow({ where: { id: ids.admin } })).status).toBe("active");
  });
});
