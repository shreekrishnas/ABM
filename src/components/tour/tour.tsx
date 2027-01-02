"use client";

// The Get started walkthrough on screen: the tag beside whatever glows in the menu, the pop-up on
// each step's page, the bar shown while someone works on a page, and the last pop-up. The menu
// itself marks the glowing item (Shell); this draws everything around it.
import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronRight, X } from "lucide-react";
import { V7Dialog } from "@/components/v7-dialog";
import { SECTIONS } from "@/lib/nav";
import { STOPS, endCopy, nextStop, pageCopy, type TourCrumb, type TourState } from "@/lib/tour";
import { endTour, getTour, moveTour } from "./store";

const iconFor = (c: TourCrumb) => {
  if (c.section) return SECTIONS.find((s) => s.key === c.section)?.icon;
  for (const s of SECTIONS) {
    const p = s.items.find((i) => i.href === c.href);
    if (p) return p.icon;
  }
  return undefined;
};

/** A menu route drawn as the menu shows it: "Admin › Account Brain", with the menu's icons. */
export function TourPath({ crumbs }: { crumbs: TourCrumb[] }) {
  return (
    <span className="tour-path">
      {crumbs.map((c, i) => {
        const Icon = iconFor(c);
        return (
          <span key={c.label} className="tour-crumb-w">
            {i > 0 && <><ChevronRight size={14} className="tour-sep" aria-hidden /><span className="sr-only">, then </span></>}
            <span className="tour-crumb">{Icon && <Icon size={15} strokeWidth={1.7} aria-hidden />}{c.label}</span>
          </span>
        );
      })}
    </span>
  );
}

/** The step to go on to from here: the next one's menu route, or the last pop-up. */
const goOn = (t: TourState) => {
  const nxt = nextStop(t.at);
  moveTour(nxt ? { at: nxt, stage: "menu" } : { stage: "end" });
};

/**
 * Everything the walkthrough draws around the menu. `watch` changes whenever what glows could have
 * moved (a new step, the phone menu opening, the menu widening, another page), so the tag follows.
 */
export function TourLayer({ tour, path, sheet, drawerOpen, watch }: { tour: TourState | null; path: string; sheet: string | null; drawerOpen: boolean; watch: string }) {
  // Arriving on the step's page opens its pop-up; leaving the page with the pop-up open pauses.
  useEffect(() => {
    if (!tour) return;
    const onPage = path === STOPS[tour.at].href;
    if (tour.stage === "menu" && onPage) moveTour({ stage: "page" });
    else if (tour.stage === "page" && !onPage) moveTour({ stage: "paused" });
  }, [tour, path]);

  // Escape ends it while the menu glows. Not while a pop-up or the phone menu is open: Escape closes those.
  const stage = tour?.stage;
  useEffect(() => {
    if (stage !== "menu") return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !drawerOpen && !document.querySelector("dialog[open]")) endTour();
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [stage, drawerOpen]);

  if (!tour) return null;
  return (
    <>
      {tour.stage === "menu" && !sheet && <TourTag watch={watch} />}
      <PagePop tour={tour} path={path} />
      {tour.stage === "paused" && <TourBar tour={tour} />}
      <EndPop tour={tour} />
    </>
  );
}

/** The glowing element to point at: visible, on screen, and not inside a pop-up (those carry their own "Open this"). */
function pickGlow(): HTMLElement | null {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(".tour-glow"))) {
    if (el.closest("dialog")) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= 0 || r.left >= window.innerWidth) continue;
    return el;
  }
  return null;
}

type TagPos = { top: number; left: number; side: "right" | "below"; arrow: number; text: string };

/** A small dark tag beside what glows ("The Account Brain is in here"), with a way to end the walkthrough. */
function TourTag({ watch }: { watch: string }) {
  const [pos, setPos] = useState<TagPos | null>(null);
  useEffect(() => {
    let raf = 0;
    let last = "";
    // The phone menu slides in: keep placing for a moment while it moves.
    const until = performance.now() + 900;
    const place = () => {
      const el = pickGlow();
      let next: TagPos | null = null;
      if (el) {
        const r = el.getBoundingClientRect();
        const text = el.dataset.tourTag ?? "";
        const w = Math.min(260, window.innerWidth - 24);
        if (r.right + 14 + w <= window.innerWidth) {
          next = { top: Math.round(r.top + r.height / 2), left: Math.round(r.right + 14), side: "right", arrow: 0, text };
        } else {
          const left = Math.round(Math.max(12, Math.min(r.left, window.innerWidth - w - 12)));
          next = { top: Math.round(r.bottom + 12), left, side: "below", arrow: Math.round(Math.max(14, Math.min(r.left + r.width / 2 - left, w - 14))), text };
        }
      }
      const key = JSON.stringify(next);
      if (key !== last) { last = key; setPos(next); }
    };
    const loop = () => { place(); if (performance.now() < until) raf = requestAnimationFrame(loop); };
    loop();
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
    };
  }, [watch]);
  if (!pos) return null;
  return createPortal(
    <div className={`tour-tag ${pos.side}`} style={{ top: pos.top, left: pos.left, ["--tour-arrow" as string]: `${pos.arrow}px` }} role="status">
      <span>{pos.text}</span>
      <button type="button" className="tour-tag-x" onClick={endTour} aria-label="End tour" title="End tour"><X size={13} strokeWidth={2} aria-hidden /></button>
    </div>,
    document.body,
  );
}

/** The pop-up on a step's page: what it is, what to do, and the way on. Closing it ends the walkthrough. */
function PagePop({ tour, path }: { tour: TourState; path: string }) {
  const stop = STOPS[tour.at];
  const open = tour.stage === "page" && path === stop.href;
  const copy = pageCopy(tour.at, tour);
  const done = tour.done[tour.at];
  const at = tour.at;
  const stay = () => moveTour({ stage: "paused" });
  const next = () => goOn(tour);
  // The pop-up also reports a close when it closes because the walkthrough moved on: end only if it hasn't.
  const closed = () => { const t = getTour(); if (t && t.at === at && t.stage === "page") endTour(); };
  const nextBtn = <button type="button" className={`btn ${done ? "btn-primary" : "btn-secondary"}`} data-autofocus={done || undefined} onClick={next}>{copy.next}{copy.next !== "Finish" && <ArrowRight size={15} aria-hidden />}</button>;
  const stayBtn = <button type="button" className={`btn ${done ? "btn-secondary" : "btn-primary"}`} data-autofocus={!done || undefined} onClick={stay}>{copy.stay}</button>;
  return (
    <V7Dialog open={open} onClose={closed} title={copy.title} className="tour-pop">
      <p className="tour-kick">Get started · Step {stop.n} of 4</p>
      {copy.paras.map((p) => <p key={p} className="tour-p">{p}</p>)}
      <div className="tour-acts">{done ? <>{nextBtn}{stayBtn}</> : <>{stayBtn}{nextBtn}</>}</div>
    </V7Dialog>
  );
}

/** While someone works on a page: where they are in the walkthrough, and the way on. */
function TourBar({ tour }: { tour: TourState }) {
  const stop = STOPS[tour.at];
  const nxt = nextStop(tour.at);
  return (
    <div className="tour-bar" role="region" aria-label="Get started walkthrough">
      <span className="tour-bar-t"><b>Get started</b> · Step {stop.n} of 4 · {stop.title}</span>
      <button type="button" className="tour-bar-go" onClick={() => goOn(tour)}>{nxt ? `Next: ${STOPS[nxt].title}` : "Finish"} <ArrowRight size={14} aria-hidden /></button>
      <button type="button" className="tour-bar-x" onClick={endTour}>End tour</button>
    </div>
  );
}

/** The last pop-up. */
function EndPop({ tour }: { tour: TourState }) {
  const c = endCopy(tour);
  const closed = () => { if (getTour()?.stage === "end") endTour(); };
  return (
    <V7Dialog open={tour.stage === "end"} onClose={closed} title={c.title} className="tour-pop">
      <p className="tour-kick">Get started</p>
      <p className="tour-p">{c.text}</p>
      <div className="tour-acts">
        <Link href="/?gs=open#get-started" className="btn btn-primary" data-autofocus onClick={endTour}>Back to Get started</Link>
        <button type="button" className="btn btn-secondary" onClick={endTour}>Close</button>
      </div>
    </V7Dialog>
  );
}
