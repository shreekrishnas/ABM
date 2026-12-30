import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { GOOGLE_STATE_COOKIE } from "@/lib/google-auth";
import { checkSession } from "@/lib/session";
import { finishGoogleSignIn } from "@/lib/sign-in";
import { finishResponse, requestInfo } from "@/lib/sign-in-response";

export const dynamic = "force-dynamic";

/** Google sends the person back here (the redirect address registered in Google Cloud). */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  // The return address opened again after signing in (a refresh, the back button, a double click):
  // the attempt is used up, but this browser is signed in, so carry on into the app.
  if (!req.cookies.get(GOOGLE_STATE_COOKIE)?.value) {
    const s = await checkSession(req.cookies.get(SESSION_COOKIE)?.value).catch(() => null);
    if (s?.ok) return NextResponse.redirect(new URL("/", requestInfo(req).origin), 303);
  }
  const r = await finishGoogleSignIn({ code: q.get("code"), state: q.get("state"), error: q.get("error") }, req.cookies.get(GOOGLE_STATE_COOKIE)?.value, requestInfo(req));
  return finishResponse(req, r);
}
