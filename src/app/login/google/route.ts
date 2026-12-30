import { startGoogleSignIn } from "@/lib/sign-in";
import { requestInfo, startResponse } from "@/lib/sign-in-response";

export const dynamic = "force-dynamic";

/** The "Sign in with Google" button links here: off to Google's account chooser. */
export async function GET(req: Request) {
  const next = new URL(req.url).searchParams.get("next");
  return startResponse(req, await startGoogleSignIn(next, requestInfo(req)), next);
}
