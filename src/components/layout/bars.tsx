// Horizontal bars where each bar is a link to the filtered list behind it (Insights pages).
// Plain HTML, so it renders on the server, prints, and every bar is a real address.

import Link from "next/link";

export type BarItem = { key: string; label: string; value: number; shown?: string; href?: string; title?: string; tone?: "jade" | "olive" | "rose" | "lilac" | "grey" };

export function BarList({ items, unit, empty = "Nothing to show yet." }: { items: BarItem[]; unit?: string; empty?: string }) {
  const max = Math.max(0, ...items.map((i) => i.value));
  if (!items.length || max === 0) return <p className="ov-empty">{empty}</p>;
  return (
    <ul className="ov-bars">
      {items.map((i) => {
        const body = (
          <>
            <span className="ov-bl">{i.label}</span>
            <span className="ov-bt"><i className={i.tone ?? "jade"} style={{ width: `${Math.max(i.value ? 2 : 0, (i.value / max) * 100)}%` }} /></span>
            <span className="ov-bv tnum">{i.shown ?? i.value.toLocaleString()}{unit && <span className="sr-only"> {unit}</span>}</span>
          </>
        );
        return <li key={i.key}>{i.href ? <Link href={i.href} title={i.title ?? `Open ${i.label}`}>{body}</Link> : <div title={i.title}>{body}</div>}</li>;
      })}
    </ul>
  );
}

/** One bar split into parts (e.g. the priority mix), each part a link, with a legend under it. */
export function StackBar({ items, empty = "Nothing to show yet." }: { items: BarItem[]; empty?: string }) {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!total) return <p className="ov-empty">{empty}</p>;
  return (
    <div className="ov-stack">
      <div className="ov-st" role="img" aria-label={items.map((i) => `${i.label}: ${i.value}`).join(", ")}>
        {items.filter((i) => i.value > 0).map((i) => i.href
          ? <Link key={i.key} href={i.href} className={i.tone ?? "jade"} style={{ flexGrow: i.value }} title={`${i.label}: ${i.value}`} />
          : <span key={i.key} className={i.tone ?? "jade"} style={{ flexGrow: i.value }} title={`${i.label}: ${i.value}`} />)}
      </div>
      <ul className="ov-sl">
        {items.map((i) => (
          <li key={i.key}>
            <i className={i.tone ?? "jade"} aria-hidden />
            {i.href ? <Link href={i.href}>{i.label}</Link> : i.label}
            <b className="tnum">{i.value}</b>
            <span className="tnum">{Math.round((i.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
