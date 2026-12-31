import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// The v7 reference is a prototype. Its review-only controls and labels must never reach the app.
const BANNED: RegExp[] = [
  /compare original/i,
  /original snapshot/i,
  /snapshot · demo data/i, // the reference's banner (the app's own "Demo data" seeding setting is real)
  /preview-only/i,
  /\b\d{1,2}\s*\/\s*36\b/, // artificial screen numbers like "12 / 36"
  /sample note/i,
];

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(tsx|ts|css)$/.test(name)) out.push(p);
  }
  return out;
}

describe("no prototype text in the app", () => {
  it("src/ has none of the reference's review-only labels", () => {
    const hits: string[] = [];
    for (const f of files("src")) {
      const s = readFileSync(f, "utf8");
      for (const re of BANNED) if (re.test(s)) hits.push(`${f}: ${re}`);
    }
    expect(hits).toEqual([]);
  });
});
