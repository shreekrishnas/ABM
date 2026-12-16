import { NextResponse, type NextRequest } from "next/server";
import { getMe } from "@/lib/me";
import { baseDb } from "@/lib/db-base";

export const dynamic = "force-dynamic";

// Client logos are served from the app's own address, so a browser that blocks the logo's
// original host (ad blockers, privacy browsers, company networks) still shows them.
// Only a logo address saved on a client is fetched: this is not an open proxy.
const MAX_BYTES = 512 * 1024;
const kept = new Map<string, { body: ArrayBuffer; type: string; at: number }>();
const KEEP_MS = 6 * 3600 * 1000;

const none = () => new NextResponse(null, { status: 404, headers: { "cache-control": "no-store" } });

export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u");
  if (!u || !/^https:\/\//i.test(u)) return none();
  if (!(await getMe())) return none();
  const hit = kept.get(u);
  if (hit && Date.now() - hit.at < KEEP_MS) return image(hit.body, hit.type);
  const saved = await baseDb.client.findFirst({ where: { logoUrl: u }, select: { id: true } }).catch(() => null);
  if (!saved) return none();
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(6000), redirect: "follow", headers: { accept: "image/*" }, cache: "no-store" });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return none();
    const body = await res.arrayBuffer();
    if (!body.byteLength || body.byteLength > MAX_BYTES) return none();
    kept.set(u, { body, type, at: Date.now() });
    return image(body, type);
  } catch {
    return none();
  }
}

function image(body: ArrayBuffer, type: string) {
  return new NextResponse(body, { headers: { "content-type": type, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" } });
}
