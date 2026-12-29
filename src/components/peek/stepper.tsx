import { Check } from "lucide-react";
import { PROGRESS, STAGE_NAME, progressStage, type StageInput } from "@/lib/company-stage";

/** Where a company is in the whole flow: the nine stage names used on every screen. */
export const FLOW_STEPS = PROGRESS.map((s) => STAGE_NAME[s]);
export type FlowStep = string;

/** The step the company has reached (a side state such as Paused is shown as "stopped" on it). */
export function accountStep(a: StageInput): FlowStep {
  return STAGE_NAME[progressStage(a)];
}

export function PipelineStepper({ current, stopped }: { current: FlowStep; stopped?: string | null }) {
  const at = FLOW_STEPS.indexOf(current);
  return (
    <ol className="flow-stepper" aria-label={`Progress: ${current}${stopped ? `, stopped (${stopped})` : ""}`}>
      {FLOW_STEPS.map((s, i) => (
        <li key={s} className={i < at ? "done" : i === at ? (stopped ? "stopped" : "now") : ""} title={i === at && stopped ? stopped : s}>
          <span className="dot">{i < at ? <Check size={10} strokeWidth={3} /> : null}</span>
          <span className="lbl">{s}</span>
        </li>
      ))}
    </ol>
  );
}
