"use client";
// Home's interactive pieces (v7, ABM-v7-Full.html): the company flow (curve or stage breakdown),
// the 30-day activity bars, the period selects and the Ask Vega link. Every number comes from the
// server; nothing here is estimated or sampled.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Activity, ArrowRight, CircleCheck, Flag, ListFilter, MessageSquareReply } from "lucide-react";
import { VEGA_OPEN_EVENT } from "@/components/vega/panel";
import { FlowPanel, type FlowStep } from "./hm3";

/** Company flow: the curve of how many companies reached each step, or the stage breakdown. */
export function FlowCurve({ steps, worst }: { steps: FlowStep[]; worst: number }) {
  const [view, setView] = useState<"curve" | "bars">("curve");
  const [sel, setSel] = useState(Math.max(0, worst - 1));
  const n = steps.length;
  const max = Math.max(1, ...steps.map((s) => s.n));
  // The drawing is 100 units wide per step and 122 high; labels are HTML, so nothing stretches.
  const W = n * 100, H = 122, top = 11, bottom = 108;
  const pts = steps.map((s, i) => [50 + 100 * i, bottom - (s.n / max) * (bottom - top)] as [number, number]);
  const line = pts.length ? `M0 ${pts[0][1]} L50 ${pts[0][1]} ` + pts.slice(1).map(([x, y], i) => `C${x - 48} ${pts[i][1]} ${x - 52} ${y} ${x} ${y}`).join(" ") + ` L${W} ${pts[n - 1][1]}` : "";
  const cur = steps[sel], next = steps[sel + 1];
  const moved = cur && next && cur.n ? Math.round((next.n / cur.n) * 100) : null;
  const held = cur && next ? cur.n - next.n : 0;
  return (
    <section className="h7-flow" aria-labelledby="h7-flow-h">
      <div className="h7-between">
        <h2 id="h7-flow-h">Company flow</h2>
        <div className="h7-flex">
          <div className="h7-choice" role="group" aria-label="Chart">
            <button type="button" className={view === "curve" ? "on" : ""} aria-pressed={view === "curve"} onClick={() => setView("curve")} title="Show curve"><Activity size={16} aria-hidden /><span className="sr-only">Show curve</span></button>
            <button type="button" className={view === "bars" ? "on" : ""} aria-pressed={view === "bars"} onClick={() => setView("bars")} title="Show stage breakdown"><ListFilter size={16} aria-hidden /><span className="sr-only">Show stage breakdown</span></button>
          </div>
          <Link href="/accounts" className="h7-link">All companies <ArrowRight size={15} aria-hidden /></Link>
        </div>
      </div>
      <p className="h7-sub">{view === "curve" ? "Select a stage to see how many companies moved forward." : "Click a step to see the companies that stopped there, and why."}</p>
      {view === "bars" ? <FlowPanel steps={steps} worst={worst} /> : (
        <>
          <div className="h7-curve" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
              <defs><linearGradient id="h7-area" x2="0" y2="1"><stop className="a0" /><stop offset="1" className="a1" /></linearGradient></defs>
              <path d={`${line} V${H} H0Z`} fill="url(#h7-area)" />
              <path d={line} className="ln" vectorEffect="non-scaling-stroke" />
              {pts.map(([x, y], i) => <path key={`d${i}`} d={`M${x} ${y}V${H}`} className="dl" vectorEffect="non-scaling-stroke" />)}
            </svg>
            {pts.map(([, y], i) => <i key={`p${i}`} className={`h7-pt${i === sel ? " on" : ""}`} style={{ left: `${((i + 0.5) / n) * 100}%`, top: `calc(50px + ${(y / H) * 122}px)` }} aria-hidden />)}
            {steps.map((s, i) => (
              <button key={s.key} type="button" className={i === sel ? "on" : ""} aria-pressed={i === sel} onClick={() => setSel(i)}>
                <strong className="tnum">{s.n}</strong><span>{s.label}</span>
              </button>
            ))}
          </div>
          {cur && (
            <div className="h7-callout" aria-live="polite">
              <span className={`h7-icon${held ? "" : " c1"}`}>{held ? <Flag size={17} aria-hidden /> : <CircleCheck size={17} aria-hidden />}</span>
              <div>
                <b>{!next ? `${cur.n} reached ${cur.label.toLowerCase()}` : held ? `${held} stopped at ${cur.label.toLowerCase()}` : `All ${cur.n} moved on`}</b>
                <p>{!next ? "The end of the flow." : `${moved ?? 0}% moved to ${next.label.toLowerCase()}.${sel + 1 === worst ? " The biggest drop in the pipeline." : ""}`}</p>
              </div>
              <Link href={cur.href} className="h7-link">{held ? "See accounts" : "Companies"} <ArrowRight size={15} aria-hidden /></Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Thirty days in ten three-day groups: companies added (jade) and emails sent (copper). */
export function ActivityBars({ added, sent, from, to, pct }: { added: number[]; sent: number[]; from: string; to: string; pct: { a: number | null; s: number | null } }) {
  const vs = (p: number | null) => (p === null || p === 0 ? null : <em className={p > 0 ? "up" : "dn"} title="Against the 30 days before">{p > 0 ? "↑" : "↓"} {Math.abs(Math.round(p))}%</em>);
  const [show, setShow] = useState({ a: true, s: true });
  const group = (xs: number[]) => Array.from({ length: Math.ceil(xs.length / 3) }, (_, g) => xs.slice(g * 3, g * 3 + 3).reduce((x, y) => x + y, 0));
  const a = group(added), s = group(sent);
  const max = Math.max(1, ...(show.a ? a : [0]), ...(show.s ? s : [0]));
  const total = { a: added.reduce((x, y) => x + y, 0), s: sent.reduce((x, y) => x + y, 0) };
  const avg = total.s / Math.max(1, sent.length);
  const toggle = (k: "a" | "s") => setShow((p) => (p[k] && !p[k === "a" ? "s" : "a"] ? p : { ...p, [k]: !p[k] }));
  return (
    <>
      <div className="h7-legends">
        <button type="button" className={`h7-legend${show.a ? "" : " off"}`} aria-pressed={show.a} onClick={() => toggle("a")}><i />{total.a} compan{total.a === 1 ? "y" : "ies"} added{vs(pct.a)}</button>
        <button type="button" className={`h7-legend copper${show.s ? "" : " off"}`} aria-pressed={show.s} onClick={() => toggle("s")}><i />{total.s} email{total.s === 1 ? "" : "s"} sent{vs(pct.s)}</button>
      </div>
      <div className="h7-bars" role="img" aria-label={`Last 30 days: ${total.a} companies added, ${total.s} emails sent`}>
        {a.map((v, i) => (
          <div key={i} title={`${v} compan${v === 1 ? "y" : "ies"} · ${s[i]} email${s[i] === 1 ? "" : "s"}`}>
            <i style={{ height: `${show.a ? (v / max) * 100 : 0}%` }} />
            <i className="c" style={{ height: `${show.s ? (s[i] / max) * 100 : 0}%` }} />
          </div>
        ))}
      </div>
      <div className="h7-axis"><span>{from}</span><span>Three-day groups</span><span>{to}</span></div>
      <p className="h7-sub">Daily average · {avg < 10 ? avg.toFixed(1) : Math.round(avg)} email{avg === 1 ? "" : "s"}</p>
    </>
  );
}

/** A select that moves to another address (period and filter choices on Home). */
export function LinkSelect({ label, value, options }: { label: string; value: string; options: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  return (
    <label className="h7-select">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => { const o = options.find((x) => x.value === e.target.value); if (o) router.push(o.href, { scroll: false }); }}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** "Ask Vega" in the welcome band: opens the same Vega panel as Ctrl/Cmd + J. */
export function AskVega() {
  return <button type="button" className="h7-link" onClick={() => window.dispatchEvent(new Event(VEGA_OPEN_EVENT))}>Ask Vega <MessageSquareReply size={16} aria-hidden /></button>;
}
