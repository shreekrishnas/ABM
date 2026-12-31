"use client";
// "On this page": the copper row of section links under a long page's header (v7 reference).
// It reads the page's own section headings after the page renders, so the links always match what
// is on screen (a tab switch or an empty section changes them) and no page keeps a second list.

import { useEffect, useRef, useState } from "react";

type Item = { id: string; label: string };

const SKIP = "nav, aside, dialog, [role=dialog], details:not([open]), .pf-head, .pf-menu, .sx7, [hidden]";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "section";

/** Visible section headings after this element, in page order; `min` keeps short pages free of it. */
export function SectionIndex({ min = 3, max = 14, label = "On this page", levels = "h2, h3" }: { min?: number; max?: number; label?: string; levels?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    const me = ref.current;
    const root = me?.closest("main") ?? document.querySelector("main");
    if (!me || !root) return;
    let t = 0;
    const read = () => {
      const seen = new Set<string>();
      const used = new Set<string>();
      const next: Item[] = [];
      for (const h of root.querySelectorAll<HTMLElement>(levels)) {
        if (!(me.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        if (h.closest(SKIP) || !h.offsetParent) continue;
        // The heading's own words: its text, not a numbering badge, status chip or help tip beside it.
        const own = [...h.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join("").trim();
        const text = (h.dataset.label ?? (own || h.innerText))
          .replace(/^\s*\d+\s+/, "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 48 || seen.has(text)) continue;
        seen.add(text);
        if (!h.id) {
          let id = slug(text), k = 2;
          while (document.getElementById(id) || used.has(id)) id = `${slug(text)}-${k++}`;
          h.id = id;
        }
        used.add(h.id);
        next.push({ id: h.id, label: text });
        if (next.length >= max) break;
      }
      setItems((cur) => (cur.length === next.length && cur.every((c, i) => c.id === next[i].id && c.label === next[i].label) ? cur : next));
    };
    read();
    const mo = new MutationObserver(() => { window.clearTimeout(t); t = window.setTimeout(read, 150); });
    mo.observe(root, { childList: true, subtree: true });
    return () => { mo.disconnect(); window.clearTimeout(t); };
  }, [levels]);

  const shown = items.length >= min;
  return (
    <nav ref={ref} className={`sx7${shown ? " on" : ""}`} aria-label={label} aria-hidden={shown ? undefined : true}>
      {shown && items.map((it) => (
        <a key={it.id} href={`#${it.id}`} onClick={(e) => {
          const el = document.getElementById(it.id);
          if (!el) return;
          e.preventDefault();
          el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
          history.replaceState(null, "", `#${it.id}`);
        }}>{it.label}</a>
      ))}
    </nav>
  );
}
