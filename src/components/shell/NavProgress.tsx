"use client";

// Two things that keep the app feeling responsive:
// 1. A thin bar at the top that starts the moment a link is clicked (or a form submits) and
//    finishes when the next page is on screen, so a slow page never looks like a dead click.
// 2. A safety net for tabs left open across a release: if a click fails because the tab still runs
//    the previous version (a server action or a script file that no longer exists), the page reloads
//    once by itself instead of leaving buttons that "do nothing".

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const STALE = /Failed to find Server Action|Server Action .* was not found|ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;
const RELOAD_KEY = "abm:stale-reload";

/** Start the bar from anywhere (e.g. before a server action that changes the whole app). */
export function startNavProgress() {
  window.dispatchEvent(new Event("abm:nav-start"));
}

export function NavProgress() {
  const path = usePathname();
  const params = useSearchParams();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const timer = useRef<number | null>(null);
  const where = `${path}?${params.toString()}`;
  const last = useRef(where);

  // The page changed: finish the bar.
  useEffect(() => {
    if (last.current === where) return;
    last.current = where;
    setState((s) => (s === "busy" ? "done" : s));
  }, [where]);
  useEffect(() => {
    if (state !== "done") return;
    const t = window.setTimeout(() => setState("idle"), 320);
    return () => window.clearTimeout(t);
  }, [state]);

  useEffect(() => {
    const start = () => {
      setState("busy");
      // Never leave a bar running forever (a click that turned out not to navigate).
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setState((s) => (s === "busy" ? "done" : s)), 15_000);
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target && a.target !== "_self" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page (or #anchor)
      start();
    };
    // Search and filter forms change the address; server-action forms show their own pending state.
    const onSubmit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement | null;
      if (!e.defaultPrevented && f && (f.getAttribute("method") ?? "get").toLowerCase() === "get" && !f.hasAttribute("data-no-progress") && typeof (f as unknown as { action?: unknown }).action === "string" && f.getAttribute("action") !== null) start();
    };
    const onPop = () => start();
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("popstate", onPop);
    window.addEventListener("abm:nav-start", start);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("abm:nav-start", start);
    };
  }, []);

  // An action that stays on the page finishes the bar when it reports back.
  useEffect(() => {
    const finish = () => setState((s) => (s === "busy" ? "done" : s));
    window.addEventListener("abm:toast", finish);
    window.addEventListener("abm:nav-done", finish);
    return () => { window.removeEventListener("abm:toast", finish); window.removeEventListener("abm:nav-done", finish); };
  }, []);

  // Stale tab after a release: reload once (at most every 30 s, so it can never loop).
  useEffect(() => {
    const recover = (reason: unknown) => {
      const msg = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason ?? "");
      if (!STALE.test(msg)) return;
      try {
        const lastReload = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
        if (Date.now() - lastReload < 30_000) return;
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      } catch {}
      location.reload();
    };
    const onRejection = (e: PromiseRejectionEvent) => recover(e.reason);
    const onError = (e: ErrorEvent) => recover(e.error ?? e.message);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError);
    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
    };
  }, []);

  return <div className={`nav-progress ${state}`} aria-hidden />;
}
