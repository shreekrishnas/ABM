// The Google ID token check: every claim that decides who someone is must be checked on the server.
import { beforeEach, describe, expect, it } from "vitest";
import { GoogleAuthError, googleAuthUrl, verifyGoogleIdToken } from "@/lib/google-auth";
import { fakeGoogle } from "./support/fake-google";

const CLIENT = "test-client.apps.googleusercontent.com";
const NONCE = "nonce-123";
const DOMAINS = ["trilliantdigital.com"];
const who = { sub: "1001", email: "Asha@TrilliantDigital.com", name: "Asha", hd: "trilliantdigital.com", nonce: NONCE };

let g: Awaited<ReturnType<typeof fakeGoogle>>;
beforeEach(async () => { g = await fakeGoogle(CLIENT); });

const check = async (token: string, o: { nonce?: string; now?: number } = {}) => verifyGoogleIdToken(token, { clientId: CLIENT, nonce: o.nonce ?? NONCE, domains: DOMAINS, fetcher: g.fetcher, now: o.now });
const failsWith = async (token: Promise<string> | string, code: string, o: { nonce?: string; now?: number } = {}) => {
  const err = await check(await token, o).then(() => null, (e) => e);
  expect(err, code).toBeInstanceOf(GoogleAuthError);
  expect((err as GoogleAuthError).code).toBe(code);
};

describe("verifyGoogleIdToken", () => {
  it("accepts a genuine Workspace token and returns the person, email lower-cased", async () => {
    expect(await check(await g.idToken(who))).toEqual({ sub: "1001", email: "asha@trilliantdigital.com", name: "Asha", hd: "trilliantdigital.com" });
  });

  it("refuses a token signed with a key Google doesn't publish, or with another algorithm", async () => {
    await failsWith(g.idToken(who, { key: "other" }), "signature");
    await failsWith(g.idToken(who, { alg: "HS256" }), "signature");
    const [h, , s] = (await g.idToken(who)).split(".");
    const tampered = Buffer.from(JSON.stringify({ ...who, iss: "https://accounts.google.com", aud: CLIENT, exp: 9e9, email_verified: true, email: "boss@trilliantdigital.com" })).toString("base64url");
    await failsWith(`${h}.${tampered}.${s}`, "signature");
    await failsWith("not-a-token", "malformed");
  });

  it("refuses another issuer, another app's token, an expired one and a replayed nonce", async () => {
    await failsWith(g.idToken({ ...who, iss: "https://evil.example" }), "issuer");
    await failsWith(g.idToken({ ...who, aud: "someone-else.apps.googleusercontent.com", azp: undefined }), "audience");
    await failsWith(g.idToken({ ...who, exp: Math.floor(Date.now() / 1000) - 3600 }), "expired");
    await failsWith(g.idToken({ ...who, iat: Math.floor(Date.now() / 1000) + 3600 }), "expired");
    await failsWith(g.idToken(who), "nonce", { nonce: "a-different-attempt" });
    await failsWith(g.idToken({ ...who, nonce: undefined }), "nonce");
  });

  it("refuses an unverified email, a personal Google account and another organisation's account", async () => {
    await failsWith(g.idToken({ ...who, email_verified: false }), "unverified");
    await failsWith(g.idToken({ ...who, email: "asha@gmail.com", hd: undefined }), "domain");
    // A personal Google account registered with a work address carries no hd claim.
    await failsWith(g.idToken({ ...who, hd: undefined }), "domain");
    await failsWith(g.idToken({ ...who, email: "asha@othercorp.com", hd: "othercorp.com" }), "domain");
    await failsWith(g.idToken({ ...who, hd: "othercorp.com" }), "domain");
  });
});

describe("googleAuthUrl", () => {
  it("asks for the account chooser, PKCE and a nonce, and hints the work domain", () => {
    const u = new URL(googleAuthUrl({ clientId: CLIENT, redirectUri: "https://app.example/login/google/callback", state: "s", nonce: "n", challenge: "c" }));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    for (const [k, v] of [["prompt", "select_account"], ["response_type", "code"], ["code_challenge_method", "S256"], ["code_challenge", "c"], ["nonce", "n"], ["state", "s"], ["scope", "openid email profile"]]) expect(u.searchParams.get(k), k).toBe(v);
  });
});
