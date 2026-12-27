"use client";

// A segmented control's or tab bar's highlight that slides from item to item. Put <Glide /> as
// the last child of the bar: it finds the current item (aria-current, aria-pressed, .on or
// .active), sits a single highlight under it, and on a click moves there straight away, before
// the page has caught up. Until it has measured, the bar keeps its own highlight, so nothing
// changes without JavaScript. How the highlight looks per bar is in design.css ("Glide").

import { useLayoutEffect, useRef } from "react";
import { boxWithin, glideStep, glideTarget, isPlainClick, type GlideEvent, type GlideState } from "@/lib/motion";

const CURRENT = '[aria-current="page"], [aria-current="true"], [aria-pressed="true"], .on, .active';
const PICK_MS = 6000; // a click that never changes the page lets go after this long

export function Glide() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mark = ref.current;
    const bar = mark?.parentElement;
    if (!mark || !bar) return;
    const items = () => Array.from(bar.children).filter((c): c is HTMLElement => c !== mark && c instanceof HTMLElement);
    const currentIndex = () => items().findIndex((el) => el.matches(CURRENT));
    let s: GlideState = { current: currentIndex(), picked: null };
    let box = ""; // where the highlight was last sent ("" = hidden)
    let timer: number | undefined;

    const place = (animate: boolean) => {
      const list = items();
      const el = list[glideTarget(s)];
      list.forEach((it) => it.toggleAttribute("data-glide-pick", s.picked != null && it === el));
      bar.dataset.glide = s.picked != null ? "pick" : "on";
      if (!el) { mark.style.opacity = "0"; box = ""; return; }
      const at = boxWithin(bar.getBoundingClientRect(), el.getBoundingClientRect(), bar.offsetWidth, { left: bar.clientLeft, top: bar.clientTop });
      const next = `${at.x},${at.y},${at.w},${at.h}`;
      if (next === box) return; // already there, or on its way: leave a slide running
      const slide = animate && box !== ""; // never slide in from nowhere
      if (!slide) mark.style.transition = "none";
      // Placed like a box, not moved by transform, so it lands on exactly the item's pixels.
      Object.assign(mark.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` });
      mark.style.opacity = "1";
      if (!slide) { void mark.offsetWidth; mark.style.transition = ""; }
      box = next;
    };
    const step = (e: GlideEvent) => { const n = glideStep(s, e); if (n !== s) { s = n; place(true); } };

    const onClick = (e: MouseEvent) => {
      if (!isPlainClick(e)) return;
      const index = items().findIndex((it) => it.contains(e.target as Node));
      if (index < 0 || items()[index].matches('[aria-disabled="true"], :disabled')) return;
      step({ type: "click", index });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => step({ type: "expire" }), PICK_MS);
    };
    // The page caught up (or a button changed state): follow the current item.
    const changes = new MutationObserver((records) => {
      step({ type: "current", index: currentIndex() });
      if (records.some((r) => r.type === "childList")) { sizes.disconnect(); watch(); }
    });
    // Sizes change with fonts, counts and the window: re-measure, and jump if the item moved.
    const sizes = new ResizeObserver(() => place(false));
    const watch = () => { sizes.observe(bar); items().forEach((it) => sizes.observe(it)); };

    place(false);
    watch();
    changes.observe(bar, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-current", "aria-pressed"] });
    bar.addEventListener("click", onClick);
    return () => {
      bar.removeEventListener("click", onClick);
      changes.disconnect();
      sizes.disconnect();
      window.clearTimeout(timer);
      delete bar.dataset.glide;
      items().forEach((it) => it.removeAttribute("data-glide-pick"));
    };
  }, []);
  return <span ref={ref} className="glide" aria-hidden="true" />;
}
