// The four Get started steps, in order. Safe to import in the browser (no database).
export const GS_KEYS = ["brain", "companies", "research", "email"] as const;
export type GsKey = (typeof GS_KEYS)[number];
export const isGsKey = (v: unknown): v is GsKey => typeof v === "string" && (GS_KEYS as readonly string[]).includes(v);
