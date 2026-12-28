import type { ReactNode } from "react";
import { EvidenceStatus } from "./evidence-status";

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

/** Status always carries text; colour only reinforces it. */
export function Badge({ tone = "neutral", icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return <span className={`k-badge ${tone}`}>{icon}{children}</span>;
}

/** How sure we are of a fact: now the one EvidenceStatus mark (kept under this name for existing uses). */
export function ConfidenceTag({ status }: { status: string }) {
  return <EvidenceStatus status={status} />;
}
