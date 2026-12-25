// Does a claim in an email say what its saved quote says? Strict: after light normalising, the
// claim's words must appear in the quote exactly, in order. This is separate from a fact's status
// (Confirmed, Unconfirmed, Disputed, Out of date), which says how sure the research is of the fact.
// Pure functions: used by the Approvals page, its approve controls and the approval action.

export type ClaimMatch = "matches" | "reworded" | "no_source";
export interface DraftClaim { text: string; factIds: string[] }

const SINGLE_QUOTES = /[\u2018\u2019\u201A\u201B\u2032\u02BC]/g;
const DOUBLE_QUOTES = /[\u201C\u201D\u201E\u201F\u2033]/g;
const TRAILING_PUNCTUATION = /[\s.,;:!?\u2026"')\]]+$/;

/**
 * Lower case, straight quotes, thousands separators removed (3,000 → 3000, also 1,00,000 → 100000),
 * spaces collapsed, trailing punctuation dropped. Nothing else: words, word order and the
 * punctuation inside the sentence stay as they are.
 */
export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(SINGLE_QUOTES, "'")
    .replace(DOUBLE_QUOTES, '"')
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(TRAILING_PUNCTUATION, "");
}

/** "matches" when the claim is contained in any quote; "reworded" when quotes exist but none contains it; "no_source" when there is no quote. */
export function matchClaim(claimText: string, quotes: readonly (string | null | undefined)[]): ClaimMatch {
  const qs = quotes.map((q) => (q ? normalizeForMatch(q) : "")).filter(Boolean);
  if (qs.length === 0) return "no_source";
  const claim = normalizeForMatch(claimText);
  return claim && qs.some((q) => q.includes(claim)) ? "matches" : "reworded";
}

/** Every claim of a draft, with the counts the approve step needs. */
export function claimMatches(claims: readonly DraftClaim[], quoteOf: (factId: string) => string | null | undefined) {
  const results = claims.map((c) => matchClaim(c.text, (c.factIds ?? []).map(quoteOf)));
  return { results, reworded: results.filter((r) => r === "reworded").length, noSource: results.filter((r) => r === "no_source").length };
}

export interface ClaimPart { text: string; added: boolean }
export interface ClaimComparison {
  /** The quote closest to the claim (most words in common, in order). */
  quote: string;
  /** The claim split into runs; added runs hold words the quote does not have at that point. */
  parts: ClaimPart[];
  /** True when no word was added: words from the quote were left out, or the punctuation differs. */
  onlyLeftOut: boolean;
}

/** A word compared on its own: normalised, with the punctuation around it removed. */
const wordKey = (w: string) => normalizeForMatch(w).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/** Which words of a are part of one longest common subsequence with b. */
function inCommon(a: string[], b: string[]): boolean[] {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const keep = new Array<boolean>(n).fill(false);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j]) { keep[i] = true; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return keep;
}

/**
 * For a reworded claim: the closest quote, and the claim's words that are not in it (to underline).
 * Null when there is no quote to compare with.
 */
export function compareClaim(claimText: string, quotes: readonly (string | null | undefined)[]): ClaimComparison | null {
  const qs = quotes.filter((q): q is string => Boolean(q && q.trim()));
  if (qs.length === 0) return null;
  const tokens = claimText.split(/(\s+)/).filter((t) => t !== "");
  const wordAt: number[] = [];
  const keys: string[] = [];
  tokens.forEach((t, i) => {
    const k = /^\s+$/.test(t) ? "" : wordKey(t);
    if (k) { wordAt.push(i); keys.push(k); }
  });
  let best = { quote: qs[0], keep: new Array<boolean>(keys.length).fill(false), common: -1 };
  for (const q of qs) {
    const keep = inCommon(keys, q.split(/\s+/).map(wordKey).filter(Boolean).slice(0, 600));
    const common = keep.filter(Boolean).length;
    if (common > best.common) best = { quote: q, keep, common };
  }
  const added = new Array<boolean>(tokens.length).fill(false);
  wordAt.forEach((ti, wi) => { added[ti] = !best.keep[wi]; });
  // A space between two added words is part of the same underline.
  tokens.forEach((t, i) => { if (/^\s+$/.test(t)) added[i] = i > 0 && i < tokens.length - 1 && added[i - 1] && added[i + 1]; });
  const parts: ClaimPart[] = [];
  tokens.forEach((t, i) => {
    const last = parts[parts.length - 1];
    if (last && last.added === added[i]) last.text += t;
    else parts.push({ text: t, added: added[i] });
  });
  return { quote: best.quote, parts, onlyLeftOut: !added.some(Boolean) };
}

/** The four words the company page's glossary defines, for a stored fact status. */
export type FactWord = "Confirmed" | "Unconfirmed" | "Disputed" | "Out of date";
export function factStatusWord(status: string): FactWord {
  if (status === "verified") return "Confirmed";
  if (status === "conflicting" || status === "invalid") return "Disputed";
  if (status === "stale") return "Out of date";
  return "Unconfirmed";
}

/** "1 claim is worded differently from its source" / "2 claims are worded differently from their sources". */
export const rewordedText = (n: number) => (n === 1 ? "1 claim is worded differently from its source" : `${n} claims are worded differently from their sources`);
/** "1 claim has no source" / "2 claims have no source". */
export const noSourceText = (n: number) => (n === 1 ? "1 claim has no source" : `${n} claims have no source`);
/** The note an approval records: "Approved with 1 reworded claim". */
export const rewordedNote = (n: number) => `Approved with ${n} reworded claim${n === 1 ? "" : "s"}`;
