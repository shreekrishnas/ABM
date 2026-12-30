// Signing in with Google, for the two sign-in route handlers (/login/google and /login/google/callback).
// They are route handlers, not server actions, so the request gate (src/proxy.ts) can refuse every
// server action from a signed-out visitor: sign-in is the only thing a signed-out visitor may do.
//
// Google proves who the person is. Whether they get in is decided here, by the team list on
// Team & Access: only people a Super Admin added, and who are still active, get a session. Having a
// Google account on the company's domain is never enough by itself.

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { allowedDomains, authSecret, sessionToken, sign, verify } from "@/lib/auth";
import { GOOGLE_STATE_MINUTES, GoogleAuthError, exchangeCode, googleAuthUrl, googleConfig, googleRedirectUri, pkceChallenge, randomToken, verifyGoogleIdToken } from "@/lib/google-auth";

export type SignInError =
  | "not_setup" // Google sign-in isn't configured (or no signing secret)
  | "rate" // too many attempts from this address
  | "cancelled" // the person closed or refused Google's screen
  | "expired" // the attempt took too long, or the browser lost its cookie
  | "google" // Google's answer didn't check out
  | "domain" // a personal Google account, or another organisation's
  | "not_member" // not on the team list
  | "deactivated" // on the list, switched off
  | "removed" // taken off the team
  | "mismatch"; // a different Google account from the one this person first used

export type SignInResult = { kind: "signed_in"; email: string; token: string; to: string } | { kind: "error"; code: SignInError; minutes?: number };
export type StartResult = { kind: "redirect"; url: string; state: string } | { kind: "error"; code: SignInError; minutes?: number };

export interface RequestInfo { ip: string; userAgent: string; origin: string }

/** What the short-lived state cookie carries between leaving for Google and coming back. */
type Attempt = { exp: number; state: string; nonce: string; verifier: string; next: string };

/** Only same-site paths, never back to the sign-in pages. */
export const safeNext = (n: unknown) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") && !n.startsWith("/login") ? n : "/");

async function landing(email: string, next: string) {
  if (next !== "/") return next;
  const { prefsFor, landingFor } = await import("@/lib/prefs");
  return landingFor(await prefsFor(email));
}

function record(email: string, ok: boolean, reason: string, req: RequestInfo) {
  return db.signInEvent.create({ data: { email: email.slice(0, 200), ok, reason: reason.slice(0, 200), ip: req.ip.slice(0, 64), userAgent: req.userAgent.slice(0, 300) } }).catch(() => undefined);
}

async function limited(req: RequestInfo, step: "start" | "finish"): Promise<number | null> {
  const { hit, LIMITS } = await import("@/lib/rate-limit");
  const r = await hit(`login:${step}:${req.ip}`, LIMITS.login.max, LIMITS.login.windowMs);
  return r.ok ? null : Math.ceil(r.retryAfter / 60);
}

/** Step 1: the address of Google's sign-in page, and the signed state to keep in a cookie until Google sends the person back. */
export async function startGoogleSignIn(rawNext: unknown, req: RequestInfo): Promise<StartResult> {
  await (await import("@/lib/integration-keys")).syncIntegrationEnv().catch(() => undefined);
  const secret = authSecret();
  const config = googleConfig();
  if (!secret || !config) return { kind: "error", code: "not_setup" };
  const wait = await limited(req, "start");
  if (wait) return { kind: "error", code: "rate", minutes: wait };
  const attempt: Attempt = { exp: Date.now() + GOOGLE_STATE_MINUTES * 60_000, state: randomToken(), nonce: randomToken(), verifier: randomToken(48), next: safeNext(rawNext) };
  const url = googleAuthUrl({ clientId: config.clientId, redirectUri: googleRedirectUri(req.origin), state: attempt.state, nonce: attempt.nonce, challenge: await pkceChallenge(attempt.verifier) });
  return { kind: "redirect", url, state: await sign(attempt, secret) };
}

const GOOGLE_REASON: Record<string, string> = {
  exchange: "Google didn't accept the sign-in code",
  malformed: "Google's answer was malformed",
  signature: "Google's signature didn't check out",
  issuer: "the token wasn't issued by Google",
  audience: "the token was for another app",
  expired: "the Google token had expired",
  nonce: "the token didn't match this sign-in attempt",
  unverified: "the Google account's email isn't verified",
  domain: "a personal Google account or another organisation's",
};

/**
 * Step 2: Google sent the person back. Checks the attempt is the one this browser started, swaps the
 * code for Google's ID token, checks the token in full, then checks the team list. `fetcher` is for tests.
 */
export async function finishGoogleSignIn(
  q: { code?: string | null; state?: string | null; error?: string | null },
  stateCookie: string | undefined,
  req: RequestInfo,
  fetcher?: typeof fetch,
): Promise<SignInResult> {
  await (await import("@/lib/integration-keys")).syncIntegrationEnv().catch(() => undefined);
  const secret = authSecret();
  const config = googleConfig();
  if (!secret || !config) return { kind: "error", code: "not_setup" };
  const wait = await limited(req, "finish");
  if (wait) return { kind: "error", code: "rate", minutes: wait };
  if (q.error) {
    await record("(unknown)", false, q.error === "access_denied" ? "cancelled on Google's screen" : `Google returned an error: ${q.error.slice(0, 60)}`, req);
    return { kind: "error", code: q.error === "access_denied" ? "cancelled" : "google" };
  }
  const attempt = await verify<Attempt>(stateCookie, secret);
  // The state must be the one this browser was given (stops someone pushing their own sign-in into another person's browser).
  if (!attempt || !q.state || q.state !== attempt.state || !q.code) {
    await record("(unknown)", false, "sign-in attempt expired or didn't match this browser", req);
    return { kind: "error", code: "expired" };
  }
  let identity;
  try {
    const idToken = await exchangeCode({ code: q.code, verifier: attempt.verifier, redirectUri: googleRedirectUri(req.origin), config, fetcher });
    identity = await verifyGoogleIdToken(idToken, { clientId: config.clientId, nonce: attempt.nonce, domains: allowedDomains(), fetcher });
  } catch (e) {
    const code = e instanceof GoogleAuthError ? e.code : "exchange";
    await record("(unknown)", false, `Google check failed: ${GOOGLE_REASON[code] ?? code}`, req);
    return { kind: "error", code: code === "domain" ? "domain" : "google" };
  }
  const member = await db.user.findUnique({ where: { email: identity.email }, select: { id: true, status: true, sessionVersion: true, prefs: true } });
  if (!member) {
    await record(identity.email, false, "not on the team", req);
    return { kind: "error", code: "not_member" };
  }
  if (member.status !== "active") {
    const removed = member.status === "removed";
    await record(identity.email, false, removed ? "removed from the team" : "deactivated", req);
    return { kind: "error", code: removed ? "removed" : "deactivated" };
  }
  // Tie the person to the first Google account they sign in with; a different account for the same address is refused.
  const prefs = (member.prefs ?? {}) as Record<string, unknown>;
  if (typeof prefs.googleSub === "string" && prefs.googleSub !== identity.sub) {
    await record(identity.email, false, "a different Google account from the one linked to this person", req);
    return { kind: "error", code: "mismatch" };
  }
  const data: Prisma.UserUpdateInput = { lastSignInAt: new Date() };
  if (typeof prefs.googleSub !== "string") data.prefs = { ...prefs, googleSub: identity.sub } as Prisma.InputJsonValue;
  await Promise.all([record(identity.email, true, "google", req), db.user.update({ where: { id: member.id }, data })]);
  return { kind: "signed_in", email: identity.email, token: await sessionToken(identity.email, secret, member.sessionVersion), to: await landing(identity.email, attempt.next) };
}
