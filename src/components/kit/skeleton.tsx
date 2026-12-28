// Loading screens shaped like the page that is coming, so the layout doesn't jump when it arrives.
// They fade in after a short pause (a quick navigation shows nothing), and the page that replaces
// them enters with the usual page entrance. Reduced motion: no fade, no pulse.
import type { CSSProperties, ReactNode } from "react";

/** One grey placeholder. Width and height are CSS lengths. */
export function Bone({ w = "100%", h = 12, r, className }: { w?: number | string; h?: number | string; r?: number | string; className?: string }) {
  const style: CSSProperties = { width: w, height: h, ...(r != null ? { borderRadius: r } : {}) };
  return <span className={className ? `sk-bone ${className}` : "sk-bone"} style={style} />;
}

/** The page wrapper: same frame as a real page, marked busy for screen readers. */
export function SkeletonPage({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className ? `pf sk ${className}` : "pf sk"} aria-busy="true" aria-label={`Loading ${label}`} role="status">
      {children}
    </div>
  );
}

/** Eyebrow, serif title and one line, like PageHead. */
export function SkHead({ actions = 0, sub = true }: { actions?: number; sub?: boolean }) {
  return (
    <header className="pf-head">
      <div className="pf-ht sk-stack">
        <Bone w={72} h={11} />
        <Bone w={220} h={30} r={8} />
        {sub && <Bone w={340} h={12} />}
      </div>
      {actions > 0 && <div className="pf-act">{Array.from({ length: actions }, (_, i) => <Bone key={i} w={i === 0 ? 112 : 36} h={36} r={10} />)}</div>}
    </header>
  );
}

/** A row of tabs with a bottom border, like the view tabs under a header. */
export function SkTabs({ n = 4, right = false }: { n?: number; right?: boolean }) {
  return (
    <div className="pf-bar sk-tabs">
      <div className="sk-row">{Array.from({ length: n }, (_, i) => <Bone key={i} w={i === 0 ? 48 : 96} h={14} />)}</div>
      {right && <Bone w={96} h={30} r={8} />}
    </div>
  );
}

/** Summary tiles: a label, a big number and a note in each card. */
export function SkTiles({ n = 4 }: { n?: number }) {
  return (
    <section className="pf-tiles">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="sk-card sk-stack"><Bone w="45%" h={12} /><Bone w={40} h={26} r={6} /><Bone w="75%" h={11} /></div>
      ))}
    </section>
  );
}

/** Table rows inside a card: a leading mark, a two-line name and a few short cells. */
export function SkTable({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="sk-card sk-table" style={{ "--sk-cols": cols } as CSSProperties}>
      <div className="sk-tr sk-th">{Array.from({ length: cols + 1 }, (_, i) => <Bone key={i} w={i === 0 ? 120 : 56} h={10} />)}</div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="sk-tr">
          <span className="sk-row"><Bone w={30} h={30} r={8} /><span className="sk-stack sk-tight"><Bone w={140} h={13} /><Bone w={180} h={10} /></span></span>
          {Array.from({ length: cols }, (_, c) => <Bone key={c} w={c === 0 ? 92 : 48} h={c === 0 ? 20 : 13} r={c === 0 ? 999 : undefined} />)}
        </div>
      ))}
    </div>
  );
}

/** A card with a heading and a few lines of text. */
export function SkCard({ lines = 3, tall = false }: { lines?: number; tall?: boolean }) {
  return (
    <div className={tall ? "sk-card sk-stack sk-tall" : "sk-card sk-stack"}>
      <Bone w={140} h={14} />
      {Array.from({ length: lines }, (_, i) => <Bone key={i} w={i === lines - 1 ? "60%" : "100%"} h={12} />)}
    </div>
  );
}
