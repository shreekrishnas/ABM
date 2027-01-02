"use client";

// Where a person is in the Get started walkthrough, kept in this browser while it runs so it
// follows them from page to page. The menu, the pop-ups and the bar all read it from here.
import { useSyncExternalStore } from "react";
import type { GsKey } from "@/lib/gs-keys";
import { readTour, type TourFacts, type TourState } from "@/lib/tour";

const KEY = "abm-tour";
const EVENT = "abm:tour";

let lastRaw: string | null | undefined;
let lastTour: TourState | null = null;

function snapshot(): TourState | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch {}
  if (raw !== lastRaw) { lastRaw = raw; lastTour = readTour(raw); }
  return lastTour;
}

function subscribe(onChange: () => void) {
  const fromOtherTab = (e: StorageEvent) => { if (e.key === KEY || e.key === null) onChange(); };
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", fromOtherTab);
  return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener("storage", fromOtherTab); };
}

/** The walkthrough as it stands now, outside React (event handlers). */
export const getTour = (): TourState | null => snapshot();

/** The walkthrough in progress, or null. Null on the server and before the page has loaded. */
export function useTour(): TourState | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

export function setTour(t: TourState | null): void {
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

/** Move the walkthrough on (a new step, or a new stage of this one). */
export function moveTour(change: Partial<Pick<TourState, "at" | "stage">>): void {
  const cur = snapshot();
  if (cur) setTour({ ...cur, ...change });
}

export const endTour = (): void => setTour(null);

/** Start at a step: its route in the menu glows first. */
export function startTour(client: string, at: GsKey, facts: TourFacts): void {
  setTour({ v: 1, client, at, stage: "menu", ...facts });
}

/** This browser has seen the welcome (once per person, any account; the server keeps the lasting mark). */
export const welcomedHere = (client: string): boolean => {
  try { return localStorage.getItem("abm-welcomed") === "1" || localStorage.getItem(`abm-welcomed:${client}`) === "1"; } catch { return false; }
};
export const markWelcomedHere = (client: string): void => {
  try { localStorage.setItem("abm-welcomed", "1"); localStorage.setItem(`abm-welcomed:${client}`, "1"); } catch {}
};
