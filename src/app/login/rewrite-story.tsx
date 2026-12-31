"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// The sign-in page's story: one outreach line rewritten in three steps, from a cold ask to a
// question worth answering. Illustrative copy only, no real records. Plays once, then rests on the
// last step; Pause, Replay and the step bars let a visitor take it at their own pace.

const STEPS: { kicker: string; line: string; mark: string; caption: string }[] = [
  { kicker: "A first draft", line: "Could we", mark: "book a demo?", caption: "A standard request gives the reader little reason to reply." },
  { kicker: "Add context", line: "I saw you\u2019re", mark: "expanding.", caption: "The announcement gives you a reason to write. What changes for their team?" },
  { kicker: "Start a conversation", line: "How will you", mark: "vet suppliers?", caption: "\u201CAnita, will each new plant run its own checks, or will your team handle all three?\u201D" },
];
const PER_STEP = 5000;
const LABELS = ["First phrase", "Second phrase", "Third phrase"];

export function RewriteStory() {
  const root = useRef<HTMLDivElement>(null);
  const phase = useRef(0);
  const frame = useRef(0);
  const stamp = useRef(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [quiet, setQuiet] = useState(false);

  // Underline and step bars follow the clock directly, without a render per frame.
  const paint = useCallback((still: boolean) => {
    const el = root.current;
    if (!el) return;
    const p = phase.current;
    const n = Math.min(2, Math.floor(p));
    el.style.setProperty("--line", String(still ? 1 : Math.min(1, Math.max(0, (p - n - 0.1) * 4))));
    el.querySelectorAll<HTMLElement>(".lr-steps button").forEach((b, k) => b.style.setProperty("--fill", String(still ? +(k <= n) : Math.min(1, Math.max(0, p - k)))));
  }, []);

  const stop = useCallback(() => { cancelAnimationFrame(frame.current); stamp.current = 0; setPlaying(false); }, []);

  const play = useCallback(() => {
    cancelAnimationFrame(frame.current);
    stamp.current = 0;
    setPlaying(true);
    const tick = (now: number) => {
      if (stamp.current) phase.current = Math.min(3, phase.current + Math.min(100, now - stamp.current) / PER_STEP);
      stamp.current = now;
      setStep(Math.min(2, Math.floor(phase.current)));
      paint(false);
      if (phase.current >= 3) { setPlaying(false); return; }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [paint]);

  const replay = useCallback(() => { phase.current = 0; setStep(0); paint(false); play(); }, [paint, play]);

  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setQuiet(reduce);
    if (reduce) paint(true);
    else play();
    return () => cancelAnimationFrame(frame.current);
  }, [paint, play]);

  const jump = (k: number) => { stop(); phase.current = k + 0.5; setStep(k); paint(true); };
  const s = STEPS[step];
  const done = phase.current >= 3;

  return (
    <div ref={root} className={`lr-stage${playing ? " playing" : ""}`}>
      <div className="lr-scene">
        <div key={`k${step}`} className="lr-kicker">{s.kicker}</div>
        <h1 key={`t${step}`} className="lr-title"><span>{s.line}</span> <em>{s.mark}</em></h1>
        <p key={`c${step}`} className="lr-caption">{s.caption}</p>
      </div>
      <div className="lr-motion">
        <div className="lr-steps">
          {LABELS.map((label, k) => <button key={label} type="button" aria-label={label} aria-pressed={k === step} onClick={() => jump(k)} />)}
        </div>
        {!quiet && !done && <button type="button" onClick={() => (playing ? stop() : play())}>{playing ? "Pause" : "Play"}</button>}
        {!quiet && <button type="button" onClick={replay}>Replay</button>}
      </div>
    </div>
  );
}
