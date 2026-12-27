// The rules behind the app's small motions, kept free of the DOM so they can be tested:
// which rows are leaving a list and where they stay while they close up (Collapse), which item a
// segmented control's sliding highlight sits on and exactly where (Glide), and reading the motion
// tokens back from the built stylesheet.

import { Children, isValidElement, type ReactElement, type ReactNode } from "react";

/** At most this many rows close up at once; a bigger change (a bulk action) swaps straight away. */
export const MAX_LEAVING = 5;

/** A row as a list shows it. `leaving` is set (a unique id) while the row closes up. */
export type RowEntry<T> = { key: string; item: T; leaving?: number };

/**
 * The rows to show once `next` arrives: every row of `next`, in its order, plus each row that has
 * just left, kept just above the row it used to sit above so it can close up in place. A row that
 * comes back (Undo) is shown again as a normal row. More than `max` rows leaving at once → none kept.
 */
export function settleRows<T>(prev: RowEntry<T>[], next: RowEntry<T>[], newId: () => number, max = MAX_LEAVING): RowEntry<T>[] {
  const staying = new Set(next.map((r) => r.key));
  const justLeft = prev.filter((r) => !staying.has(r.key) && r.leaving == null).length;
  const fresh = next.map((r) => ({ key: r.key, item: r.item }));
  if (justLeft > max) return fresh;
  const above = new Map<string, RowEntry<T>[]>();
  let run: RowEntry<T>[] = [];
  for (const r of prev) {
    if (!staying.has(r.key)) run.push(r.leaving == null ? { ...r, leaving: newId() } : r);
    else if (run.length) { above.set(r.key, run); run = []; }
  }
  return [...fresh.flatMap((r) => [...(above.get(r.key) ?? []), r]), ...run];
}

/** A segmented control's highlight: on the item just clicked until the page catches up, else on the current one. */
export type GlideState = { current: number; picked: number | null };
export type GlideEvent = { type: "click"; index: number } | { type: "current"; index: number } | { type: "expire" };

export function glideStep(s: GlideState, e: GlideEvent): GlideState {
  if (e.type === "click") return { ...s, picked: e.index === s.current ? null : e.index };
  if (e.type === "current") return e.index === s.current ? s : { current: e.index, picked: null };
  return s.picked == null ? s : { ...s, picked: null };
}

/** The item the highlight should sit on (-1: none, so it fades out). */
export const glideTarget = (s: GlideState) => s.picked ?? s.current;

/**
 * A list's rows, each under its own key (a row without one is named by its place, "#2").
 * Not Children.toArray: rows that reach the browser in a later chunk of the page arrive wrapped,
 * and toArray names those by their place (".3"), so after one row left, every row below it would
 * look like a different row. Children.forEach hands over each row with its own key.
 */
export function keyedRows<T extends ReactElement>(children: ReactNode): RowEntry<T>[] {
  const rows: RowEntry<T>[] = [];
  Children.forEach(children, (el) => {
    if (isValidElement(el)) rows.push({ key: el.key == null ? `#${rows.length}` : String(el.key), item: el as T });
  });
  return rows;
}

export type Rect = { left: number; top: number; width: number; height: number };

/**
 * Where an item sits inside its bar, in the bar's own pixels: from the bar's padding edge (where
 * the highlight is placed), in the 1/64 px steps browsers lay boxes out in, so the highlight lands
 * on exactly the item's pixels (offsetLeft and offsetWidth round to whole pixels and would leave a
 * sliver), and an unchanged box always compares equal. A scaled ancestor is undone.
 */
export function boxWithin(bar: Rect, item: Rect, barLayoutWidth: number, border: { left: number; top: number }) {
  const k = barLayoutWidth > 0 && Math.abs(bar.width - barLayoutWidth) > 1 ? bar.width / barLayoutWidth : 1;
  const r = (n: number) => Math.round(n * 64) / 64;
  return { x: r((item.left - bar.left) / k - border.left), y: r((item.top - bar.top) / k - border.top), w: r(item.width / k), h: r(item.height / k) };
}

/** A CSS time ("200ms", or ".2s" as the minified stylesheet writes it) in milliseconds; null if it isn't one. */
export function cssTimeMs(value: string): number | null {
  const m = value.trim().match(/^(\d*\.?\d+)(ms|s)$/);
  return m ? Number(m[1]) * (m[2] === "s" ? 1000 : 1) : null;
}

/** A plain left click or Enter: not a click that opens a new tab or window. */
export const isPlainClick = (e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
