import { NextResponse } from "next/server";
import { maintenanceOn } from "@/lib/maintenance";
import { RELEASE } from "@/lib/release";

// The release now live, and whether updates are being done. Open tabs ask this to know when to
// count down and reload, and the updates screen asks it to know when to send people back.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ release: RELEASE, maintenance: maintenanceOn() }, { headers: { "cache-control": "no-store" } });
}
