// Plain wording for what the system shows people: field names instead of stored keys, industry
// names with their acronyms in capitals, one date format, and counts with the right plural.
// Display only: nothing here changes a stored value. Pure, so pages, client components and the
// tests share it.

import { humanize } from "@/lib/labels";

/** Stored fact keys people can see, with the unit their numbers count (if any). */
const FIELDS: Record<string, { label: string; unit?: string }> = {
  partner_network: { label: "Partner network size", unit: "partners" },
  owner_function: { label: "Who owns the problem" },
  employees: { label: "Company size", unit: "people" },
  employee_count: { label: "Company size", unit: "people" },
  headcount: { label: "Company size", unit: "people" },
  revenue: { label: "Revenue" },
  founded: { label: "Year founded" },
  founded_year: { label: "Year founded" },
  hq: { label: "Headquarters" },
  industry: { label: "Industry" },
  website: { label: "Official website" },
};

/** "partner_network" → "Partner network size". A client's own question label wins over the generic word. */
export function fieldLabel(key: string, questionLabel?: string | null): string {
  return FIELDS[key]?.label ?? (questionLabel || humanize(key));
}

const NUM = new Intl.NumberFormat("en-GB");
/** 12000 → "12,000". Anything that isn't a plain number is returned as it was. */
export function formatNumber(v: string | number): string {
  const s = String(v).trim();
  return /^\d+(\.\d+)?$/.test(s) ? NUM.format(Number(s)) : String(v);
}

/**
 * A reason written by the system, in words: the stored field key becomes its label, and the values
 * of a counted field get thousands separators and their unit.
 * "partner_network: sources disagree (4000 vs 12000) and no official source"
 *   → "Partner network size: sources disagree (4,000 vs 12,000 partners) and no official source".
 */
export function reasonText(reason: string, questionLabel?: (key: string) => string | null | undefined): string {
  const r = reason ?? "";
  const m = r.match(/^([a-z][a-z0-9]*(?:[_.][a-z0-9]+)+|[a-z]+):\s*(.*)$/s);
  if (!m || !(m[1] in FIELDS || /[_.]/.test(m[1]))) return r;
  const [, key, rest] = m;
  const unit = FIELDS[key]?.unit;
  const body = rest.replace(/^(sources disagree)\s*\(([^)]*)\)/i, (_all, words: string, values: string) => {
    const shown = values.split(/\s+vs\s+/).map((v) => (unit ? formatNumber(v) : v.trim()));
    return `${words} (${shown.join(" vs ")}${unit && shown.every((v) => /^[\d,.]+$/.test(v)) ? ` ${unit}` : ""})`;
  });
  return `${fieldLabel(key, questionLabel?.(key))}: ${body}`;
}

/** Acronyms with a vowel, and words with their own casing. Short words with no vowel (fmcg, nbfc, gst, crm, b2b) are acronyms by rule. */
const CASED: Record<string, string> = {
  sap: "SAP", erp: "ERP", kyc: "KYC", it: "IT", ites: "ITES", ai: "AI", bfsi: "BFSI", saas: "SaaS", iot: "IoT", ev: "EV",
  bpo: "BPO", kpo: "KPO", epc: "EPC", oem: "OEM", ott: "OTT", edtech: "EdTech", fintech: "Fintech", api: "API", ui: "UI",
};
const VOWELLESS = /^(?=.*[a-z])[b-df-hj-np-tv-xz0-9]{2,5}$/;
const cased = (w: string) => CASED[w] ?? (VOWELLESS.test(w) ? w.toUpperCase() : undefined);

/** "fmcg" → "FMCG"; "nbfc lending" → "NBFC lending"; "information technology & services" → "Information technology & services". */
export function industryLabel(v: string | null | undefined): string {
  const s = (v ?? "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const words = s.split(/(\s+|\/|-|\(|\))/).map((w) => cased(w.toLowerCase()) ?? w.toLowerCase());
  const i = words.findIndex((w) => /[a-z]/i.test(w));
  if (i >= 0 && !cased(words[i].toLowerCase())) words[i] = words[i].charAt(0).toUpperCase() + words[i].slice(1);
  return words.join("");
}

const IRREGULAR: Record<string, string> = { person: "people", company: "companies", reply: "replies", opportunity: "opportunities", activity: "activities", child: "children" };
/** "1 deal", "2 deals", "1,200 companies". Give `many` for anything the simple rules get wrong. */
export function plural(n: number, one: string, many?: string): string {
  const word = n === 1 ? one : many ?? IRREGULAR[one] ?? (/[^aeiou]y$/.test(one) ? `${one.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/.test(one) ? `${one}es` : `${one}s`);
  return `${NUM.format(n)} ${word}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const toDate = (d: Date | string) => (typeof d === "string" ? new Date(d) : d);

/** Every absolute date people read: "1 Dec 2026". Missing or invalid dates show "—". */
export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const t = toDate(d);
  if (Number.isNaN(t.getTime())) return "—";
  return `${t.getDate()} ${MONTHS[t.getMonth()]} ${t.getFullYear()}`;
}

/** ISO dates inside system-written text, in the same format: "(2026-11-29)" → "(29 Nov 2026)". */
export function datesInText(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y: string, m: string, d: string) => (MONTHS[Number(m) - 1] ? `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}` : all));
}

/** The same date with the time of day: "1 Dec 2026, 14:05". */
export function formatDateTime(d: Date | string | null | undefined, timeZone?: string): string {
  if (!d) return "—";
  const t = toDate(d);
  if (Number.isNaN(t.getTime())) return "—";
  if (!timeZone) return `${formatDate(t)}, ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(t).map((x) => [x.type, x.value]));
  return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]} ${p.year}, ${p.hour}:${p.minute}`;
}

/**
 * The name a lookalike search gives a website: "coastal-cement.co.in" → "Coastal Cement",
 * "coastalcement.com" → "Coastalcement". The same rule as the search itself (src/lib/discover/lookalike.ts),
 * so a stored seed can be matched back to the company it came from.
 */
export function nameFromDomain(domain: string): string {
  return domain.split(".")[0].replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** The label for a lookalike seed: the company's own name when one of its companies made that seed, else the seed. */
export function seedLabel(seed: string | null | undefined, known: { name: string; domain: string | null }[]): string {
  if (!seed) return "";
  const hit = known.find((k) => k.domain && nameFromDomain(k.domain.replace(/^www\./, "")) === seed);
  return hit?.name ?? seed;
}

/** Which version of a client's Account Brain runs use: "Version 3, saved 1 Dec 2026", or the built-in one. */
export function versionLine(active: { number: number; createdAt: Date | string; isReset: boolean } | undefined): string {
  if (!active) return "Using the built-in version · not edited yet";
  if (active.isReset) return `Using the built-in version · restored ${formatDate(active.createdAt)}`;
  return `Version ${active.number}, saved ${formatDate(active.createdAt)}`;
}
