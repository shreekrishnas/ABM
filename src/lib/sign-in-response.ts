// Turns a sign-in result into the response for the sign-in route handlers: the session cookie and
// the landing page on success, otherwise back to the sign-in page with a short code (never free text).
import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";
import { GOOGLE_STATE_COOKIE, GOOGLE_STATE_MINUTES } from "@/lib/google-auth";
import { clientIp } from "@/lib/rate-limit";
import { safeNext, type RequestInfo, type SignInResult, type StartResult } from "@/lib/sign-in";

const secure = () => process.env.NODE_ENV === "production";

export function requestInfo(req: Request): RequestInfo {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(req.url).host;
  const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return { ip: clientIp(h), userAgent: h.get("user-agent") ?? "", origin: `${proto}://${host}` };
}

function back(info: RequestInfo, q: Record<string, string | undefined>) {
  const u = new URL("/login", info.origin);
  for (const [k, v] of Object.entries(q)) if (v) u.searchParams.set(k, v);
  return NextResponse.redirect(u, 303);
}

/** Leaving for Google: the state cookie (only sent back to the callback) and the redirect. */
export function startResponse(req: Request, r: StartResult, next: unknown): NextResponse {
  const info = requestInfo(req);
  if (r.kind === "error") {
    const n = safeNext(next);
    return back(info, { e: r.code, m: r.minutes ? String(r.minutes) : undefined, next: n === "/" ? undefined : n });
  }
  const res = NextResponse.redirect(r.url, 303);
  res.cookies.set(GOOGLE_STATE_COOKIE, r.state, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/login/google", maxAge: GOOGLE_STATE_MINUTES * 60 });
  return res;
}

/** Back from Google: the session cookie and the landing page, or the sign-in page with the reason. The state cookie is always cleared. */
export function finishResponse(req: Request, r: SignInResult): NextResponse {
  const info = requestInfo(req);
  const res = r.kind === "signed_in" ? NextResponse.redirect(new URL(r.to, info.origin), 303) : back(info, { e: r.code, m: r.minutes ? String(r.minutes) : undefined });
  if (r.kind === "signed_in") res.cookies.set(SESSION_COOKIE, r.token, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86_400 });
  res.cookies.set(GOOGLE_STATE_COOKIE, "", { httpOnly: true, secure: secure(), sameSite: "lax", path: "/login/google", maxAge: 0 });
  return res;
}
