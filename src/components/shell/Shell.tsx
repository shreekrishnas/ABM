"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, House as HomeIcon, Layers, LayoutGrid, LogOut, Menu, Moon, PanelLeft, Plug, Plus, Search, Settings2, ShieldCheck, MessageSquareReply, Sun, Users, Wrench } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";
import { signOutAction, switchClientAction, switchModeAction } from "@/app/login/actions";
import { Toggle } from "@/components/toggle";
import { AccountLogo } from "@/components/account-logo";
import { SECTIONS, isOn, locate, shown, type Counts, type NavPage } from "@/lib/nav";
import { VEGA_OPEN_EVENT } from "@/components/vega/panel";
import { VegaKey } from "./VegaKey";
import { startNavProgress } from "./NavProgress";
import { UpdatesScreen, UpdateWatcher } from "./Updates";

export type Access = {
  name: string;
  email: string;
  canSuperAdmin: boolean;
  superAdmin: boolean;
  clients: string[];
  state: "ok" | "noclient" | "removed" | "maintenance";
  choices: { id: string; name: string; logoUrl?: string | null }[];
  picked: string | null;
  everyClient: boolean;
  message?: string;
} | null;

// The rail's order (v7): Home and the records first, then the ways in, today's work, the reports
// and admin. Every page keeps its address and its module (the top strip still reads "Engage ▾").
const ORDER = ["prospecting", "engage", "insights", "admin"];
const SHORT: Record<string, string> = { prospecting: "Discover" };
const SAVED_KEY = "abm-saved";
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

/**
 * The frame every signed-in page lives in: the rail on the left and the page on the right.
 * The rail is 88px (icon above a short label) or 225px wide (icon beside the label, every module's
 * pages listed); the choice is remembered in this browser. Modules open as a menu beside the narrow
 * rail and fold in place in the wide one. On phones the rail slides in from the left, wide.
 */
export function Shell({ counts, access, extras = true, maintenance = false, children }: { counts: Counts; access: Access; extras?: boolean; maintenance?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [fly, setFly] = useState<{ key: string; top: number } | null>(null);
  // Modules someone folded away in the wide rail (remembered). The module you are in always shows.
  const [folded, setFolded] = useState<string[]>([]);
  const railRef = useRef<HTMLElement>(null);
  // "Saved": the company and person records opened most recently in this browser (real records only).
  const [saved, setSaved] = useState<{ href: string; name: string }[]>([]);
  const [pagesOpen, setPagesOpen] = useState(false);
  useEffect(() => {
    try { setSaved(JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]")); } catch {}
  }, []);
  useEffect(() => {
    if (!/^\/(accounts|people)\/[^/]+$/.test(path) || path === "/accounts/coverage") return;
    // The page sets its title to the record's name once it has loaded.
    const t = setTimeout(() => {
      const name = document.title.split(" · ")[0]?.trim();
      if (!name || /^(Company|Person|Page not found|ABM Intelligence)$/i.test(name)) return;
      setSaved((list) => {
        const next = [{ href: path, name }, ...list.filter((x) => x.href !== path)].slice(0, 3);
        try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch {}
        return next;
      });
    }, 900);
    return () => clearTimeout(t);
  }, [path]);
  useEffect(() => {
    setWide(document.documentElement.dataset.nav === "wide");
    try { setFolded(JSON.parse(localStorage.getItem("abm-nav-folded") ?? "[]")); } catch {}
  }, []);
  useEffect(() => { setOpen(false); setFly(null); }, [path]);
  useEffect(() => {
    if (!open && !fly) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setFly(null); } };
    const out = (e: MouseEvent) => { if (fly && !railRef.current?.contains(e.target as Node)) setFly(null); };
    document.addEventListener("keydown", esc); document.addEventListener("mousedown", out);
    return () => { document.removeEventListener("keydown", esc); document.removeEventListener("mousedown", out); };
  }, [open, fly]);

  if (path.startsWith("/login")) return <main id="main">{children}</main>;
  if (access?.state === "maintenance") return (
    <UpdatesScreen wait message={access.message || undefined}>
      <form action={signOutAction}><button type="submit" className="up-link">Sign out</button></form>
    </UpdatesScreen>
  );
  if (access?.state === "removed") return <Gate title="Your access has been removed" text="Ask ShreeKrishna if you think this is a mistake." />;
  if (access?.state === "noclient") return <Gate title={`Welcome, ${access.name.split(" ")[0]}`} text={access.canSuperAdmin ? "No client is assigned to you in User mode. Switch Super Admin on to see every client." : "No client is assigned to you yet."} superAdminSwitch={access.canSuperAdmin} />;

  const at = locate(path);
  const active = isOn(path, "/clients") ? "clients" : at.area === "home" ? "home" : (at.section?.key ?? "");
  const sup = Boolean(access?.superAdmin);
  const viewer = access ? { can: access.canSuperAdmin, on: access.superAdmin } : undefined;
  // Wide in this browser, or the slide-in menu on a phone: modules list their pages in place.
  const inline = () => document.documentElement.dataset.nav === "wide" || open;
  const toggleWide = () => {
    const next = !wide;
    setWide(next); setFly(null);
    if (next) document.documentElement.dataset.nav = "wide";
    else delete document.documentElement.dataset.nav;
    try { localStorage.setItem("abm-nav", next ? "full" : "mini"); } catch {}
  };
  const toggleGroup = (key: string, el: HTMLElement) => {
    if (inline() && key === "pages") { setPagesOpen((o) => !o); return; }
    if (inline()) {
      setFolded((f) => {
        const next = f.includes(key) ? f.filter((k) => k !== key) : [...f, key];
        try { localStorage.setItem("abm-nav-folded", JSON.stringify(next)); } catch {}
        return next;
      });
      return;
    }
    const r = el.getBoundingClientRect();
    setFly((f) => (f?.key === key ? null : { key, top: key === "pages" ? 72 : Math.max(8, Math.min(r.top - 6, window.innerHeight - 380)) }));
  };
  const accounts = SECTIONS.find((s) => s.key === "accounts")!;
  const sections = ORDER.map((k) => SECTIONS.find((s) => s.key === k)!).filter(Boolean);
  const current = access?.choices.find((c) => c.id === access.picked);
  const clientName = current?.name ?? (access?.choices.length === 1 ? access.choices[0].name : access?.choices.length ? "All my clients" : "ABM");
  const many = Boolean(access && (access.choices.length > 1 || sup));

  const item = (p: NavPage, sa = false) => {
    const on = at.page?.href === p.href;
    const n = p.count ? counts[p.count] : 0;
    return (
      <Link key={p.href} href={p.href} className={`ab-ni${on ? " on" : ""}`} aria-current={on ? (path === p.href ? "page" : "true") : undefined} title={p.label}>
        <span className="ab-ic" aria-hidden><p.icon size={18} strokeWidth={1.7} /></span>
        <span className="ab-ni-l">{p.label}</span>
        {n > 0 && <span className={`ab-ct tnum${p.count === "review" ? " hot" : ""}`}>{n > 99 ? "99+" : n}</span>}
        {sa && <ShieldCheck size={13} className="ab-sa" aria-label="Super Admin only" />}
      </Link>
    );
  };

  return (
    <div className="sh-outer ab">
      <div className={`sh ab-sh${open ? " ab-open" : ""}`} data-section={active || undefined}>
        <aside className="ab-sb rl" aria-label="Main" ref={railRef}>
          <div className="rl-top">
            <button type="button" className="rl-id" onClick={toggleWide} aria-label={wide ? "Narrow menu" : "Widen menu"} title={wide ? "Narrow menu" : "Widen menu"}>
              <LogoMark size={30} /><span className="rl-full"><b>ABM</b> Intelligence<em>{clientName}</em></span>
            </button>
            <button type="button" className="rl-fold ab-fold" onClick={toggleWide} aria-label={wide ? "Narrow menu" : "Widen menu"} title={wide ? "Narrow menu" : "Widen menu"}><PanelLeft size={16} aria-hidden /></button>
          </div>

          <nav className="ab-sb-scroll rl-scroll" aria-label="Pages">
            <div className={`ab-grp rl-grp rl-pages${fly?.key === "pages" ? " flown" : ""}${pagesOpen ? "" : " shut"}`} style={fly?.key === "pages" ? ({ "--fly-top": `${fly.top}px` } as React.CSSProperties) : undefined}>
              <button type="button" className="ab-h rl-way" onClick={(e) => toggleGroup("pages", e.currentTarget)} aria-expanded={fly?.key === "pages" || pagesOpen} aria-controls="rl-pages" title="All screens">
                <span className="ab-ic" aria-hidden><LayoutGrid size={18} strokeWidth={1.7} /></span>
                <span className="rl-h-l"><span className="rl-short">Pages</span><span className="rl-long">All screens</span></span>
                <ChevronDown size={12} strokeWidth={2} className="ab-h-i" aria-hidden />
              </button>
              {/* Drawn only while open, so each page has one link in the menu at rest. */}
              {(fly?.key === "pages" || pagesOpen) && <div className="rl-list" id="rl-pages" role="group" aria-label="All screens">
                <div className="rl-fly-h">All screens</div>
                <button type="button" className="ab-ni ab-add" onClick={() => { setFly(null); window.dispatchEvent(new CustomEvent("abm:task", { detail: {} })); }} title="New task">
                  <span className="ab-ic" aria-hidden><Plus size={18} strokeWidth={1.7} /></span><span className="ab-ni-l">New task</span>
                </button>
                {[{ key: "home", label: "Home", items: [{ href: "/", label: "Home", blurb: "", icon: HomeIcon } as NavPage] }, accounts, ...sections].map((s) => {
                  const pages = shown(s.items, extras, path, viewer);
                  return pages.length ? <div key={s.key} className="rl-sub"><div className="rl-sub-h">{s.label}</div>{pages.map((p) => item(p, Boolean(p.superAdmin)))}</div> : null;
                })}
              </div>}
            </div>
            <div className="rl-tools">
              <button type="button" className="ab-ni ab-search" onClick={() => window.dispatchEvent(new Event("abm:palette"))} aria-label="Search (Ctrl+K)" title="Search (Ctrl+K)">
                <span className="ab-ic" aria-hidden><Search size={18} strokeWidth={1.7} /></span><span className="ab-ni-l">Search</span><kbd>⌘K</kbd>
              </button>
            </div>

            <div className="ab-grp rl-grp direct">
              <div className="ab-h rl-cap"><span>{accounts.label}</span></div>
              <Link href="/" className={`ab-ni${active === "home" ? " on" : ""}`} aria-current={active === "home" ? "page" : undefined} title="Home">
                <span className="ab-ic" aria-hidden><HomeIcon size={18} strokeWidth={1.7} /></span><span className="ab-ni-l">Home</span>
              </Link>
              {shown(accounts.items, extras, path, viewer).map((p) => item(p, Boolean(p.superAdmin)))}
            </div>

            {sections.map((s) => {
              const pages = shown(s.items, extras, path, viewer);
              if (!pages.length) return null;
              const shut = folded.includes(s.key) && active !== s.key;
              const flown = fly?.key === s.key;
              const due = s.items.reduce((n, p) => n + (p.count === "review" ? counts.review : 0), 0);
              return (
                <div key={s.key} className={`ab-grp rl-grp${shut ? " shut" : ""}${flown ? " flown" : ""}${active === s.key ? " here" : ""}`} style={flown ? ({ "--fly-top": `${fly!.top}px` } as React.CSSProperties) : undefined}>
                  <button type="button" className="ab-h rl-way" onClick={(e) => toggleGroup(s.key, e.currentTarget)} aria-expanded={flown || !shut} aria-controls={`rl-${s.key}`}>
                    <span className="ab-ic" aria-hidden><s.icon size={18} strokeWidth={1.7} />{due > 0 && <i className="rl-dot" />}</span>
                    <span className="rl-h-l"><span className="rl-short">{SHORT[s.key] ?? s.label}</span><span className="rl-long">{s.label}</span></span>
                    <ChevronDown size={12} strokeWidth={2} className="ab-h-i" aria-hidden />
                  </button>
                  <div className="rl-list" id={`rl-${s.key}`} role="group" aria-label={s.label}>
                    <div className="rl-fly-h">{s.label}</div>
                    {pages.map((p) => item(p, Boolean(p.superAdmin)))}
                  </div>
                </div>
              );
            })}

            {saved.length > 0 && (
              <div className="ab-grp rl-grp direct rl-saved">
                <div className="ab-h rl-cap rl-cap-on"><span>Saved</span></div>
                {saved.map((x) => (
                  <Link key={x.href} href={x.href} className={`ab-ni${path === x.href ? " on" : ""}`} aria-current={path === x.href ? "page" : undefined} title={x.name}>
                    <span className="ab-ic rl-init" aria-hidden>{initials(x.name)}</span>
                    <span className="ab-ni-l"><span className="rl-short">{x.name.split(/\s+/)[0]}</span><span className="rl-long">{x.name}</span></span>
                  </Link>
                ))}
              </div>
            )}

            {access && many && (
              <div className="ab-grp rl-grp direct">
                <div className="ab-h rl-cap"><span>Clients</span></div>
                <Link href="/clients" className={`ab-ni${active === "clients" ? " on" : ""}`} aria-current={active === "clients" ? "page" : undefined} title="All clients">
                  <span className="ab-ic" aria-hidden><LayoutGrid size={18} strokeWidth={1.7} /></span><span className="ab-ni-l"><span className="rl-short">Clients</span><span className="rl-long">All clients</span></span>
                </Link>
              </div>
            )}

            {sup && (
              <div className="ab-grp rl-grp direct ab-sup">
                <button type="button" className="ab-ni ab-vega" onClick={() => window.dispatchEvent(new Event(VEGA_OPEN_EVENT))} title="Ask Vega (Ctrl+J)">
                  <span className="ab-ic" aria-hidden><MessageSquareReply size={18} strokeWidth={1.7} /></span><span className="ab-ni-l"><span className="rl-short">Vega</span><span className="rl-long">Ask Vega</span></span><kbd>⌘J</kbd>
                </button>
                <VegaKey />
              </div>
            )}
          </nav>

          <div className="ab-foot rl-base">
            {access && <WorkspaceMenu access={access} sup={sup} current={current} />}
          </div>
        </aside>
        <button type="button" className="ab-scrim" aria-label="Close menu" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />

        <div className="sh-body" id="sh-scroll">
          <div className="ab-mtop">
            <button type="button" className="ab-mbtn" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}><Menu size={18} aria-hidden /></button>
            <Link href="/" className="ab-mbrand" aria-label="ABM home"><LogoMark size={26} /><span>{clientName}</span></Link>
            <button type="button" className="ab-mbtn" onClick={() => window.dispatchEvent(new Event("abm:palette"))} aria-label="Search"><Search size={17} aria-hidden /></button>
          </div>
          {maintenance && access?.canSuperAdmin && (
            <div className="ab-maint" role="status"><Wrench size={14} aria-hidden /><span><b>Maintenance mode is on.</b> Only Super Admins can open the app; everyone else sees the &ldquo;Updating ABM&rdquo; screen.</span></div>
          )}
          <UpdateWatcher />
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Workspace and account, behind the person's initials at the foot of the rail: the client in view
 * and every client they may switch to, Super Admin mode, appearance, settings and sign out.
 */
function WorkspaceMenu({ access, sup, current }: { access: NonNullable<Access>; sup: boolean; current?: { id: string; name: string; logoUrl?: string | null } }) {
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClose(open, ref, () => setOpen(false));
  useEffect(() => { if (open) setDark(document.documentElement.dataset.theme === "dark"); }, [open]);
  const theme = (next: boolean) => {
    setDark(next);
    if (next) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem("abm-theme", next ? "dark" : "light"); } catch {}
  };
  const initials = access.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  const role = sup ? "Super Admin" : access.canSuperAdmin ? "Admin" : "Team member";
  const many = access.choices.length > 1 || access.superAdmin;
  return (
    <div className="ab-me-wrap" ref={ref}>
      <button type="button" className="ab-me rl-me" aria-haspopup="menu" aria-expanded={open} aria-label={`Account: ${access.name}`} title="Workspace and appearance" onClick={() => setOpen(!open)}>
        <span className={`ab-av${sup ? " sup" : ""}`} aria-hidden>{initials}</span>
        <span className="ab-me-tx"><b>{access.name.split(" ")[0] || "Account"}</b><small>{role}</small></span>
      </button>
      {open && (
        <div className="ab-pop up ab-acc rl-pop" role="menu">
          <div className="ab-pop-who">
            <span className={`ab-av lg${sup ? " sup" : ""}`} aria-hidden>{initials}</span>
            <span className="ab-pop-id"><b>{access.name}</b><span title={access.email}>{access.email}</span></span>
          </div>
          <div className="ab-pop-cl">
            <span className={`role${sup ? " sup" : ""}`}><ShieldCheck size={11} aria-hidden />{role}</span>
            {access.clients.map((c) => <span key={c}>{c}</span>)}
          </div>
          {many && (
            <>
              <div className="ab-pop-h">Workspace</div>
              {access.choices.map((c) => (
                <form key={c.id} action={switchClientAction.bind(null, c.id)}>
                  <button type="submit" role="menuitem" className="ab-pi" aria-current={access.picked === c.id ? "true" : undefined}>
                    <AccountLogo name={c.name} url={c.logoUrl} className="ab-pi-lg" /><span className="ab-pi-l">{c.name}</span>{access.picked === c.id && <Check size={14} className="ab-ok" aria-hidden />}
                  </button>
                </form>
              ))}
              {access.choices.length > 1 && (
                <form action={switchClientAction.bind(null, "all")}>
                  <button type="submit" role="menuitem" className="ab-pi sub"><Layers size={14} aria-hidden /><span className="ab-pi-l">All together</span>{!access.picked && <Check size={14} className="ab-ok" aria-hidden />}</button>
                </form>
              )}
              <div className="ab-pop-sep" />
            </>
          )}
          {!many && current && <div className="ab-pop-h">{current.name}</div>}
          {access.canSuperAdmin && (
            <div className="ab-pi tall" role="menuitem">
              <span className="ab-ic" aria-hidden><ShieldCheck size={14} /></span>
              <span className="ab-pi-l">Super Admin mode<small>{sup ? "Every client is visible" : "See every client"}</small></span>
              <Toggle on={sup} label="Super Admin mode" size="sm" onChange={(next) => { startNavProgress(); return switchModeAction(next ? "super" : "user", location.pathname + location.search); }} />
            </div>
          )}
          <div className="ab-pi tall" role="menuitem">
            <span className="ab-ic" aria-hidden>{dark ? <Moon size={14} /> : <Sun size={14} />}</span>
            <span className="ab-pi-l">Dark appearance<small>Remembered in this browser</small></span>
            <Toggle on={dark} label="Dark appearance" size="sm" onChange={theme} />
          </div>
          <Link href="/me" role="menuitem" className="ab-pi" onClick={() => setOpen(false)}><span className="ab-ic" aria-hidden><Settings2 size={14} /></span><span className="ab-pi-l">My settings</span></Link>
          <Link href="/admin/integrations" role="menuitem" className="ab-pi" onClick={() => setOpen(false)}><span className="ab-ic" aria-hidden><Plug size={14} /></span><span className="ab-pi-l">Integrations</span></Link>
          {sup && <Link href="/team" role="menuitem" className="ab-pi" onClick={() => setOpen(false)}><span className="ab-ic" aria-hidden><Users size={14} /></span><span className="ab-pi-l">Team &amp; Access</span></Link>}
          <div className="ab-pop-sep" />
          <form action={signOutAction}><button type="submit" role="menuitem" className="ab-pi danger"><span className="ab-ic" aria-hidden><LogOut size={14} /></span><span className="ab-pi-l">Sign out</span></button></form>
        </div>
      )}
    </div>
  );
}

/** Close a menu on a click outside it or on Escape. */
function useClose(open: boolean, ref: React.RefObject<HTMLDivElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) close(); };
    document.addEventListener("mousedown", on); document.addEventListener("keydown", on);
    return () => { document.removeEventListener("mousedown", on); document.removeEventListener("keydown", on); };
  }, [open, ref, close]);
}

function Gate({ title, text, superAdminSwitch }: { title: string; text: string; superAdminSwitch?: boolean }) {
  return (
    <div className="sh-gate">
      <div className="sh-gate-card">
        <LogoMark size={48} />
        <h1>{title}</h1>
        <p>{text}</p>
        {superAdminSwitch && <Toggle on={false} label="Super Admin" showLabel onChange={() => switchModeAction("super")} />}
        <form action={signOutAction}><button type="submit" className="btn btn-secondary">Sign out</button></form>
      </div>
    </div>
  );
}

