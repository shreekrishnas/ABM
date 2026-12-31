// Typed text kept across a reload: when the app reloads itself for a new release, whatever people
// had typed into a field and not yet saved is put back on the same page afterwards.
// Kept only in this tab (sessionStorage), only for the page it came from, and only for 15 minutes.

const KEY = "abm:drafts";
const MAX_AGE_MS = 15 * 60_000;
const TEXT_TYPES = new Set(["text", "search", "email", "url", "tel", "number"]);

type Field = HTMLInputElement | HTMLTextAreaElement;
type Saved = { path: string; at: number; fields: Record<string, string> };

/** Fields people typed into since the page loaded (a keyboard or paste, never a script). */
const edited = new WeakSet<Field>();
let listening = false;

const keepable = (el: Element): el is Field => {
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly && !el.closest("[data-no-keep]");
  if (el instanceof HTMLInputElement) return TEXT_TYPES.has(el.type) && !el.disabled && !el.readOnly && !el.closest("[data-no-keep]") && el.autocomplete !== "one-time-code";
  return false;
};

const fields = () => Array.from(document.querySelectorAll("input, textarea")).filter(keepable);

/** A field's name on this page: its name, else its id, else its place among the page's fields. */
const fieldKey = (el: Field, i: number) => `${el.tagName.toLowerCase()}:${el.name || (el.id ? `#${el.id}` : `@${i}`)}`;

const here = () => location.pathname + location.search;

/** Start noting which fields people type into. */
export function watchTyping() {
  if (listening) return;
  listening = true;
  document.addEventListener("input", (e) => { if (e.isTrusted && e.target instanceof Element && keepable(e.target)) edited.add(e.target); }, true);
}

/** Keep what was typed (and not yet saved) on this page. */
export function keepDrafts() {
  const saved: Record<string, string> = {};
  fields().forEach((el, i) => { if (edited.has(el) && el.value.trim()) saved[fieldKey(el, i)] = el.value; });
  try {
    if (Object.keys(saved).length) sessionStorage.setItem(KEY, JSON.stringify({ path: here(), at: Date.now(), fields: saved } satisfies Saved));
  } catch { /* storage full or blocked: nothing more we can do */ }
}

function readSaved(): Saved | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Saved | null;
    if (saved && Date.now() - saved.at > MAX_AGE_MS) { sessionStorage.removeItem(KEY); return null; }
    return saved;
  } catch {
    return null;
  }
}

/** Is there kept text waiting for this page? */
export const hasDrafts = () => readSaved()?.path === here();

/** Put kept text back into the fields on this page that are showing now. Returns how many were filled. */
export function restoreDrafts(): number {
  const saved = readSaved();
  if (!saved || saved.path !== here()) return 0;
  let filled = 0;
  const left = { ...saved.fields };
  fields().forEach((el, i) => {
    const k = fieldKey(el, i);
    if (!(k in left) || edited.has(el)) return;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, left[k]);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    delete left[k];
    filled++;
  });
  try {
    if (!Object.keys(left).length) sessionStorage.removeItem(KEY);
    else if (filled) sessionStorage.setItem(KEY, JSON.stringify({ ...saved, fields: left }));
  } catch { /* nothing more we can do */ }
  return filled;
}
