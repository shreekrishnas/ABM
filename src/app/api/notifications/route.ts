import { NextResponse } from "next/server";
import { getMe } from "@/lib/me";
import { notifications } from "@/lib/notifications";

// The bell's notifications. A plain route, not a server action: Next runs server actions one at a
// time together with page changes, so a slow check here would hold up every click in the app.
export const dynamic = "force-dynamic";

export async function GET() {
  // Signed out, or a session that has ended: nothing to show.
  if (!(await getMe())) return NextResponse.json({ items: [] }, { headers: { "cache-control": "no-store" } });
  const items = await notifications().catch(() => []);
  return NextResponse.json({ items }, { headers: { "cache-control": "no-store" } });
}
