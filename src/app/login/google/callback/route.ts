import type { NextRequest } from "next/server";
import { GOOGLE_STATE_COOKIE } from "@/lib/google-auth";
import { finishGoogleSignIn } from "@/lib/sign-in";
import { finishResponse, requestInfo } from "@/lib/sign-in-response";

export const dynamic = "force-dynamic";

/** Google sends the person back here (the redirect address registered in Google Cloud). */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const r = await finishGoogleSignIn({ code: q.get("code"), state: q.get("state"), error: q.get("error") }, req.cookies.get(GOOGLE_STATE_COOKIE)?.value, requestInfo(req));
  return finishResponse(req, r);
}
