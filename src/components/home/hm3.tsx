"use client";
// Home's interactive pieces (redesign 2026-12, spec: docs/design/home-and-navigation.md):
// the KPI sparkline, the company flow with "stuck here and why", and the 30-day activity chart.
// Shapes are drawn in a stretchable SVG; every label is HTML, so nothing distorts at any width.

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { plural } from "@/lib/plain-text";

/** Smooth path through points already in 0..W / 0..H space (monotone, so it never overshoots). */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return "";
  const n = pts.length, dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1); }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${pts[i][0] + h},${pts[i][1] + t[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - t[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

/** A small 14-day trend line; hover shows the day's value. */
export function Spark({ points, tone = "jade", label }: { points: number[]; tone?: "jade" | "rose" | "lilac"; label: string }) {
  const [i, setI] = useState<number | null>(null);
  const W = 100, H = 36, max = Math.max(1, ...points);
  const pts = points.map((v, k) => [(k / Math.max(1, points.length - 1)) * W, H - 3 - (v / max) * (H - 8)] as [number, number]);
  const d = smooth(pts);
  const days = points.length - 1 - (i ?? 0);
  return (
    <span className={`hm3-spark ${tone}`} onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setI(Math.round(((e.clientX - r.left) / r.width) * (points.length - 1))); }} onMouseLeave={() => setI(null)} aria-label={`${label}: last 14 days`} role="img">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <path d={`${d} L${W},${H} L0,${H} Z`} className="a" />
        <path d={d} className="l" vectorEffect="non-scaling-stroke" />
      </svg>
      {i !== null && <span className="hm3-tip" style={{ left: `${(i / Math.max(1, points.length - 1)) * 100}%` }}><b>{points[i]}</b> {days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`}</span>}
    </span>
  );
}

export type FlowStep = { key: string; label: string; n: number; href: string; stopped: number; stuck: { name: string; reason: string; href: string }[] };

/** The company flow as one funnel. Click a step to see the companies that stopped there, and why. */
export function FlowPanel({ steps, worst }: { steps: FlowStep[]; worst: number }) {
  const [sel, setSel] = useState(Math.max(0, worst - 1));
  const max = Math.max(1, steps[0]?.n ?? 1);
  const w = (n: number) => Math.max(4, (n / max) * 100);
  const cur = steps[sel], next = steps[sel + 1];
  return (
    <>
      <div className="hm3-flow" role="list">
        {steps.map((s, i) => {
          const prev = steps[i - 1];
          const rate = prev?.n ? Math.round((s.n / prev.n) * 100) : null;
          const isWorst = i === worst;
          const pick = i < steps.length - 1 ? () => setSel(i) : undefined;
          return (
            <div key={s.key} role="listitem">
              {i > 0 && (
                <svg className={`hm3-rib${isWorst ? " bad" : ""}`} viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden>
                  <polygon points={`${50 - w(prev!.n) / 2},0 ${50 + w(prev!.n) / 2},0 ${50 + w(s.n) / 2},10 ${50 - w(s.n) / 2},10`} />
                </svg>
              )}
              <button type="button" className={`hm3-fr${sel === i ? " on" : ""}`} onClick={pick} disabled={!pick} aria-pressed={pick ? sel === i : undefined}>
                <span className="hm3-fl">{s.label}</span>
                <span className="hm3-fb"><i style={{ width: `${w(s.n)}%`, background: isWorst ? "var(--rose)" : `color-mix(in srgb, var(--jade) ${22 + (i / Math.max(1, steps.length - 1)) * 78}%, var(--sage))` }} className={i / Math.max(1, steps.length - 1) > 0.45 || isWorst ? "dk" : ""}><span className="tnum">{s.n}</span></i></span>
                <span className="hm3-fs">
                  {i < steps.length - 1 ? <><b className={i + 1 === worst ? "bad" : ""}>{s.stopped ? <>−{s.stopped}<span className="w"> stopped here</span></> : <>0<span className="w"> stopped</span></>}</b>{steps[i + 1] && s.n ? <small>{Math.round((steps[i + 1].n / s.n) * 100)}% moved on{i + 1 === worst ? " · biggest drop" : ""}</small> : null}</> : <b className="ok">{rate !== null ? `${rate}% of ${steps[i - 1]?.label.toLowerCase()}` : "End of the flow"}</b>}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      {cur && next && (
        <div className="hm3-stuck">
          <div className="hm3-stuck-h">
            <span className={`hm3-chip ${sel + 1 === worst ? "r" : "j"}`}>{cur.stopped} stuck</span>
            <span><b>{cur.label}</b>, not yet {next.label.toLowerCase()}</span>
            <Link href={cur.href} className="hm3-link">See all {cur.stopped} <ArrowRight size={13} aria-hidden /></Link>
          </div>
          {cur.stuck.length ? (
            <ul>
              {cur.stuck.map((c, k) => (
                <li key={k}><Link href={c.href} scroll={false}><span className="hm3-av sm" aria-hidden>{c.name.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span><b>{c.name}</b><span className="hm3-why">{c.reason}</span></Link></li>
              ))}
            </ul>
          ) : <p className="hm3-empty">No company is stuck at this step.</p>}
        </div>
      )}
    </>
  );
}

/** Thirty days of companies added (bars) and emails sent (7-day trend line), each switchable. */
export function ActivityChart({ labels, added, sent, totals }: { labels: string[]; added: number[]; sent: number[]; totals: { added: number; sent: number; addedPct: number | null; sentPct: number | null } }) {
  const [show, setShow] = useState({ a: true, s: true });
  const [hi, setHi] = useState<number | null>(null);
  const n = labels.length;
  const trend = sent.map((_, i) => { const w = sent.slice(Math.max(0, i - 3), i + 4); return w.reduce((x, y) => x + y, 0) / w.length; });
  const avg = sent.reduce((x, y) => x + y, 0) / Math.max(1, n);
  const top = niceMax(Math.max(1, ...(show.a ? added : [0]), ...(show.s ? sent : [0])) * 1.1);
  const W = 100, H = 100, x = (i: number) => ((i + 0.5) / n) * W, y = (v: number) => H - (v / top) * H;
  const toggle = (k: "a" | "s") => setShow((p) => (p[k] && !p[k === "a" ? "s" : "a"] ? p : { ...p, [k]: !p[k] }));
  const pct = (p: number | null) => (p === null ? "new" : p === 0 ? "no change" : `${p > 0 ? "↑" : "↓"} ${Math.abs(Math.round(p))}%`);
  return (
    <>
      <div className="hm3-stats">
        <button type="button" className="hm3-stat" aria-pressed={show.a} onClick={() => toggle("a")}><small><i className="a" />Companies added</small><b className="tnum">{totals.added}</b><em><span className={totals.addedPct && totals.addedPct > 0 ? "up" : ""}>{pct(totals.addedPct)}</span> vs the 30 days before</em></button>
        <button type="button" className="hm3-stat" aria-pressed={show.s} onClick={() => toggle("s")}><small><i className="s" />Emails sent</small><b className="tnum">{totals.sent}</b><em><span className={totals.sentPct && totals.sentPct > 0 ? "up" : ""}>{pct(totals.sentPct)}</span> · about {Math.round(avg)} a day</em></button>
      </div>
      <div className="hm3-act" onMouseLeave={() => setHi(null)} onMouseMove={(e) => { const r = e.currentTarget.querySelector("svg")!.getBoundingClientRect(); const i = Math.floor(((e.clientX - r.left) / r.width) * n); setHi(i >= 0 && i < n ? i : null); }}>
        <div className="hm3-yax" aria-hidden>{[1, 0.75, 0.5, 0.25, 0].map((f) => <span key={f} style={{ top: `${(1 - f) * 100}%` }}>{Math.round(top * f)}</span>)}</div>
        <div className="hm3-plot">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Last 30 days: ${plural(totals.added, "company")} added, ${plural(totals.sent, "email")} sent`}>
            {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - f * H} y2={H - f * H} className="g" vectorEffect="non-scaling-stroke" />)}
            {hi !== null && <rect x={(hi / n) * W} y="0" width={W / n} height={H} className="hv" />}
            {show.a && added.map((v, i) => v ? <rect key={i} x={x(i) - (W / n) * 0.22} y={y(v)} width={(W / n) * 0.44} height={H - y(v)} className="bar" /> : null)}
            {show.s && <>
              <path d={`${smooth(trend.map((v, i) => [x(i), y(v)]))} L${x(n - 1)},${H} L${x(0)},${H} Z`} className="ar" />
              <path d={smooth(trend.map((v, i) => [x(i), y(v)]))} className="ln" vectorEffect="non-scaling-stroke" />
              <line x1="0" x2={W} y1={y(avg)} y2={y(avg)} className="avg" vectorEffect="non-scaling-stroke" />
            </>}
          </svg>
          {show.s && <span className="hm3-avg" style={{ top: `${(y(avg) / H) * 100}%` }}>Average · {Math.round(avg)} a day</span>}
          {hi !== null && (
            <div className="hm3-ctip" style={{ left: `${((hi + 0.5) / n) * 100}%` }}>
              <b>{labels[hi]}</b>
              <span><i className="a" />Companies added <b className="tnum">{added[hi]}</b></span>
              <span><i className="s" />Emails sent <b className="tnum">{sent[hi]}</b></span>
            </div>
          )}
          <div className="hm3-xax" aria-hidden>{labels.map((l, i) => (i % 5 === 0 ? <span key={i} className={i % 10 ? "m" : undefined} style={{ left: `${((i + 0.5) / n) * 100}%` }}>{l}</span> : null))}</div>
        </div>
      </div>
    </>
  );
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
