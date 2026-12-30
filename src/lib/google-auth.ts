// Sign in with Google (OpenID Connect, authorization-code flow with PKCE), checked on the server.
// Google proves who the person is; the team list on Team & Access decides whether they get in
// (lib/sign-in.ts). Nothing here grants access by itself.
//
// The ID token is checked in full even though it comes straight from Google's token endpoint:
// signature (RS256, against Google's published keys), issuer, audience (our client ID), expiry,
// the nonce we sent, a verified email, and that the account belongs to an allowed Google Workspace
// domain (the "hd" claim, which personal Google accounts don't carry).

import { allowedDomains } from "@/lib/auth";

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
/** Allowed clock difference between Google and this server. */
const SKEW_MS = 5 * 60_000;

/** Short-lived cookie holding this sign-in attempt's state, nonce and PKCE verifier (signed). */
export const GOOGLE_STATE_COOKIE = "abm_google";
export const GOOGLE_STATE_MINUTES = 10;
export const GOOGLE_CALLBACK_PATH = "/login/google/callback";

export interface GoogleConfig { clientId: string; clientSecret: string }

/** The OAuth client from GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET; null until both are set. */
export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** The callback address registered with Google: APP_URL when set, else the address this request came in on. */
export function googleRedirectUri(origin: string): string {
  const base = process.env.APP_URL?.trim().replace(/\/$/, "") || origin.replace(/\/$/, "");
  return `${base}${GOOGLE_CALLBACK_PATH}`;
}

export const b64url = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64urlBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const fromB64urlText = (s: string) => new TextDecoder().decode(fromB64urlBytes(s));

export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}

/** Google's sign-in page for this attempt. Always shows the account chooser, so people can switch accounts. */
export function googleAuthUrl(o: { clientId: string; redirectUri: string; state: string; nonce: string; challenge: string; loginHint?: string }): string {
  const u = new URL(GOOGLE_AUTH_URL);
  u.searchParams.set("client_id", o.clientId);
  u.searchParams.set("redirect_uri", o.redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", o.state);
  u.searchParams.set("nonce", o.nonce);
  u.searchParams.set("code_challenge", o.challenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("prompt", "select_account");
  // A hint for Google's chooser only: the domain is enforced on the token below, never trusted from here.
  const domains = allowedDomains();
  if (domains.length === 1) u.searchParams.set("hd", domains[0]);
  if (o.loginHint) u.searchParams.set("login_hint", o.loginHint);
  return u.toString();
}

type Fetch = typeof fetch;

/** Swaps the one-time code from Google's redirect for the ID token. */
export async function exchangeCode(o: { code: string; verifier: string; redirectUri: string; config: GoogleConfig; fetcher?: Fetch }): Promise<string> {
  const res = await (o.fetcher ?? fetch)(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code: o.code, client_id: o.config.clientId, client_secret: o.config.clientSecret, redirect_uri: o.redirectUri, grant_type: "authorization_code", code_verifier: o.verifier }),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as { id_token?: unknown; error?: unknown } | null;
  if (!res.ok || typeof body?.id_token !== "string") throw new GoogleAuthError("exchange", `token endpoint ${res.status}${typeof body?.error === "string" ? ` ${body.error.slice(0, 60)}` : ""}`);
  return body.id_token;
}

export type GoogleFailure = "exchange" | "malformed" | "signature" | "issuer" | "audience" | "expired" | "nonce" | "unverified" | "domain";
export class GoogleAuthError extends Error {
  constructor(public code: GoogleFailure, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }
let jwksCache: { keys: Jwk[]; until: number } | null = null;

/** Google's signing keys, cached for as long as Google says (refetched once for a key we haven't seen). */
async function googleKey(kid: string, fetcher: Fetch, now: number): Promise<Jwk | null> {
  const find = () => jwksCache?.keys.find((k) => k.kid === kid) ?? null;
  if (jwksCache && jwksCache.until > now && find()) return find();
  const res = await fetcher(GOOGLE_JWKS_URL, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) throw new GoogleAuthError("signature", `keys ${res.status}`);
  const body = (await res.json()) as { keys?: Jwk[] };
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  jwksCache = { keys: Array.isArray(body.keys) ? body.keys : [], until: now + Math.min(Math.max(maxAge, 60), 86_400) * 1000 };
  return find();
}

/** For tests: forget the cached keys. */
export function resetGoogleKeys() {
  jwksCache = null;
}

export interface GoogleIdentity { sub: string; email: string; name: string | null; hd: string }

/** Checks a Google ID token in full and returns who it names. Throws GoogleAuthError on any failure. */
export async function verifyGoogleIdToken(token: string, o: { clientId: string; nonce: string; domains?: string[]; now?: number; fetcher?: Fetch }): Promise<GoogleIdentity> {
  const now = o.now ?? Date.now();
  const parts = token.split(".");
  if (parts.length !== 3) throw new GoogleAuthError("malformed");
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(fromB64urlText(parts[0]));
    claims = JSON.parse(fromB64urlText(parts[1]));
  } catch {
    throw new GoogleAuthError("malformed");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new GoogleAuthError("signature", "unexpected algorithm");
  const jwk = await googleKey(header.kid, o.fetcher ?? fetch, now);
  if (!jwk || jwk.kty !== "RSA") throw new GoogleAuthError("signature", "unknown key");
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromB64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new GoogleAuthError("signature");

  if (typeof claims.iss !== "string" || !ISSUERS.has(claims.iss)) throw new GoogleAuthError("issuer");
  const aud = claims.aud;
  const audOk = aud === o.clientId || (Array.isArray(aud) && aud.includes(o.clientId) && claims.azp === o.clientId);
  if (!audOk) throw new GoogleAuthError("audience");
  if (typeof claims.exp !== "number" || claims.exp * 1000 + SKEW_MS < now) throw new GoogleAuthError("expired");
  if (typeof claims.iat === "number" && claims.iat * 1000 - SKEW_MS > now) throw new GoogleAuthError("expired", "issued in the future");
  if (typeof claims.nonce !== "string" || !o.nonce || claims.nonce !== o.nonce) throw new GoogleAuthError("nonce");
  if (typeof claims.sub !== "string" || !claims.sub) throw new GoogleAuthError("malformed", "no subject");
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!email || !(claims.email_verified === true || claims.email_verified === "true")) throw new GoogleAuthError("unverified");
  // A Google Workspace account of an allowed domain: the hd claim (absent on personal accounts) and the address must both match.
  const domains = (o.domains ?? allowedDomains()).map((d) => d.toLowerCase());
  const hd = typeof claims.hd === "string" ? claims.hd.toLowerCase() : "";
  if (!hd || !domains.includes(hd) || email.split("@")[1] !== hd) throw new GoogleAuthError("domain");
  return { sub: claims.sub, email, name: typeof claims.name === "string" ? claims.name.slice(0, 120) : null, hd };
}
