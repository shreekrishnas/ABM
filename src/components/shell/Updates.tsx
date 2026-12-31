"use client";

import { useEffect, useState } from "react";
import { Check, Clock, Loader2, Save } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * The heads-up before updates start: a bar on every page that counts down, so nobody is cut off
 * mid-sentence. Until it reaches zero the app keeps working and saving as normal.
 */
export function UpdateCountdown({ seconds, total }: { seconds: number; total: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);
  return (
    <div className="up-bar" role="status" aria-live="polite">
      <Clock size={16} aria-hidden />
      <p><b>Updates start in {mmss(Math.max(0, left))}.</b> Finish what you&apos;re doing; anything you&apos;ve typed is kept and comes back after.</p>
      <span className="up-bar-left" aria-hidden><i style={{ width: `${(Math.max(0, left) / total) * 100}%` }} /></span>
    </div>
  );
}

/** Where everyone waits while updates run. Checks back on its own and returns them to the page they were on. */
export function UpdatesScreen({ message, returnTo, done = false, every = 15 }: { message?: string; returnTo?: string; done?: boolean; every?: number }) {
  const [next, setNext] = useState(every);
  useEffect(() => {
    if (done) return;
    const t = window.setTimeout(() => setNext((s) => (s <= 1 ? every : s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [next, done, every]);
  const steps = [
    { icon: <Check size={14} />, state: "done", text: "Your work is saved" },
    { icon: done ? <Check size={14} /> : <Loader2 size={14} className="up-spin" />, state: done ? "done" : "now", text: done ? "Updates finished" : "Updating the app" },
    { icon: done ? <Loader2 size={14} className="up-spin" /> : <span className="up-dot" />, state: done ? "now" : "later", text: returnTo ? `Back to ${returnTo}` : "Back to where you were" },
  ];
  return (
    <div className="up-screen">
      <div className="up-card" role="status" aria-live="polite">
        <LogoMark size={40} />
        <div className={`up-line${done ? " done" : ""}`} aria-hidden><i /></div>
        <h1>{done ? "All done" : "Updating ABM"}</h1>
        <p className="up-sub">{done ? "Taking you back now…" : message || "Please wait a moment. This usually takes a few minutes."}</p>
        <ol className="up-steps">
          {steps.map((s) => (
            <li key={s.text} className={s.state}><span className="up-ic" aria-hidden>{s.icon}</span>{s.text}</li>
          ))}
        </ol>
        {!done && (
          <div className="up-foot">
            <span><Save size={13} aria-hidden /> Nothing is lost. Keep this tab open.</span>
            <span className="up-check">Checking again in {next}s · <button type="button" className="up-link">Check now</button></span>
          </div>
        )}
      </div>
    </div>
  );
}
