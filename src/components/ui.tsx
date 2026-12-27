import { TIER_LABEL, tierLabel } from "@/lib/tier-label";
import { Glide } from "@/components/kit/glide";
// Server-safe UI primitives that follow docs/DESIGN-reference.md.
import type { ReactNode } from "react";
import Link from "next/link";
import { TabMore } from "./tab-more";
import type { BuyingStage, FieldStatus, Tier } from "@prisma/client";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

// Pills always set an inline background so dark mode keeps their colour.
export function Badge({ color, bg, children, dot, title }: { color: string; bg?: string; children: ReactNode; dot?: boolean; title?: string }) {
  return (
    <span className="badge" title={title} style={{ color, background: bg ?? hexA(color, 0.1) }}>
      {dot && <span className="dot" />}
      {children}
    </span>
  );
}

export function hexA(hex: string, a: number) {
  // Theme tokens (var(--x)) can't be parsed as hex: mix them with transparent instead.
  if (!hex.startsWith("#")) return `color-mix(in srgb, ${hex} ${Math.round(a * 100)}%, transparent)`;
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export const STAGE_STYLE: Record<BuyingStage, { color: string; label: string }> = {
  UNAWARE: { color: "var(--muted)", label: "Unaware" },
  AWARE: { color: "var(--chart-6)", label: "Aware" },
  ENGAGED: { color: "var(--chart-2)", label: "Engaged" },
  MQA: { color: "var(--info)", label: "Sales-ready" },
  OPPORTUNITY: { color: "var(--accent)", label: "Opportunity" },
  CUSTOMER: { color: "var(--success)", label: "Customer" },
  WATCH: { color: "var(--warning)", label: "Watch" },
  DISQUALIFIED: { color: "var(--danger)", label: "Disqualified" },
  RECYCLED: { color: "var(--sage-2)", label: "Back in research" },
};

export function StageBadge({ stage }: { stage: BuyingStage }) {
  const s = STAGE_STYLE[stage];
  return <Badge color={s.color} dot>{s.label}</Badge>;
}

export const TIER_COLOR: Record<Tier, string> = { T1: "var(--chart-1)", T2: "var(--chart-2)", T3: "var(--chart-3)" };

export function TierBadge({ tier }: { tier: Tier | null }) {
  if (!tier) return <span className="muted text-xs">—</span>;
  return (
    <span className={`badge tier-${tier}`}>
      {tierLabel(tier)}
    </span>
  );
}

export const FIELD_STATUS_STYLE: Record<FieldStatus, string> = {
  verified: "var(--jade-2)",
  probable: "var(--jade)",
  conflicting: "var(--rose-ink)",
  stale: "var(--olive-ink)",
  invalid: "var(--rose-ink)",
  unknown: "var(--muted)",
};

// Plain words (glossary on the company page): two confidence levels people act on, plus the exceptions.
const FIELD_WORD: Record<FieldStatus, string> = { verified: "confirmed", probable: "unconfirmed", conflicting: "disputed", stale: "out of date", invalid: "wrong", unknown: "not checked" };

export function FieldBadge({ status }: { status: FieldStatus | undefined | null }) {
  const s = status ?? "unknown";
  return <Badge color={FIELD_STATUS_STYLE[s]} dot title={s}>{FIELD_WORD[s]}</Badge>;
}

const AVATAR_PALETTE = ["var(--jade-2)", "var(--lilac-ink)", "var(--rose-ink)", "var(--olive-ink)", "var(--jade-3)", "var(--text-2)"];

export function brandColor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = id.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

export function Avatar({ name, id, size = 36, round = false }: { name: string; id?: string; size?: number; round?: boolean }) {
  const c = brandColor(id ?? name);
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center font-semibold"
      style={{
        width: size, height: size, fontSize: size * 0.36, borderRadius: round ? 9999 : size * 0.3,
        color: c, background: `color-mix(in srgb, ${c} 13%, var(--surface))`,
      }}
    >
      {initials(name)}
    </span>
  );
}

export function Kpi({ label, value, meta, accent, icon }: { label: string; value: ReactNode; meta?: ReactNode; accent?: string; icon?: ReactNode }) {
  return (
    <div className="kpi" style={{ ["--kpi-accent" as string]: accent ?? "var(--accent-indigo)" }}>
      <div className="flex items-center justify-between">
        <span className="micro">{label}</span>
        {icon && <span style={{ color: accent ?? "var(--accent-indigo)" }}>{icon}</span>}
      </div>
      <div className="value display-num tnum">{value}</div>
      {meta && <div className="meta">{meta}</div>}
    </div>
  );
}

/** Context that isn't needed at a glance: a small (i) beside a heading, shown on hover or focus. */
export function HelpTip({ text }: { text: string }) {
  return <span className="help-tip" tabIndex={0} role="note" aria-label={text} data-tip={text}><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M8 7.2v3.6M8 5.2v.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></span>;
}

export function Card({ eyebrow, title, sub, help, action, children, className, pad = true, id }: { eyebrow?: string; title?: ReactNode; sub?: ReactNode; help?: string; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean; id?: string }) {
  return (
    <section id={id} className={cx("glass-card-static", pad && "card-pad", className)}>
      {(title || action) && (
        <div className={cx("card-head", !pad && "px-5 pt-5")}>
          <div>
            {eyebrow && <span className="card-eyebrow">{eyebrow}</span>}
            {title && <h2 className="card-title">{title}{help && <HelpTip text={help} />}</h2>}
            {sub && <p className="card-sub">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ eyebrow, title, sub, actions }: { eyebrow?: string; title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="secondary mt-1.5 max-w-3xl text-sm">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Empty({ icon, title, sub, action }: { icon?: ReactNode; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="mb-1 grid h-12 w-12 place-items-center rounded-2xl" style={{ background: "var(--accent-primary-soft)", color: "var(--accent-section)" }}>{icon}</div>}
      <div className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{title}</div>
      {sub && <div className="muted max-w-sm text-xs">{sub}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Meter({ value, max = 100, color }: { value: number; max?: number; color?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="track" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <i style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

type TabLink = { id: string; label: string; count?: number };
/** Tabs; `more` are the rarely used ones, folded into a "More" menu (it shows which one is open). */
export function TabLinks({ tabs, active, base, more = [] }: { tabs: TabLink[]; active: string; base: string; more?: TabLink[] }) {
  const href = (id: string) => `${base}${base.includes("?") ? "&" : "?"}tab=${id}`;
  const openMore = more.find((t) => t.id === active);
  const nav = (
    <nav className={cx("tabs", !more.length && "mb-5")}>
      {tabs.map((t) => (
        <Link key={t.id} href={href(t.id)} className={cx("tab", active === t.id && "active")} scroll={false}>
          {t.label}
          {t.count != null && <span className="ml-1.5 tnum text-xs opacity-70">{t.count}</span>}
        </Link>
      ))}
      <Glide />
    </nav>
  );
  if (!more.length) return nav;
  // The tab row scrolls sideways on small screens; the menu sits outside it so it is never cut off.
  return (
    <div className="tabs-wrap mb-5">
      {nav}
      <TabMore summary={openMore ? `More: ${openMore.label}` : "More"} active={Boolean(openMore)}>
        {more.map((t) => (
          <Link key={t.id} role="menuitem" href={href(t.id)} className={cx("tab-more-item", active === t.id && "active")} scroll={false}>
            <span>{t.label}</span>
            {t.count != null && <span className="tnum text-xs opacity-70">{t.count}</span>}
          </Link>
        ))}
      </TabMore>
    </div>
  );
}

export function money(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `$${Math.round(n / 1000)}k`;
  return `$${n.toLocaleString()}`;
}

export function ago(d: Date | string | null | undefined) {
  if (!d) return "—";
  const t = typeof d === "string" ? new Date(d) : d;
  const s = (Date.now() - t.getTime()) / 1000;
  const abs = Math.abs(s);
  const fmt = (v: number, u: string) => `${Math.round(v)}${u}`;
  const str = abs < 60 ? "just now" : abs < 3600 ? fmt(abs / 60, "m") : abs < 86400 ? fmt(abs / 3600, "h") : abs < 86400 * 30 ? fmt(abs / 86400, "d") : null;
  // Older than a month: the date itself ("29 Sept", with the year when it isn't this year).
  if (str === null) return t.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(t.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
  if (str === "just now") return str;
  return s >= 0 ? `${str} ago` : `in ${str}`;
}

export function date(d: Date | string | null | undefined) {
  if (!d) return "—";
  const t = typeof d === "string" ? new Date(d) : d;
  return t.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
