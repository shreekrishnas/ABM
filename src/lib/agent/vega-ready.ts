// Whether Vega can answer questions right now, and the plain words the chat shows around that:
// the line in place of the example questions when it can't, the message after a failed answer,
// and the counting line while an answer is on its way. Pure, so it can be tested.

export type VegaReadiness = { ready: true; message: null } | { ready: false; reason: "paused" | "no_key"; message: string };

export const THIS_WEEK_STILL_WORKS = "This week still works: it's counted from the records and is free.";

export function vegaReadiness({ hasKey, paused }: { hasKey: boolean; paused: boolean }): VegaReadiness {
  if (paused) return { ready: false, reason: "paused", message: "AI is paused, so Vega can't answer questions right now." };
  if (!hasKey) return { ready: false, reason: "no_key", message: "AI isn't set up, so Vega can't answer questions right now." };
  return { ready: true, message: null };
}

export const RETRY_TEXT = "Vega couldn't answer right now. Your question is saved; try again.";

/** An error thrown while answering, in words. `retry`: whether trying again could help. */
export function vegaFailure(message: string): { text: string; retry: boolean; aiOff: boolean } {
  if (/AI (features are|is) (not available|paused)|paused by a Super Admin|OPENROUTER_API_KEY|Vega is not available|credit|402|insufficient|quota/i.test(message)) {
    return { text: "Vega is not available right now.", retry: false, aiOff: true };
  }
  return { text: RETRY_TEXT, retry: true, aiOff: false };
}

/** The line shown while an answer is on its way. Answers usually take about 20 seconds. */
export function waitWords(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 40) return `Still looking… ${s} s · taking longer than usual`;
  return `Looking it up… ${s} s · usually about 20 seconds`;
}
