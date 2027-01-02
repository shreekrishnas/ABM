// Prepares the database for the browser tests: sample data through the real pipeline (stand-in
// services) and a signed-in Super Admin. Only ever runs on a local database named *e2e*.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const url = process.env.E2E_DATABASE_URL ?? "postgresql://abm:abm@localhost:5432/abm_e2e?schema=public";
const u = new URL(url);
if (!/^(localhost|127\.0\.0\.1|postgres)$/.test(u.hostname) || !/e2e/.test(u.pathname)) {
  console.error(`Refusing: the browser tests only run on a local database named *e2e* (got ${u.hostname}${u.pathname}).`);
  process.exit(1);
}
process.env.DATABASE_URL = url;
process.env.ADAPTER_MODE = "mock";
process.env.AUTH_SECRET ??= "e2e-secret";

// Create the database if needed, then bring it to the current schema.
try {
  const admin = new URL(url);
  admin.pathname = "/postgres";
  execFileSync("psql", [admin.toString(), "-c", `CREATE DATABASE "${u.pathname.slice(1)}"`], { stdio: "ignore" });
} catch {
  /* already exists */
}
execFileSync("npx", ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"], { stdio: "inherit", env: process.env });

const { baseDb } = await import("@/lib/db-base");
const tables = await baseDb.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
await baseDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
const { seedDemo } = await import("@/lib/seed");
await seedDemo(() => undefined);
const { DEFAULT_SELLER_ID } = await import("@/lib/seller");
const user = await baseDb.user.upsert({ where: { email: "e2e@trilliantdigital.com" }, create: { name: "E2E Admin", email: "e2e@trilliantdigital.com", role: "admin", superAdmin: true }, update: { superAdmin: true } });
await baseDb.userClient.upsert({ where: { userId_clientId: { userId: user.id, clientId: DEFAULT_SELLER_ID } }, create: { userId: user.id, clientId: DEFAULT_SELLER_ID }, update: {} });
const { sessionToken } = await import("@/lib/auth");
const token = await sessionToken(user.email, process.env.AUTH_SECRET!);
// A second, empty client: switching to it must show none of the sample client's companies.
await baseDb.client.upsert({ where: { id: "e2e-second" }, create: { id: "e2e-second", name: "Second client" }, update: {} });
// One person per role for the navigation journey: a Rep, a Viewer and a Super Admin over this client only.
const roles: Record<string, string> = {};
for (const [key, name, role, superAdminClients] of [["rep", "E2E Rep", "rep", null], ["viewer", "E2E Viewer", "viewer", null], ["limited", "E2E Limited Admin", "manager", [DEFAULT_SELLER_ID]]] as const) {
  const email = `e2e-${key}@trilliantdigital.com`;
  const sa = superAdminClients ? { superAdmin: true, superAdminClients: [...superAdminClients] } : { superAdmin: false };
  // They have signed in before (with Google), as real team members have.
  const u2 = await baseDb.user.upsert({ where: { email }, create: { name, email, lastSignInAt: new Date(), ...sa }, update: { ...sa, status: "active", lastSignInAt: new Date() } });
  await baseDb.userClient.upsert({ where: { userId_clientId: { userId: u2.id, clientId: DEFAULT_SELLER_ID } }, create: { userId: u2.id, clientId: DEFAULT_SELLER_ID, role }, update: { role } });
  roles[key] = await sessionToken(email, process.env.AUTH_SECRET!);
}
// Get started. Everyone above has used the app before it existed (signed in before it went live), so they
// see Home as before. A newcomer joins the set-up sample client; "Fresh account" is a brand-new empty one.
const { GS_LAUNCH } = await import("@/lib/get-started");
const before = new Date(GS_LAUNCH.getTime() - 30 * 86_400_000);
// Every account made here stands for one that existed before launch; "Fresh account" (below) is new.
await baseDb.client.updateMany({ where: { id: { not: "e2e-fresh" } }, data: { createdAt: before } });
const existing = [user.email, ...["rep", "viewer", "limited"].map((k) => `e2e-${k}@trilliantdigital.com`)];
await baseDb.signInEvent.deleteMany({ where: { email: { in: [...existing, "e2e-new@trilliantdigital.com"] } } });
await baseDb.signInEvent.createMany({ data: existing.map((email) => ({ email, ok: true, reason: "google", createdAt: before })) });
// They have seen the welcome pop-up in the accounts they use ("Fresh account" aside), so other journeys start on a plain Home.
const gsSeen = Object.fromEntries((await baseDb.client.findMany({ where: { id: { not: "e2e-fresh" } }, select: { id: true } })).map((c) => [c.id, { welcomed: true }]));
await baseDb.user.updateMany({ where: { email: { in: existing } }, data: { prefs: { gs: gsSeen } } });
// Someone who used the app before and hasn't seen the welcome yet: it opens for them too, once.
const returning = await baseDb.user.upsert({ where: { email: "e2e-back@trilliantdigital.com" }, create: { name: "Ravi Returning", email: "e2e-back@trilliantdigital.com" }, update: { status: "active", prefs: {} } });
await baseDb.userClient.upsert({ where: { userId_clientId: { userId: returning.id, clientId: DEFAULT_SELLER_ID } }, create: { userId: returning.id, clientId: DEFAULT_SELLER_ID, role: "rep", createdAt: before }, update: { role: "rep", createdAt: before } });
await baseDb.signInEvent.deleteMany({ where: { email: returning.email } });
await baseDb.signInEvent.create({ data: { email: returning.email, ok: true, reason: "google", createdAt: before } });
roles.returning = await sessionToken(returning.email, process.env.AUTH_SECRET!);
await baseDb.userClient.updateMany({ where: { user: { email: { in: existing } } }, data: { createdAt: before } });
const newcomer = await baseDb.user.upsert({ where: { email: "e2e-new@trilliantdigital.com" }, create: { name: "Nina Newcomer", email: "e2e-new@trilliantdigital.com" }, update: { status: "active", prefs: {} } });
await baseDb.userClient.deleteMany({ where: { userId: newcomer.id } });
await baseDb.userClient.create({ data: { userId: newcomer.id, clientId: DEFAULT_SELLER_ID, role: "rep" } });
roles.newcomer = await sessionToken(newcomer.email, process.env.AUTH_SECRET!);
await baseDb.account.deleteMany({ where: { sellerId: "e2e-fresh" } });
await baseDb.client.deleteMany({ where: { id: "e2e-fresh" } });
await baseDb.client.create({ data: { id: "e2e-fresh", name: "Fresh account", users: { create: [{ userId: user.id, role: "owner" }] } } });
// Someone who has never seen the welcome (it shows once per person), running the brand-new account with you.
const founder = await baseDb.user.upsert({ where: { email: "e2e-founder@trilliantdigital.com" }, create: { name: "Farah Founder", email: "e2e-founder@trilliantdigital.com" }, update: { status: "active", prefs: {} } });
await baseDb.userClient.create({ data: { userId: founder.id, clientId: "e2e-fresh", role: "owner" } });
roles.founder = await sessionToken(founder.email, process.env.AUTH_SECRET!);
{
  // As a Super Admin creates it: a blank Account Brain, waiting to be filled in.
  const { starterPack } = await import("@/lib/seller/brain");
  const { hashPack } = await import("@/lib/seller");
  const pack = starterPack("e2e-fresh", "Fresh account");
  await baseDb.sellerPackRevision.deleteMany({ where: { sellerId: "e2e-fresh" } });
  await baseDb.sellerPackRevision.create({ data: { sellerId: "e2e-fresh", pack: pack as never, version: hashPack(pack), changed: ["created"], note: "e2e" } });
}
// Website visitors for the visitors journey: a company already in the pipeline and one that isn't (no figures recorded).
const inPipeline = await baseDb.account.findFirst({ where: { sellerId: DEFAULT_SELLER_ID, domain: { not: null }, employees: { gt: 0 } }, orderBy: { createdAt: "asc" }, select: { name: true, domain: true } });
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
const seen = (companyName: string, companyDomain: string, d: number) => ({ sellerId: DEFAULT_SELLER_ID, companyName, companyDomain, url: "https://apollo.io/website-visitors", path: "/website-visitors", title: "Visited the website (seen by Apollo)", topic: "general", source: "apollo", occurredAt: daysAgo(d) });
await baseDb.webVisit.createMany({ data: [...(inPipeline?.domain ? [seen(inPipeline.name, inPipeline.domain, 3)] : []), seen("Lumen Retail", "lumen-retail.example", 2)] });
writeFileSync(new URL("./.visitors.json", import.meta.url), JSON.stringify({ inPipeline: inPipeline?.name ?? null }));
writeFileSync(new URL("./.session.json", import.meta.url), JSON.stringify({ token, client: DEFAULT_SELLER_ID, roles }));
console.log(`E2E database ready: ${await baseDb.account.count()} companies, signed in as ${user.email}`);
await baseDb.$disconnect();
