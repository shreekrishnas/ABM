"use client";

// The welcome pop-up on Home: opened once per person per account (someone new there), it lists
// the four steps, says where the first one lives in the menu, and "Show me" starts the walkthrough.
import { startTransition, useEffect, useRef, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { V7Dialog } from "@/components/v7-dialog";
import { markGetStartedWelcomedAction } from "@/app/me/actions";
import { GS_KEYS } from "@/lib/gs-keys";
import { STOPS, menuPath, welcomeCopy, type TourFacts } from "@/lib/tour";
import { TourPath } from "./tour";
import { getTour, markWelcomedHere, startTour, welcomedHere } from "./store";

export function TourWelcome({ clientId, facts }: { clientId: string; facts: TourFacts }) {
  const [open, setOpen] = useState(false);
  // The menu route as the menu shows it: the wide menu (and the phone menu) say Prospecting, the narrow one Discover.
  const [wide, setWide] = useState(true);
  const handled = useRef(false);
  const copy = welcomeCopy(facts);
  useEffect(() => {
    // Decided in the browser: not already seen here, and no walkthrough already under way.
    if (welcomedHere(clientId) || getTour()) return;
    setWide(document.documentElement.dataset.nav === "wide" || window.matchMedia("(max-width: 850px)").matches);
    setOpen(true);
  }, [clientId]);

  const finish = (go: boolean) => {
    if (handled.current) return;
    handled.current = true;
    markWelcomedHere(clientId);
    setOpen(false);
    startTransition(async () => { await markGetStartedWelcomedAction(clientId).catch(() => undefined); });
    if (go) startTour(clientId, copy.start, facts);
  };

  const done = GS_KEYS.filter((k) => facts.done[k]).length;
  return (
    <V7Dialog open={open} onClose={() => finish(false)} title={copy.title} className="tour-pop tour-welcome">
      <p className="tour-kick">Get started · {done} of {GS_KEYS.length} done</p>
      <p className="tour-p">{copy.lead}</p>
      <ol className="tour-steps">
        {GS_KEYS.map((k) => (
          <li key={k} className={facts.done[k] ? "done" : undefined}>
            <span className="tour-n" aria-hidden>{facts.done[k] ? <Check size={13} strokeWidth={2.6} /> : STOPS[k].n}</span>
            {STOPS[k].title}
            {facts.done[k] && <span className="sr-only"> (done)</span>}
          </li>
        ))}
      </ol>
      <p className="tour-p">{copy.first}</p>
      <p className="tour-where"><span>Where it is</span><TourPath crumbs={menuPath(copy.start, wide)} /></p>
      <div className="tour-acts">
        <button type="button" className="btn btn-primary" data-autofocus onClick={() => finish(true)}>Show me <ArrowRight size={15} aria-hidden /></button>
        <button type="button" className="btn btn-secondary" onClick={() => finish(false)}>Not now</button>
      </div>
    </V7Dialog>
  );
}
