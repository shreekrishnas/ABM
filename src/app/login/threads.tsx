"use client";

import { useEffect, useRef, useState } from "react";

// The sign-in artwork: fine lines flowing in from the left and bottom edges and meeting at the
// sign-in card, like signals from many places arriving in one. Decoration only (aria-hidden).
// The lines are laid out from a fixed seed, so the drawing is the same on every visit; they are
// re-laid when the window or the card changes size so they always meet at the card's edge.
// Small points of light travel along some lines (CSS only; still under reduced motion).

type Tone = "j" | "l" | "r";
type Line = { d: string; tone: Tone; w: number; o: number; delay?: number };
type Geo = { w: number; h: number; x: number; y: number };

const n = (v: number) => v.toFixed(1);

function layout({ w: W, h: H, x: px, y: py }: Geo): Line[] {
  let s = 7;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lines: Line[] = [];
  for (let i = 0; i < 64; i++) {
    let sx: number, sy: number;
    if (R() < 0.6) { sx = -10; sy = 250 + R() * (H - 200); }
    else { sx = R() * Math.max(200, px - 160); sy = H + 10; }
    const c1 = [sx + (px - sx) * 0.45, sy], c2 = [px - 220, py + (sy - py) * 0.06];
    const c = R();
    const tone: Tone = c < 0.12 ? "l" : c < 0.2 ? "r" : "j";
    const w = 0.6 + R() * 1.1, o = 0.35 + R() * 0.6;
    lines.push({ d: `M${n(sx)} ${n(sy)} C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(px)} ${n(py)}`, tone, w, o, delay: i % 5 === 0 ? R() * 6 : undefined });
  }
  return lines;
}

const GRAD: Record<Tone, string> = { j: "url(#lg-gj)", l: "url(#lg-gl)", r: "url(#lg-gr)" };
const INK: Record<Tone, string> = { j: "var(--jade)", l: "var(--lilac)", r: "var(--rose)" };

export function Threads() {
  const ref = useRef<SVGSVGElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);

  useEffect(() => {
    const svg = ref.current, root = svg?.parentElement, card = root?.querySelector(".lg-card");
    if (!svg || !root || !card) return;
    const measure = () => {
      const r = root.getBoundingClientRect(), c = card.getBoundingClientRect();
      const next = { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(c.left - r.left), y: Math.round(c.top - r.top + c.height / 2) };
      setGeo((g) => (g && g.w === next.w && g.h === next.h && g.x === next.x && g.y === next.y ? g : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    ro.observe(card);
    return () => ro.disconnect();
  }, []);

  const lines = geo ? layout(geo) : [];
  return (
    <>
      <svg ref={ref} className="lg-threads" aria-hidden viewBox={geo ? `0 0 ${geo.w} ${geo.h}` : undefined} preserveAspectRatio="none">
        <defs>
          <linearGradient id="lg-gj" x1="0" x2="1">
            <stop offset="0" style={{ stopColor: "var(--jade)", stopOpacity: 0 }} />
            <stop offset=".55" style={{ stopColor: "var(--jade)", stopOpacity: 0.55 }} />
            <stop offset="1" style={{ stopColor: "var(--jade-2)" }} />
          </linearGradient>
          <linearGradient id="lg-gl" x1="0" x2="1">
            <stop offset="0" style={{ stopColor: "var(--lilac)", stopOpacity: 0 }} />
            <stop offset="1" style={{ stopColor: "var(--lilac)" }} />
          </linearGradient>
          <linearGradient id="lg-gr" x1="0" x2="1">
            <stop offset="0" style={{ stopColor: "var(--rose)", stopOpacity: 0 }} />
            <stop offset="1" style={{ stopColor: "var(--rose)" }} />
          </linearGradient>
        </defs>
        {lines.map((l, i) => <path key={i} d={l.d} fill="none" stroke={GRAD[l.tone]} strokeWidth={l.w} opacity={l.o} />)}
        {lines.map((l, i) => l.delay === undefined ? null : (
          <path key={`p${i}`} className="lg-pulse" d={l.d} fill="none" stroke={INK[l.tone]} strokeWidth={2} strokeLinecap="round" strokeDasharray="2 398" style={{ animationDelay: `-${l.delay.toFixed(2)}s` }} />
        ))}
      </svg>
      {geo && <span className="lg-hub" aria-hidden style={{ left: geo.x, top: geo.y }} />}
    </>
  );
}
