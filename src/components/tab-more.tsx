"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The tab bar's "More" menu: a native <details> that also closes on an outside click, Escape or after picking a tab. */
export function TabMore({ summary, active, children }: { summary: string; active: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, []);
  return (
    <details ref={ref} className="tab-more" onClick={(e) => { if ((e.target as HTMLElement).closest("a") && ref.current) ref.current.open = false; }}>
      <summary className={active ? "tab active" : "tab"}>{summary}</summary>
      <div className="tab-more-menu" role="menu">{children}</div>
    </details>
  );
}
