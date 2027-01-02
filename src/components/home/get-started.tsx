"use client";

// "Get started" on Home: the same four steps for everyone in an account. Each step offers its
// real actions, "Help me navigate" (the walkthrough: the menu route to its page glows, then a
// pop-up on the page explains it) and "Skip this". Steps the account has already done are
// ticked, with what's there and how to change or add to it, so someone joining a set-up account
// never repeats the setup. Someone new here gets the welcome pop-up once.
import Link from "next/link";
import { useTransition } from "react";
import { Check, Compass, X } from "lucide-react";
import { hideGetStartedAction, skipGetStartedStepAction } from "@/app/me/actions";
import type { GsStep } from "@/lib/get-started";
import type { TourFacts } from "@/lib/tour";
import { startTour } from "@/components/tour/store";
import { TourWelcome } from "@/components/tour/welcome";

export function GetStarted({ clientId, clientName, steps, left, allDone, isNew, notice, settingsHref, counts, welcome }: {
  clientId: string; clientName: string; steps: GsStep[]; left: number; allDone: boolean; isNew: boolean; notice: string[]; settingsHref: string | null;
  counts: { companies: number; researched: number; approved: number; waiting: number };
  /** Open the welcome pop-up (someone new here who hasn't seen it). */
  welcome: boolean;
}) {
  const [busy, start] = useTransition();
  const facts: TourFacts = { name: clientName, done: { brain: false, companies: false, research: false, email: false }, ...counts };
  for (const s of steps) facts.done[s.key] = s.done;
  const hide = () => start(() => hideGetStartedAction(clientId));
  const doneCount = steps.filter((s) => s.done || s.skipped).length;
  const title = allDone || (isNew && steps.some((s) => s.done)) ? <>Welcome to <em>{clientName}</em></> : <>Set up <em>{clientName}</em></>;
  const sub = allDone
    ? "Everything is set up. Here is what is already in place, and where to change or add to it."
    : left === 0
      ? "You have been through every step."
      : `${left} of ${steps.length} step${left === 1 ? "" : "s"} left. Each one unlocks the next.`;
  return (
    <section className="gs7" aria-labelledby="gs7-title" id="get-started">
      <header className="gs7-head">
        <div>
          <p className="gs7-kick">Get started · {doneCount} of {steps.length} done</p>
          <h2 id="gs7-title">{title}</h2>
          <p className="gs7-sub">{sub}</p>
        </div>
        <button type="button" className="gs7-ignore" onClick={hide} disabled={busy}><X size={14} aria-hidden /> Ignore all of this</button>
      </header>

      {notice.length > 0 && (
        <div className="gs7-notice" role="note">
          <b>Before research can run, a Super Admin needs to:</b>
          <ul>{notice.map((n) => <li key={n}>{n}</li>)}</ul>
          {settingsHref && <Link href={settingsHref} className="gs7-link">Open account settings</Link>}
        </div>
      )}

      <ol className="gs7-steps">
        {steps.map((s) => {
          const ticked = s.done || s.skipped;
          return (
            <li key={s.key} className={s.done ? "done" : s.skipped ? "skipped" : undefined} data-step={s.key}>
              <span className="gs7-n" aria-hidden>{ticked ? <Check size={15} strokeWidth={2.6} /> : s.n}</span>
              <div className="gs7-body">
                <h3>{s.title}{s.done ? <span className="gs7-tag ok">Done</span> : s.skipped ? <span className="gs7-tag">Skipped</span> : null}</h3>
                <p>{s.text}</p>
                <div className="gs7-acts">
                  {s.actions.map((a, i) => (
                    <Link key={a.label} href={a.href} className={`gs7-pill${i === 0 && !ticked ? " main" : ""}`}>{a.label}</Link>
                  ))}
                  <button type="button" className="gs7-link" onClick={() => startTour(clientId, s.key, facts)}><Compass size={14} aria-hidden /> Help me navigate</button>
                  {!ticked && <button type="button" className="gs7-skip" disabled={busy} onClick={() => start(() => skipGetStartedStepAction(clientId, s.key))}>Skip this</button>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {welcome && <TourWelcome clientId={clientId} facts={facts} />}

      {(allDone || left === 0) && (
        <footer className="gs7-foot">
          <a href="#dashboard" className="btn btn-primary gs7-go" onClick={hide}>See your dashboard</a>
        </footer>
      )}
    </section>
  );
}
