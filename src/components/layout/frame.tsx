// The shared design language (spec: docs/design/redesign/README.md §4): header, tiles, toolbar,
// queue, record and rail pieces. Pages pick the ones their job needs; the layout itself is per page.
// Server-safe pieces only; the interactive ones (search, filters, chips, bulk bar) are in ./client.tsx.

import { SectionIndex } from "./section-index";
import { HelpTip } from "@/components/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { Spark } from "@/components/home/hm3";
import { cx } from "@/components/ui";
import { Glide } from "@/components/kit/glide";

/** The page wrapper: consistent spacing between header, summary, toolbar and content. */
export function Page({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return <div className={cx("pf page-enter", className)} aria-label={label}>{children}</div>;
}

/** 1. Header: eyebrow, serif title, one line, then at most one primary and one secondary action; the rest in ⋯. */
export function PageHead({ eyebrow, title, sub, help, actions, more, lead, index }: { eyebrow?: ReactNode; title: ReactNode; sub?: ReactNode; help?: string; actions?: ReactNode; more?: ReactNode; lead?: ReactNode; index?: boolean | string }) {
  const head = (
    <header className="pf-head">
      {lead}
      <div className="pf-ht">
        {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}{help && <HelpTip text={help} />}</h1>
        {sub && <p className="pf-sub">{sub}</p>}
      </div>
      {(actions || more) && <div className="pf-act">{actions}{more && <MoreMenu>{more}</MoreMenu>}</div>}
    </header>
  );
  // `index`: long pages get the "On this page" row of section links under the header.
  return index ? <>{head}<SectionIndex levels={typeof index === "string" ? index : undefined} /></> : head;
}

/** The ⋯ menu for actions that don't earn a button. Children are links or buttons (each gets the menu-item look). */
export function MoreMenu({ children, label = "More actions", align = "right" }: { children: ReactNode; label?: string; align?: "left" | "right" }) {
  return (
    <details className={cx("pf-more", align === "left" && "left")}>
      <summary className="btn btn-secondary btn-icon" aria-label={label} title={label}><MoreHorizontal size={16} /></summary>
      <div className="pf-menu" role="menu">{children}</div>
    </details>
  );
}

/** Summary tiles: as many as the page needs (none is fine). */
export function Tiles({ children, label = "Summary" }: { children: ReactNode; label?: string }) {
  return <section className="pf-tiles" aria-label={label}>{children}</section>;
}

export type TileChange = { pct: number | null; upIsGood?: boolean; total?: number; unit?: string };

/**
 * One summary tile (Home's tile). Clickable: on list and queue pages it is also the filter, and
 * `on` marks it selected. `spark` adds the 14-day trend line, `change` the badge against the 14 days before.
 */
export function Tile({ label, value, note, href, on, tone, spark, change }: {
  label: ReactNode; value: ReactNode; note?: ReactNode; href?: string; on?: boolean;
  tone?: "jade" | "rose" | "lilac" | "olive"; spark?: { points: number[]; label: string; tone?: "jade" | "rose" | "lilac" }; change?: TileChange;
}) {
  const body = (
    <>
      <span className="pf-tl">{tone && <i className={`pf-dot ${tone}`} aria-hidden />}{label}</span>
      <span className="pf-tr"><strong className="tnum">{value}</strong>{spark && <Spark points={spark.points} tone={spark.tone} label={spark.label} />}</span>
      {(change || note) && (
        <span className="pf-tn">
          {change && <ChangePill {...change} />}
          {note && <span className="pf-tnote">{note}</span>}
        </span>
      )}
    </>
  );
  const cls = cx("pf-tile", on && "on");
  return href ? <Link href={href} className={cls} aria-current={on ? "true" : undefined} scroll={false}>{body}</Link> : <div className={cls}>{body}</div>;
}

function ChangePill({ pct, upIsGood = true }: TileChange) {
  if (pct === null) return <span className="hm3-pill fl">New</span>;
  if (pct === 0) return <span className="hm3-pill fl">Same</span>;
  const good = pct > 0 === upIsGood;
  return <span className={`hm3-pill ${good ? "up" : "dn"}`} title="Against the 14 days before">{pct > 0 ? "↑" : "↓"} {Math.abs(Math.round(pct))}%</span>;
}

export type ViewItem = { key: string; label: ReactNode; n?: number; href: string; on?: boolean; title?: string };

/** Views as underline tabs, with a count after each. */
export function ViewTabs({ items, label = "Views" }: { items: ViewItem[]; label?: string }) {
  return (
    <nav className="pf-views" aria-label={label}>
      {items.map((v) => (
        <Link key={v.key} href={v.href} scroll={false} className={v.on ? "on" : undefined} aria-current={v.on ? "page" : undefined} title={v.title}>
          {v.label}{v.n != null && <span className="tnum">{v.n.toLocaleString()}</span>}
        </Link>
      ))}
      <Glide />
    </nav>
  );
}

/**
 * A filter picked from a short menu ("Type: All types ▾"). Children are links; the one with
 * aria-current="true" is shown as chosen. Server-rendered, so every option is a shareable address.
 */
export function PickMenu({ label, current, on, children }: { label: string; current: ReactNode; on?: boolean; children: ReactNode }) {
  return (
    <details className="pf-more pf-pick">
      <summary className={cx("btn btn-secondary btn-sm", on && "on")}>{label}: <b>{current}</b> <ChevronDown size={13} aria-hidden /></summary>
      <div className="pf-menu" role="menu" aria-label={label}>{children}</div>
    </details>
  );
}

/** 3. Toolbar: views on the left; search, filter, sort and ⋯ on the right. One row. */
export function Toolbar({ views, children, sticky = true }: { views?: ReactNode; children?: ReactNode; sticky?: boolean }) {
  return (
    <div className={cx("pf-bar", sticky && "sticky")}>
      <div className="pf-bar-l">{views}</div>
      {children && <div className="pf-bar-r">{children}</div>}
    </div>
  );
}

/** Small segmented links (e.g. "By company / All signals") for the right side of a toolbar. */
export function Seg({ items, label }: { items: { key: string; label: ReactNode; href: string; on?: boolean }[]; label: string }) {
  return (
    <nav className="k-seg" aria-label={label}>
      {items.map((i) => <Link key={i.key} href={i.href} scroll={false} className={i.on ? "on" : undefined} aria-current={i.on ? "page" : undefined}>{i.label}</Link>)}
      <Glide />
    </nav>
  );
}

/** Footer under a list: "1–50 of 312" and previous / next. */
export function Pager({ from, to, total, prev, next }: { from: number; to: number; total: number; prev?: string; next?: string }) {
  if (!prev && !next) return null;
  return (
    <nav className="pf-pager" aria-label="Pages">
      <span className="tnum">{from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}</span>
      {prev ? <Link href={prev} className="btn btn-secondary btn-sm">Previous</Link> : <span className="btn btn-secondary btn-sm" aria-disabled>Previous</span>}
      {next ? <Link href={next} className="btn btn-secondary btn-sm">Next</Link> : <span className="btn btn-secondary btn-sm" aria-disabled>Next</span>}
    </nav>
  );
}

/** One quiet empty state: a sentence and, if there is one, the button that fixes it. */
export function EmptyNote({ title, text, action }: { title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="pf-empty">
      <b>{title}</b>
      {text && <span>{text}</span>}
      {action}
    </div>
  );
}

/** Type C: the queue, list on the left and the selected item on the right. */
export function Split({ list, detail, label = "Queue" }: { list: ReactNode; detail: ReactNode; label?: string }) {
  return (
    <div className="pf-split" aria-label={label}>
      <div className="pf-list">{list}</div>
      <div className="pf-detail">{detail}</div>
    </div>
  );
}

/** Home's age bar: how long things have waited (today / 1–3 days / older). */
export function AgeBar({ today, few, old }: { today: number; few: number; old: number }) {
  if (!today && !few && !old) return null;
  return (
    <div className="pf-ages" aria-label={`How long these have waited: ${today} from today, ${few} from 1 to 3 days, ${old} older`}>
      <div className="pf-ages-bar" aria-hidden>
        {today > 0 && <i className="a0" style={{ flex: today }} />}
        {few > 0 && <i className="a1" style={{ flex: few }} />}
        {old > 0 && <i className="a2" style={{ flex: old }} />}
      </div>
      <div className="pf-ages-key"><span><i className="a0" />Today {today}</span><span><i className="a1" />1–3 days {few}</span><span><i className="a2" />Older {old}</span></div>
    </div>
  );
}

/** Type B: the record's two columns, main (8) and right rail (4). */
export function RecordGrid({ main, rail }: { main: ReactNode; rail: ReactNode }) {
  return (
    <div className="pf-rec">
      <div className="pf-rec-main">{main}</div>
      <aside className="pf-rec-rail" aria-label="Details">{rail}</aside>
    </div>
  );
}

/** A compact card for the right rail: a small heading and rows. */
export function RailCard({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="pf-rail">
      <header><h2>{title}</h2>{action}</header>
      {children}
    </section>
  );
}

/** A label / value row inside a rail card. */
export function RailRow({ label, children, title }: { label: ReactNode; children: ReactNode; title?: string }) {
  return <div className="pf-rr" title={title}><span>{label}</span><span>{children}</span></div>;
}

/** The single "What's next" card at the top of a record. */
export function NextCard({ tone = "jade", label, children, action }: { tone?: "jade" | "rose" | "olive" | "lilac"; label: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className={`pf-next ${tone}`} role={tone === "rose" ? "alert" : "status"}>
      <span className="pf-next-l">{label}</span>
      <div className="pf-next-t">{children}</div>
      {action && <div className="pf-next-a">{action}</div>}
    </section>
  );
}
