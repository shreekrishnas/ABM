// A stand-in for Google's sign-in servers, for tests: its own RSA signing key, a JWKS endpoint and a
// token endpoint that hands back an ID token for whatever account the test says signed in.
import { GOOGLE_JWKS_URL, GOOGLE_TOKEN_URL, b64url, pkceChallenge, resetGoogleKeys } from "@/lib/google-auth";

const enc = new TextEncoder();
const text = (o: unknown) => b64url(enc.encode(JSON.stringify(o)));

export async function fakeGoogle(clientId: string) {
  const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const other = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  const kid = "test-key-1";
  resetGoogleKeys();

  /** An ID token as Google would sign it; `over` changes or removes claims, `key: "other"` signs with a key Google doesn't publish. */
  async function idToken(claims: Record<string, unknown>, opts: { key?: "google" | "other"; alg?: string } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const body = { iss: "https://accounts.google.com", aud: clientId, azp: clientId, iat: now, exp: now + 3600, email_verified: true, ...claims };
    for (const [k, v] of Object.entries(body)) if (v === undefined) delete (body as Record<string, unknown>)[k];
    const signing = `${text({ alg: opts.alg ?? "RS256", kid, typ: "JWT" })}.${text(body)}`;
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", (opts.key === "other" ? other : pair).privateKey, enc.encode(signing));
    return `${signing}.${b64url(sig)}`;
  }

  /** What the next code exchange returns. Set before the callback runs. */
  let next: { claims: Record<string, unknown>; opts?: { key?: "google" | "other"; alg?: string } } | null = null;
  /** The challenge Google was given when the person left, keyed by state (PKCE is checked like Google does). */
  const challenges = new Map<string, string>();
  const calls: { url: string; body?: URLSearchParams }[] = [];

  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url === GOOGLE_JWKS_URL) {
      calls.push({ url });
      return new Response(JSON.stringify({ keys: [{ ...jwk, kid, alg: "RS256", use: "sig" }] }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" } });
    }
    if (url === GOOGLE_TOKEN_URL) {
      const body = new URLSearchParams(String(init?.body ?? ""));
      calls.push({ url, body });
      const want = challenges.get(body.get("code") ?? "");
      if (!want || want !== (await pkceChallenge(body.get("code_verifier") ?? "")) || body.get("client_id") !== clientId || body.get("grant_type") !== "authorization_code") {
        return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
      }
      if (!next) return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
      return new Response(JSON.stringify({ id_token: await idToken(next.claims, next.opts), access_token: "x", token_type: "Bearer" }), { headers: { "content-type": "application/json" } });
    }
    throw new Error(`fake Google: unexpected request to ${url}`);
  }) as typeof fetch;

  /** Plays Google's part after /login/google: reads the address it was sent to and returns the callback query. */
  function approve(authUrl: string, code = "code-1") {
    const u = new URL(authUrl);
    challenges.set(code, u.searchParams.get("code_challenge") ?? "");
    return { code, state: u.searchParams.get("state") ?? "", nonce: u.searchParams.get("nonce") ?? "" };
  }

  return { idToken, fetcher, approve, calls, signsIn: (claims: Record<string, unknown>, opts?: { key?: "google" | "other"; alg?: string }) => { next = { claims, opts }; } };
}
