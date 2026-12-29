import Link from "next/link";
import type { JourneyStage } from "@prisma/client";
import { STAGE_INFO } from "@/lib/journey/stages";
import { Avatar, ago } from "@/components/ui";

/** Lanes a person moves through. Several detailed stages share a lane so the board stays readable. */
export const LANES: { id: string; title: string; hint: string; stages: JourneyStage[]; color: string }[] = [
  { id: "new", title: "To contact", hint: "Send the request", stages: ["not_contacted"], color: "var(--muted)" },
  { id: "invited", title: "Invited", hint: "Waiting, then follow up", stages: ["connection_sent", "connection_accepted"], color: "var(--chart-6)" },
  { id: "talking", title: "Talking", hint: "Answer them", stages: ["follow_up_sent", "replied_neutral", "details_requested", "details_shared", "interested", "nurture", "referred"], color: "var(--info)" },
  { id: "meeting", title: "Meeting", hint: "Run it", stages: ["call_scheduled", "demo_scheduled", "opportunity"], color: "var(--rose)" },
  { id: "closed", title: "Closed", hint: "Won, lost or not now", stages: ["not_interested", "disqualified", "closed_won", "closed_lost"], color: "var(--muted)" },
];

/** Columns from before the board had five: old links open the column those people are in now. */
const OLD_LANE: Record<string, string> = { connected: "invited", interested: "talking", won: "meeting", parked: "closed" };
export const laneById = (id: string | undefined) => (id ? LANES.find((l) => l.id === (OLD_LANE[id] ?? id)) : undefined);

export interface BoardCard { journeyId: string; contactId: string; name: string; title: string | null; company: string; sender: string; stage: JourneyStage; followUps: number; last: Date | null; /** The next step, when it is due now. */ due: string | null }

/** Cards shown per lane; the rest are one click away in the list. */
const PER_LANE = 8;

export function JourneyBoard({ cards, keep = "/people?view=list" }: { cards: BoardCard[]; /** The list address with the current filters, for "Show all". */ keep?: string }) {
  const listFor = (lane: string) => `${keep}${keep.includes("?") ? "&" : "?"}lane=${lane}`;
  return (
    <div className="jb" role="region" aria-label="Journey board">
      {LANES.map((lane) => {
        // Whoever needs a step now comes first, then the most recent.
        const items = cards.filter((c) => lane.stages.includes(c.stage)).sort((a, b) => Number(Boolean(b.due)) - Number(Boolean(a.due)) || (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0));
        const due = items.filter((c) => c.due).length;
        // Empty lanes and Parked collapse to a thin sliver with their count, so the whole journey fits the width.
        if (items.length === 0) return <section key={lane.id} className="jb-empty" aria-label={`${lane.title}: nobody`} title={`${lane.title}: nobody here yet`}><span>{lane.title}</span><b className="tnum">0</b></section>;
        if (lane.id === "closed") return <Link key={lane.id} href={listFor(lane.id)} className="jb-empty jb-closed" aria-label={`${lane.title}: ${items.length}. Open as a list`} title={`${lane.title} (${lane.hint.toLowerCase()}): ${items.length}. Open as a list`}><span>{lane.title}</span><b className="tnum">{items.length}</b></Link>;
        return (
          <section key={lane.id} className="jb-lane" style={{ ["--lane" as string]: lane.color }} aria-label={lane.title}>
            <header className="jb-head">
              <span className="jb-title">{lane.title}</span>
              <span className="jb-count">{due > 0 && <span className="jb-due-n" title={`${due} need a step now`}>{due} due</span>}<span className="tnum">{items.length}</span></span>
              <small>{lane.hint}</small>
            </header>
            <div className="jb-cards">
              {items.slice(0, PER_LANE).map((c) => (
                <Link key={c.journeyId} href={`/people/${c.contactId}`} className="jb-card">
                  <span className="jb-who">
                    <Avatar name={c.name} id={c.contactId} size={24} round />
                    <span className="min-w-0"><b>{c.name}</b><small>{c.company}</small></span>
                  </span>
                  <span className="jb-meta">
                    {lane.stages.length > 1 && <span className="chip" style={{ ["--c" as string]: STAGE_INFO[c.stage].color }}>{STAGE_INFO[c.stage].label}{c.stage === "follow_up_sent" && c.followUps ? ` ${c.followUps}` : ""}</span>}
                    <small>{c.sender} · {ago(c.last)}</small>
                  </span>
                  {c.due && <span className="jb-due">{c.due}</span>}
                </Link>
              ))}
              {items.length > PER_LANE && <Link href={listFor(lane.id)} className="jb-all">Show all {items.length}</Link>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
