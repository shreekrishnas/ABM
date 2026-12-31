"use client";
// The interactive parts of the page frame (spec: docs/design/page-layouts.md §2.3, §2.6).
// All filter state lives in the address, so a filtered page can be shared and the server renders exactly it.

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ListFilter, Search, X } from "lucide-react";

export type FilterOpt = { value: string; label: string; n?: number };
export type FilterDef = { key: string; label: string; any: string; options: FilterOpt[] };

/** Read and patch the address's search params; page and preview reset on every change. */
export function useUrlParams() {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    next.delete("page");
    next.delete("peek");
    start(() => router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };
  return { sp, set, pending };
}

/** Toolbar search: updates the address 300ms after typing stops. */
export function SearchField({ param = "q", placeholder = "Search…" }: { param?: string; placeholder?: string }) {
  const { sp, set } = useUrlParams();
  const [q, setQ] = useState(sp.get(param) ?? "");
  useEffect(() => {
    const t = setTimeout(() => { if ((sp.get(param) ?? "") !== q) set({ [param]: q.trim() || null }); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  return (
    <label className="pf-search">
      <Search size={14} aria-hidden />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {q && <button type="button" onClick={() => setQ("")} aria-label="Clear search"><X size={13} /></button>}
    </label>
  );
}


// What "any" reads as in a toolbar select (v7: "All owners", "All statuses").
const ALL: Record<string, string> = { Owner: "All owners", Status: "All statuses", Stage: "All stages", Priority: "All priorities", Sender: "All senders", Campaign: "All campaigns" };

/** A filter that applies the moment it changes, for the toolbar (v7: a plain select, "All owners ▾"). */
export function QuickSelect({ f, value, label, anyValue = "" }: { f: FilterDef; value?: string; label?: string; anyValue?: string }) {
  const { sp, set, pending } = useUrlParams();
  // anyValue: what "any" writes to the address when the page has a default of its own (e.g. "Mine" for Reps).
  const raw = value ?? sp.get(f.key) ?? "";
  const v = raw === anyValue ? "" : raw;
  return (
    <label className={`pf-quick${v ? " on" : ""}${pending ? " busy" : ""}`}>
      <span className="sr-only">{label ?? f.label}</span>
      <select value={v} onChange={(e) => set({ [f.key]: e.target.value || anyValue || null })} aria-label={label ?? f.label}>
        <option value="">{ALL[label ?? f.label] ?? f.any}</option>
        {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}{o.n != null ? ` (${o.n})` : ""}</option>)}
      </select>
    </label>
  );
}

const SIDEBAR_KEY = "abm-filters-open";
const FILTERS_EVENT = "abm:filters";
/** Below this width the filter panel is a drawer over the page, not a column beside it. */
const drawerMode = () => typeof window !== "undefined" && window.matchMedia("(max-width: 1180px)").matches;

/** Opens or closes a page's filter panel. Only the side-column choice on wide screens is remembered. */
function setFilters(target: string, open: boolean) {
  document.getElementById(target)?.setAttribute("data-filters", open ? "open" : "closed");
  if (!drawerMode()) { try { localStorage.setItem(SIDEBAR_KEY, open ? "1" : "0"); } catch {} }
  window.dispatchEvent(new CustomEvent(FILTERS_EVENT, { detail: { target, open } }));
}

/** "≡ Filters" in the toolbar: opens or closes the filter sidebar and remembers the choice on this device. */
export function FiltersToggle({ target, active = 0 }: { target: string; active?: number }) {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(SIDEBAR_KEY); } catch {}
    // v7: the panel starts closed (the toolbar's Filters button opens it); a wide screen's own choice wins.
    // As a drawer it always starts closed, so it never covers the page on arrival.
    const o = saved === "1" && !drawerMode();
    document.getElementById(target)?.setAttribute("data-filters", o ? "open" : "closed");
    setOpen(o);
    const sync = (e: Event) => { const d = (e as CustomEvent<{ target: string; open: boolean }>).detail; if (d?.target === target) setOpen(d.open); };
    window.addEventListener(FILTERS_EVENT, sync);
    return () => window.removeEventListener(FILTERS_EVENT, sync);
  }, [target]);
  return (
    <button type="button" className={`btn btn-secondary btn-sm${active ? " on" : ""}`} aria-expanded={open ?? undefined} aria-controls={`${target}-side`} onClick={() => setFilters(target, !open)}>
      <ListFilter size={14} /> Filters{active ? <span className="pf-n tnum">{active}</span> : null}
    </button>
  );
}

/** While the filter panel is a drawer: Escape closes it. */
function useDrawerEscape(id: string) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !drawerMode()) return;
      if (document.getElementById(id)?.getAttribute("data-filters") === "open") setFilters(id, false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id]);
}

/**
 * The advanced-filter sidebar: every filter, grouped, each option with its count. Changes apply at
 * once and live in the address. Groups fold; the whole panel closes from the toolbar's Filters button.
 */
export function FilterSidebar({ id, groups, extra }: { id: string; groups: { label: string; filters: FilterDef[]; extra?: ReactNode }[]; extra?: ReactNode }) {
  const { sp, set, pending } = useUrlParams();
  const keys = groups.flatMap((g) => g.filters.map((f) => f.key));
  const n = keys.filter((k) => sp.get(k)).length + (sp.get("intent") ? 1 : 0);
  useDrawerEscape(id);
  return (
    <>
    <div className="pf-side-scrim" aria-hidden onClick={() => setFilters(id, false)} />
    <aside id={`${id}-side`} className={`pf-side${pending ? " busy" : ""}`} aria-label="Filters">
      <header>
        <b>Filters</b>
        {n > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => set(Object.fromEntries([...keys, "intent"].map((k) => [k, null])))}>Clear all</button>}
        <button type="button" className="pf-side-x" aria-label="Close filters" onClick={() => setFilters(id, false)}><X size={15} /></button>
      </header>
      {groups.map((g) => {
        const on = g.filters.filter((f) => sp.get(f.key)).length;
        return (
          <details key={g.label} className="pf-side-g" open>
            <summary>{g.label}{on > 0 && <span className="pf-n tnum">{on}</span>}</summary>
            {g.filters.map((f) => (
              <label key={f.key} className="pf-side-f">
                <span>{f.label}</span>
                <select className="glass-select" value={sp.get(f.key) ?? ""} onChange={(e) => set({ [f.key]: e.target.value || null })} disabled={!f.options.length}>
                  <option value="">{f.any}</option>
                  {f.options.map((o, i) => <option key={`${i}-${o.value}`} value={o.value}>{o.label}{o.n != null ? ` (${o.n})` : ""}</option>)}
                </select>
              </label>
            ))}
            {g.extra}
          </details>
        );
      })}
      {extra}
    </aside>
    </>
  );
}

/** A 0–100 slider field for the filter popover (e.g. minimum intent). */
export function RangeField({ param, label }: { param: string; label: string }) {
  const { sp, set } = useUrlParams();
  const [v, setV] = useState(Number(sp.get(param) ?? 0));
  useEffect(() => setV(Number(sp.get(param) ?? 0)), [sp, param]);
  const commit = () => set({ [param]: v ? String(v) : null });
  return (
    <label className="pf-side-f">
      <span>{label} · <b className="tnum">{v}</b></span>
      <input type="range" min={0} max={100} step={5} value={v} onChange={(e) => setV(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} className="dir-range" style={{ ["--v" as string]: `${v}%` }} />
    </label>
  );
}

/** Active filters under the toolbar as removable chips, with "Clear". */
export function FilterChips({ chips }: { chips: { key: string; label: string; clear?: string[] }[] }) {
  const { set } = useUrlParams();
  if (!chips.length) return null;
  const off = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, null]));
  return (
    <div className="pf-chips" aria-label="Filters in use">
      {chips.map((c) => <button key={c.key} type="button" onClick={() => set(off(c.clear ?? [c.key]))}>{c.label}<X size={12} aria-label="Remove" /></button>)}
      {chips.length > 1 && <button type="button" className="pf-chips-clear" onClick={() => set(off(chips.flatMap((c) => c.clear ?? [c.key])))}>Clear</button>}
    </div>
  );
}

/**
 * The floating bar that appears when rows are ticked ("3 selected · …"). It watches checkboxes
 * named `name` inside its form, so the page's existing bulk form keeps working unchanged.
 */
export function BulkBar({ name = "ids", noun = ["item", "items"], children }: { name?: string; noun?: [string, string]; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const count = () => setN(form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]:checked`).length);
    form.addEventListener("change", count);
    form.addEventListener("reset", () => setTimeout(count));
    count();
    return () => form.removeEventListener("change", count);
  }, [name]);
  const clear = () => {
    const form = ref.current?.closest("form");
    form?.querySelectorAll<HTMLInputElement>(`input[name="${name}"], input[data-select-all]`).forEach((c) => (c.checked = false));
    setN(0);
  };
  return (
    <div ref={ref} className={`pf-bulk${n ? " on" : ""}`} role="region" aria-label="Selected rows" aria-hidden={!n}>
      <b className="tnum">{n} {n === 1 ? noun[0] : noun[1]} selected</b>
      <span className="pf-bulk-a">{children}</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>Clear</button>
    </div>
  );
}

/** Tick every row on the page. */
export function SelectAllRows({ name = "ids", label = "Select all on this page" }: { name?: string; label?: string }) {
  return <input type="checkbox" data-select-all aria-label={label} onChange={(e) => { const form = e.currentTarget.closest("form") ?? document; form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`).forEach((c) => (c.checked = e.currentTarget.checked)); e.currentTarget.form?.dispatchEvent(new Event("change", { bubbles: true })); }} />;
}
