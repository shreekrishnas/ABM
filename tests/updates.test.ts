// Updates: open tabs can always learn whether a new release is live, and during maintenance the people
// held at the updates screen keep the page they were on, can ask whether updates are finished, and
// still can't change anything.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));

import { baseDb } from "@/lib/db-base";
import { SESSION_COOKIE, sessionToken } from "@/lib/auth";
import { proxy } from "@/proxy";
import { GET as release } from "@/app/api/release/route";
import { RELEASE } from "@/lib/release";

const SECRET = "test-secret-for-updates";
const prev = { secret: process.env.AUTH_SECRET, req: process.env.AUTH_REQUIRED, m: process.env.MAINTENANCE_MODE };
beforeAll(() => { process.env.AUTH_SECRET = SECRET; process.env.AUTH_REQUIRED = "true"; });
afterAll(() => {
  for (const [k, v] of [["AUTH_SECRET", prev.secret], ["AUTH_REQUIRED", prev.req], ["MAINTENANCE_MODE", prev.m]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});
afterEach(() => { delete process.env.MAINTENANCE_MODE; });

const REP = "rep@trilliantdigital.com";
const ADMIN = "admin@trilliantdigital.com";
const cookie: Record<string, string> = {};
beforeEach(async () => {
  const tables = await baseDb.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await baseDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  await baseDb.user.create({ data: { name: "Rep", email: REP } });
  await baseDb.user.create({ data: { name: "Admin", email: ADMIN, superAdmin: true } });
  cookie.rep = `${SESSION_COOKIE}=${await sessionToken(REP, SECRET)}`;
  cookie.admin = `${SESSION_COOKIE}=${await sessionToken(ADMIN, SECRET)}`;
});

const req = (path: string, who: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(`http://localhost:3000${path}`, { method: init.method ?? "GET", headers: { cookie: who, ...init.headers } });

describe("Updates", () => {
  it("says which release is live and whether updates are being done, never cached", async () => {
    let r = release();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ release: RELEASE, maintenance: false });
    process.env.MAINTENANCE_MODE = "true";
    r = release();
    expect((await r.json()).maintenance).toBe(true);
  });

  it("an open tab can ask, whoever is signed in; signed out, it can't", async () => {
    expect((await proxy(req("/api/release", cookie.rep))).headers.get("x-middleware-next")).toBe("1");
    expect((await proxy(req("/api/release", ""))).status).toBe(307);
  });

  it("during maintenance, people are sent to the updates screen with the page they were on", async () => {
    process.env.MAINTENANCE_MODE = "true";
    const r = await proxy(req("/accounts?tab=hot", cookie.rep));
    expect(r.status).toBe(307);
    const to = new URL(r.headers.get("location")!);
    expect(to.pathname).toBe("/maintenance");
    expect(to.searchParams.get("from")).toBe("/accounts?tab=hot");
    // Home needs no "from".
    expect(new URL((await proxy(req("/", cookie.rep))).headers.get("location")!).search).toBe("");
  });

  it("during maintenance, the updates screen can ask whether updates are finished, but nothing can be changed", async () => {
    process.env.MAINTENANCE_MODE = "true";
    expect((await proxy(req("/api/release", cookie.rep))).headers.get("x-middleware-next")).toBe("1");
    expect((await proxy(req("/api/release", cookie.rep, { method: "POST" }))).status).toBe(503);
    expect((await proxy(req("/api/notifications", cookie.rep))).status).toBe(503);
    expect((await proxy(req("/accounts", cookie.rep, { method: "POST", headers: { "next-action": "abc" } }))).status).toBe(503);
  });

  it("Super Admins keep working during maintenance", async () => {
    process.env.MAINTENANCE_MODE = "true";
    expect((await proxy(req("/accounts", cookie.admin))).headers.get("x-middleware-next")).toBe("1");
  });
});
