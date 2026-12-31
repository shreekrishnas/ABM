"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Clock, Loader2, ShieldCheck } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";
import { RELEASE } from "@/lib/release";
import { hasDrafts, keepDrafts, restoreDrafts, watchTyping } from "@/lib/drafts";
import { locate } from "@/lib/nav";

/** How long people get to finish what they're doing once a new release is live. */
export const COUNTDOWN_SECONDS = 30;
/** How often an open tab asks whether a new release is live (and again whenever the tab is shown). */
const POLL_MS = 30_000;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

type ReleaseInfo = { release: string; maintenance: boolean };
async function liveRelease(): Promise<ReleaseInfo | null> {
  try {
    const r = await fetch("/api/release", { cache: "no-store", headers: { accept: "application/json" } });
    if (!r.ok || !r.headers.get("content-type")?.includes("json")) return null;
    return (await r.json()) as ReleaseInfo;
  } catch {
    return null;
  }
}

/** The page's name in the menu, for "Back to Companies". */
function pageName(path: string): string | undefined {
  const p = path.split("?")[0];
  if (p === "/" || !p) return "Home";
  return locate(p).page?.label;
}

/** Only ever a path on this site. */
const safeFrom = (raw: string | null) => (raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\") && !raw.startsWith("/maintenance") ? raw : "/");

/**
 * The heads-up bar: counts down so nobody is cut off mid-sentence. Until it reaches zero the app keeps
 * working and saving as normal.
 */
export function UpdateCountdown({ left, total, onNow }: { left: number; total: number; onNow?: () => void }) {
  return (
    <div className="up-bar" role="status" aria-live="polite">
      <Clock size={16} aria-hidden />
      <p><b>A new version of ABM is ready. Updating in {mmss(Math.max(0, left))}.</b> Finish what you&apos;re doing; anything you&apos;ve typed is kept and comes back after.</p>
      {onNow && <button type="button" className="up-bar-now" onClick={onNow}>Update now</button>}
      <span className="up-bar-left" aria-hidden><i style={{ width: `${(Math.max(0, left) / total) * 100}%` }} /></span>
    </div>
  );
}

/**
 * Watches for a new release while the app is open. When one goes live: a 30-second countdown, then
 * whatever was typed is kept, a short "All done" screen, and the same page reloads with the text put back.
 */
export function UpdateWatcher() {
  const [left, setLeft] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [restored, setRestored] = useState(0);
  const counting = left !== null;

  // Put back anything kept before the last reload. Fields can appear later (a list that loads, a
  // "New task" window opened again), so keep watching the page until everything kept is back.
  useEffect(() => {
    watchTyping();
    if (!hasDrafts()) return;
    let queued = 0;
    const put = () => { queued = 0; const n = restoreDrafts(); if (n) setRestored((r) => r + n); if (!hasDrafts()) obs.disconnect(); };
    const obs = new MutationObserver(() => { if (!queued) queued = window.setTimeout(put, 120); });
    obs.observe(document.body, { childList: true, subtree: true });
    put();
    return () => { obs.disconnect(); window.clearTimeout(queued); };
  }, []);
  useEffect(() => {
    if (!restored) return;
    const t = window.setTimeout(() => setRestored(0), 6000);
    return () => window.clearTimeout(t);
  }, [restored]);

  // Ask now and then (and whenever the tab comes back into view) whether a new release is live.
  useEffect(() => {
    if (counting || RELEASE === "dev") return;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const live = await liveRelease();
      if (live && live.release !== RELEASE) setLeft(COUNTDOWN_SECONDS);
    };
    const t = window.setInterval(check, POLL_MS);
    const onShow = () => { void check(); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", onShow); window.removeEventListener("focus", onShow); };
  }, [counting]);

  const go = useCallback(() => {
    keepDrafts();
    setLeaving(true);
    window.setTimeout(() => window.location.reload(), 1400);
  }, []);

  // The countdown itself. While it runs, anything that unloads the page (a click that loads the new
  // release, closing the tab) still keeps what was typed.
  useEffect(() => {
    if (left === null || leaving) return;
    if (left <= 0) { go(); return; }
    const t = window.setTimeout(() => setLeft((s) => (s ?? 1) - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left, leaving, go]);
  useEffect(() => {
    if (!counting) return;
    window.addEventListener("pagehide", keepDrafts);
    return () => window.removeEventListener("pagehide", keepDrafts);
  }, [counting]);

  if (leaving) return <div className="up-over"><UpdatesScreen done returnTo={pageName(location.pathname)} /></div>;
  return (
    <>
      {counting && <UpdateCountdown left={left} total={COUNTDOWN_SECONDS} onNow={go} />}
      {restored > 0 && <div className="up-toast" role="status"><Check size={15} aria-hidden /> We put back what you&apos;d typed before the update.</div>}
    </>
  );
}

/**
 * The waiting screen. In maintenance it checks every 15 seconds and, once updates are finished, sends
 * people back to the page they were on; `done` shows the short "All done" moment before that.
 */
export function UpdatesScreen({ message, done: doneProp = false, returnTo, wait = false, children }: { message?: string; done?: boolean; returnTo?: string; wait?: boolean; children?: React.ReactNode }) {
  const EVERY = 15;
  const [next, setNext] = useState(EVERY);
  const [elapsed, setElapsed] = useState(0);
  const [finished, setFinished] = useState(false);
  const [from, setFrom] = useState("/");
  const checking = useRef(false);
  const done = doneProp || finished;

  useEffect(() => { if (wait) setFrom(safeFrom(new URLSearchParams(location.search).get("from"))); }, [wait]);

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    const live = await liveRelease();
    checking.current = false;
    setNext(EVERY);
    if (live && !live.maintenance) {
      setFinished(true);
      window.setTimeout(() => window.location.assign(from), 1400);
    }
  }, [from]);

  useEffect(() => {
    if (!wait || done) return;
    const t = window.setTimeout(() => {
      setElapsed((e) => e + 1);
      if (next <= 1) void check(); else setNext((s) => s - 1);
    }, 1000);
    return () => window.clearTimeout(t);
  }, [wait, done, next, check]);

  const back = returnTo ?? (wait ? pageName(from) : undefined);
  const steps = [
    { key: "saved", state: "done", text: "Work saved" },
    { key: "update", state: done ? "done" : "now", text: done ? "Updated" : "Updating" },
    { key: "back", state: done ? "now" : "later", text: back ? `Back to ${back}` : "Back to work" },
  ];

  return (
    <div className="up-screen">
      <div className="up-card" role="status" aria-live="polite">
        <div className={`up-orb${done ? " done" : ""}`} aria-hidden>
          <span className="up-ring r1" /><span className="up-ring r2" />
          <svg className="up-arc" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" /></svg>
          <span className="up-mark">{done ? <Check size={34} strokeWidth={2.4} /> : <LogoMark size={44} />}</span>
        </div>
        <span className="up-chip"><i />{done ? "Update complete" : "Update in progress"}</span>
        <h1>{done ? "All done" : "Updating ABM"}</h1>
        <p className="up-sub">{done ? `Taking you back${back ? ` to ${back}` : ""} now…` : message || "Please wait a moment while we finish. This usually takes a few minutes."}</p>

        <ol className="up-steps">
          {steps.map((s, i) => (
            <li key={s.key} className={s.state}>
              <span className="up-ic" aria-hidden>{s.state === "done" ? <Check size={14} strokeWidth={2.6} /> : s.state === "now" ? <Loader2 size={14} className="up-spin" /> : i + 1}</span>
              <span className="up-st">{s.text}</span>
            </li>
          ))}
        </ol>

        {!done && <div className="up-bar2" aria-hidden><i /></div>}

        {!done && wait && (
          <div className="up-foot">
            <span><ShieldCheck size={14} aria-hidden /> Nothing is lost. Keep this tab open.</span>
            <span className="up-meta">
              <span>Waiting {mmss(elapsed)}</span>
              <span aria-hidden>·</span>
              <span>Checking in {next}s</span>
              <button type="button" className="up-link" onClick={() => void check()}>Check now</button>
            </span>
          </div>
        )}
        {!done && children && <div className="up-extra">{children}</div>}
      </div>
    </div>
  );
}
