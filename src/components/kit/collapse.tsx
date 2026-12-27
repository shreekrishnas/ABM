"use client";

// Rows that leave a list close up instead of vanishing: the row fades and folds to nothing in
// about 200 ms, so the rows below slide into its place rather than jumping. Wrap the rows, not
// the list: <ul><Collapse group={filter}>{rows}</Collapse></ul>. Every row needs a key.
// A new `group` (another filter, tab or page of the list) swaps the rows straight away, and so
// does any change that removes more than a few rows at once. With reduced motion, rows just go.

import { cloneElement, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { cssTimeMs, keyedRows, settleRows } from "@/lib/motion";

type Row = ReactElement<Record<string, unknown>>;
let lastId = 0;
const newId = () => ++lastId;

const rowsOf = (children: ReactNode) => keyedRows<Row>(children);

export function Collapse({ children, group = "" }: { children: ReactNode; group?: string }) {
  const [shown, setShown] = useState(() => ({ children, group, rows: rowsOf(children) }));
  // New rows from the server: keep the ones that just left, in place, until they have closed up.
  if (shown.children !== children || shown.group !== group) {
    const rows = shown.group === group ? settleRows(shown.rows, rowsOf(children), newId) : rowsOf(children);
    setShown({ children, group, rows });
  }
  const running = useRef(new Map<number, Animation>());

  useLayoutEffect(() => {
    const drop = (id: number) => setShown((s) => ({ ...s, rows: s.rows.filter((r) => r.leaving !== id) }));
    const leaving = new Set(shown.rows.flatMap((r) => (r.leaving == null ? [] : [r.leaving])));
    for (const [id, a] of running.current) if (!leaving.has(id)) { a.cancel(); running.current.delete(id); } // it came back
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const id of leaving) {
      if (running.current.has(id)) continue;
      const el = document.querySelector<HTMLElement>(`[data-leaving="${id}"]`);
      if (!el || still || typeof el.animate !== "function") { drop(id); continue; }
      const a = foldAway(el);
      running.current.set(id, a);
      a.finished.then(() => { running.current.delete(id); drop(id); }, () => {});
    }
  }, [shown.rows]);
  useEffect(() => { const map = running.current; return () => map.forEach((a) => a.cancel()); }, []);

  // A leaving row can't be clicked, focused or read out: it is already gone from the data.
  return shown.rows.map((r) => (r.leaving != null ? cloneElement(r.item, { key: r.key, "data-leaving": r.leaving, inert: true }) : r.item.key == null ? cloneElement(r.item, { key: r.key }) : r.item));
}

/** Fade the row out and fold its height, padding and borders to nothing (the motion tokens set the pace). */
function foldAway(el: HTMLElement) {
  const tokens = getComputedStyle(document.documentElement);
  const duration = cssTimeMs(tokens.getPropertyValue("--dur-base")) ?? 200;
  const easing = tokens.getPropertyValue("--ease-fold").trim() || "cubic-bezier(0, 0, 0.58, 1)";
  const shut = { height: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", marginBottom: "0px", borderTopWidth: "0px", borderBottomWidth: "0px", opacity: 0 };
  return el.animate([{ height: `${el.getBoundingClientRect().height}px`, opacity: 1 }, { opacity: 0, offset: 0.6 }, shut], { duration, easing, fill: "forwards" });
}
