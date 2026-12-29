// Display names for lookalike seeds. A search stores the name it made from the website
// ("coastalcement.com" → "Coastalcement"); people should read the company's own name.
// Display only: the stored seed is unchanged.

import { db } from "@/lib/db";
import { seedLabel } from "@/lib/plain-text";

/** seed → the name to show for it. Seeds no company of this client matches keep their stored text. */
export async function seedNames(sellerId: string, seeds: (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(seeds.filter((s): s is string => !!s && !s.startsWith("search:")))];
  const out = new Map(wanted.map((s) => [s, s]));
  if (!wanted.length) return out;
  // The website's first label is the seed lower-cased, with its spaces written as "-" or "_".
  const prefixes = wanted.flatMap((s) => { const l = s.toLowerCase(); return [l.replace(/ /g, "-"), l.replace(/ /g, "_")]; });
  const known = await db.account.findMany({
    where: { sellerId, mergedIntoId: null, OR: [...new Set(prefixes)].flatMap((p) => [{ domain: { startsWith: `${p}.`, mode: "insensitive" as const } }, { domain: { startsWith: `www.${p}.`, mode: "insensitive" as const } }]) },
    select: { name: true, domain: true },
    take: 200,
  });
  for (const s of wanted) out.set(s, seedLabel(s, known));
  return out;
}
