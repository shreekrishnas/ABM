import { after } from "next/server";
import { authorize, json } from "@/lib/api";
import { logStage, runIdFrom } from "@/lib/pipeline/handoff";
import { drainOnce, keepWorkingMs, queueStatus, requeueCutOffRuns, shouldContinue, startDrain } from "@/lib/queue/drain";

// Background queue. POST starts (or continues) the drain chain: it answers 202 right away (only
// quick counts before answering, so the caller never times out waiting), then after responding
// puts back companies whose run was cut off, works slices for up to two minutes, and calls itself
// again while work is left. GET reports the queue. Same auth as the scheduler.

// One company can take a few minutes of live research; a 60s limit cut runs off mid-company.
export const maxDuration = 300;

const allowed = (req: Request) => authorize(req, { alsoAccept: [process.env.CRON_SECRET?.trim() || undefined] });

export async function GET(req: Request) {
  return allowed(req) ?? json(await queueStatus());
}

export async function POST(req: Request) {
  const denied = allowed(req);
  if (denied) return denied;
  try {
    const status = await queueStatus();
    // Nothing queued and nothing running (a cut-off run counts: it is put back in the queue below).
    if (status.queued === 0 && status.running === 0) return json({ status: "idle", queued: 0 });
    if (status.working) return json({ status: "busy", queued: status.queued });
    const origin = new URL(req.url).origin;
    const runId = req.headers.get("x-abm-run-id") ? runIdFrom(req) : undefined;
    after(async () => {
      await requeueCutOffRuns();
      // Work slices back to back while this request has time, then hand off. The hosting platform
      // refuses the app's fifth call to itself in a row, so one company per call stopped the queue
      // after four companies; several per call keeps it going much longer.
      const started = Date.now();
      let r = await drainOnce({ runId });
      while (shouldContinue(r) && Date.now() - started < keepWorkingMs()) r = await drainOnce({ runId });
      if (!shouldContinue(r)) return;
      const h = await startDrain(origin, runId);
      // A refused hand-off used to stop the queue without a trace. Say why; the next page anyone
      // opens restarts it (see watchQueue).
      if (!h.ok) logStage({ step: "queue", state: "handoff_refused", outcome: h.outcome, status: h.status, remaining: r.remaining, ...(h.detail ? { detail: h.detail.slice(0, 160) } : {}) });
    });
    return json({ status: "started", queued: status.queued }, 202);
  } catch (e) {
    // Say why, so the caller records a reason instead of "not started".
    return json({ error: "queue_failed", message: e instanceof Error ? e.message.slice(0, 200) : String(e) }, 500);
  }
}
