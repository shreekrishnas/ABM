"use client";

// Notifications: a bell in the top bar and a v7 side pop-up. Built from existing records on open;
// "unread" is whatever arrived after this browser last opened the panel.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { V7Dialog } from "@/components/v7-dialog";
import { ShieldAlert, AlertTriangle, Bell, CheckCircle2, ChevronRight, ClipboardCheck, DollarSign, Globe2, Handshake, ListTodo, MessageSquareReply, TrendingUp } from "lucide-react";
import type { Notice } from "@/lib/notifications";

const KEY = "abm:notices-seen";
const ICON = { reply: MessageSquareReply, approval: ClipboardCheck, handoff: Handshake, task: ListTodo, visitor: Globe2, signal: TrendingUp, system: AlertTriangle, spend: DollarSign, error: AlertTriangle, security: ShieldAlert } as const;

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};

export function NotificationBell() {
  const [items, setItems] = useState<Notice[] | null>(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string>("");
  // Read from a plain route (never a server action), so checking never holds up a click.
  const refresh = useCallback(() => {
    if (document.visibilityState === "hidden") return;
    fetch("/api/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items: Notice[] }) => setItems(d.items ?? []))
      .catch(() => setItems((x) => x ?? []));
  }, []);
  useEffect(() => {
    try { setSeen(localStorage.getItem(KEY) ?? ""); } catch {}
    // A moment after the page is ready, so the first paint and first clicks come first.
    const first = setTimeout(refresh, 1500);
    const t = setInterval(refresh, 120_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [refresh]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  const unread = (items ?? []).filter((n) => !seen || n.at > seen).length;
  const show = () => {
    setOpen(true);
    refresh();
    const now = new Date().toISOString();
    try { localStorage.setItem(KEY, now); } catch {}
    setTimeout(() => setSeen(now), 1500);
  };
  return (
    <>
      <button type="button" className="nav-icon nb-btn" onClick={show} aria-label={`Notifications${unread ? ` (${unread} new)` : ""}`} title="Notifications">
        <Bell size={17} strokeWidth={1.75} />
        {unread > 0 && <span className="nav-dotcount tnum">{unread > 9 ? "9+" : unread}</span>}
      </button>
      <V7Dialog open={open} onClose={() => setOpen(false)} title="Notifications" variant="peek">
        <div className="v7-list">
          {items === null ? <p className="v7-none">Loading…</p>
            : items.length === 0 ? <p className="v7-none"><CheckCircle2 size={18} aria-hidden /> You&apos;re all caught up.</p>
            : items.map((n) => {
                const Icon = ICON[n.kind];
                return (
                  <Link key={n.id} href={n.href} className={`v7-row${!seen || n.at > seen ? " new" : ""}`} onClick={() => setOpen(false)}>
                    <span className={`v7-ic ${n.tone}`}><Icon size={16} aria-hidden /></span>
                    <span className="v7-row-t"><b>{n.title}</b><small>{n.detail} · {ago(n.at)}</small></span>
                    <ChevronRight size={16} aria-hidden />
                  </Link>
                );
              })}
        </div>
      </V7Dialog>
    </>
  );
}
