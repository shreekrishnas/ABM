"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronsUpDown, House as HomeIcon, Layers, LayoutGrid, LogOut, Menu, PanelLeft, Plug, Plus, Search, Settings2, ShieldCheck, Sparkles, Users, Wrench } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";
import { signOutAction, switchClientAction, switchModeAction } from "@/app/login/actions";
import { Toggle } from "@/components/toggle";
import { AccountLogo } from "@/components/account-logo";
import { SECTIONS, isOn, locate, shown, type Counts, type NavPage } from "@/lib/nav";
import { VEGA_OPEN_EVENT } from "@/components/vega/panel";
import { VegaKey } from "./VegaKey";
import { startNavProgress } from "./NavProgress";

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

// The menu's order: today's work first, then the records, the ways in, the reports and admin.
// Every page keeps its address and its module (the top bar's trail still reads "Engage › Approvals").
const ORDER = ["engage", "accounts", "prospecting", "insights", "admin"];

/**
 * The frame every signed-in page lives in: a full menu on the left (client switcher, search, new
 * task, every page by module, Vega and the account menu) and the page on the right. The menu folds
 * to icons on wide screens and slides in from the left on phones.
 */
export function Shell({ counts, access, extras = true, maintenance = false, children }: { counts: Counts; access: Access; extras?: boolean; maintenance?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [mini, setMini] = useState(false);
  // Sections someone folded away (remembered in this browser). The section you are in always shows.
  const [folded, setFolded] = useState<string[]>([]);
  useEffect(() => {
    setMini(document.documentElement.dataset.nav === "mini");
    try { setFolded(JSON.parse(localStorage.getItem("abm-nav-folded") ?? "[]")); } catch {}
  }, []);
  const toggleGroup = (key: string) => setFolded((f) => {
    const next = f.includes(key) ? f.filter((k) => k !== key) : [...f, key];
    try { localStorage.setItem("abm-nav-folded", JSON.stringify(next)); } catch {}
    return next;
  });
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  if (path.startsWith("/login")) return <main id="main">{children}</main>;
  if (access?.state === "maintenance") return <Gate maintenance title="Updates are being done" text={access.message ?? ""} />;
  if (access?.state === "removed") return <Gate title="Your access has been removed" text="Ask ShreeKrishna if you think this is a mistake." />;
  if (access?.state === "noclient") return <Gate title={`Welcome, ${access.name.split(" ")[0]}`} text={access.canSuperAdmin ? "No client is assigned to you in User mode. Switch Super Admin on to see every client." : "No client is assigned to you yet."} superAdminSwitch={access.canSuperAdmin} />;

  const at = locate(path);
  const active = isOn(path, "/clients") ? "clients" : at.area === "home" ? "home" : (at.section?.key ?? "");
  const sup = Boolean(access?.superAdmin);
  const viewer = access ? { can: access.canSuperAdmin, on: access.superAdmin } : undefined;
  const fold = () => {
    const next = !mini;
    setMini(next);
    if (next) document.documentElement.dataset.nav = "mini";
    else delete document.documentElement.dataset.nav;
    try { localStorage.setItem("abm-nav", next ? "mini" : "full"); } catch {}
  };
  const sections = ORDER.map((k) => SECTIONS.find((s) => s.key === k)!).filter(Boolean);
  const current = access?.choices.find((c) => c.id === access.picked);
  const clientName = current?.name ?? (access?.choices.length === 1 ? access.choices[0].name : access?.choices.length ? "All my clients" : "ABM");

  const item = (p: NavPage, sa = false) => {
    const on = at.page?.href === p.href;
    const n = p.count ? counts[p.count] : 0;
    return (
      <Link key={p.href} href={p.href} className={`ab-ni${on ? " on" : ""}`} aria-current={on ? (path === p.href ? "page" : "true") : undefined} title={mini ? p.label : undefined}>
        <span className="ab-ic" aria-hidden><p.icon size={15} strokeWidth={1.75} /></span>
        <span className="ab-ni-l">{p.label}</span>
        {n > 0 && <span className={`ab-ct tnum${p.count === "review" ? " hot" : ""}`}>{n > 99 ? "99+" : n}</span>}
        {sa && <ShieldCheck size={13} className="ab-sa" aria-label="Super Admin only" />}
      </Link>
    );
  };

  return (
    <div className="sh-outer ab">
      <div className={`sh ab-sh${open ? " ab-open" : ""}`} data-section={active || undefined}>
        <aside className="ab-sb" aria-label="Main">
          <div className="ab-sb-top">
            <ClientPicker access={access} name={clientName} current={current} />
            <div className="ab-sb-row">
              <button type="button" className="ab-search" onClick={() => window.dispatchEvent(new Event("abm:palette"))} aria-label="Search (Ctrl+K)">
                <Search size={14} aria-hidden /><span className="ab-ni-l">Search</span><kbd>⌘K</kbd>
              </button>
              <button type="button" className="ab-add" onClick={() => window.dispatchEvent(new CustomEvent("abm:task", { detail: {} }))} aria-label="New task" title="New task"><Plus size={15} aria-hidden /></button>
            </div>
          </div>

          <nav className="ab-sb-scroll" aria-label="Pages">
            <Link href="/" className={`ab-ni${active === "home" ? " on" : ""}`} aria-current={active === "home" ? "page" : undefined} title={mini ? "Home" : undefined}>
              <span className="ab-ic" aria-hidden><HomeIcon size={15} strokeWidth={1.75} /></span><span className="ab-ni-l">Home</span>
            </Link>
            {sections.map((s) => {
              const pages = shown(s.items, extras, path, viewer);
              if (!pages.length) return null;
              const shut = folded.includes(s.key) && active !== s.key && !mini;
              return (
                <div key={s.key} className={`ab-grp${shut ? " shut" : ""}`}>
                  <button type="button" className="ab-h" onClick={() => toggleGroup(s.key)} aria-expanded={!shut}>
                    <span>{s.label}</span><ChevronDown size={12} strokeWidth={2} className="ab-h-i" aria-hidden />
                  </button>
                  {!shut && pages.map((p) => item(p, Boolean(p.superAdmin)))}
                </div>
              );
            })}
            {access && (access.choices.length > 1 || sup) && (
              <div className="ab-grp">
                <div className="ab-h"><span>Clients</span></div>
                <Link href="/clients" className={`ab-ni${active === "clients" ? " on" : ""}`} aria-current={active === "clients" ? "page" : undefined} title={mini ? "All clients" : undefined}>
                  <span className="ab-ic" aria-hidden><LayoutGrid size={15} strokeWidth={1.75} /></span><span className="ab-ni-l">All clients</span>
                </Link>
              </div>
            )}
          </nav>

          {sup && (
            <div className="ab-sup">
              <span className="ab-mode" title="Super Admin mode: every client is visible"><ShieldCheck size={13} aria-hidden /><span className="ab-ni-l">Super Admin mode</span></span>
              <button type="button" className="ab-ni ab-vega" onClick={() => window.dispatchEvent(new Event(VEGA_OPEN_EVENT))} title={mini ? "Ask Vega" : undefined}>
                <span className="ab-ic" aria-hidden><Sparkles size={15} strokeWidth={1.75} /></span><span className="ab-ni-l">Ask Vega</span><kbd>⌘J</kbd>
              </button>
              <VegaKey />
            </div>
          )}

          <div className="ab-foot">
            {access && <AccountMenu access={access} sup={sup} />}
            <button type="button" className="ab-fold" onClick={fold} aria-label={mini ? "Expand menu" : "Collapse menu"} title={mini ? "Expand menu" : "Collapse menu"}><PanelLeft size={16} aria-hidden /></button>
          </div>
        </aside>
        <button type="button" className="ab-scrim" aria-label="Close menu" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />

        <div className="sh-body" id="sh-scroll">
          <div className="ab-mtop">
            <button type="button" className="ab-mbtn" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}><Menu size={18} aria-hidden /></button>
            <Link href="/" className="ab-mbrand" aria-label="ABM home"><LogoMark size={26} /><span>{clientName}</span></Link>
          </div>
          {maintenance && access?.canSuperAdmin && (
            <div className="ab-maint" role="status"><Wrench size={14} aria-hidden /><span><b>Maintenance mode is on.</b> Only Super Admins can open the app; everyone else sees &ldquo;Updates are being done&rdquo;.</span></div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

/** The client in view, and every client this person may switch to. */
function ClientPicker({ access, name, current }: { access: Access; name: string; current?: { id: string; name: string; logoUrl?: string | null } }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClose(open, ref, () => setOpen(false));
  const many = Boolean(access && (access.choices.length > 1 || access.superAdmin));
  const sub = access?.superAdmin ? "Super Admin" : current || access?.choices.length === 1 ? "Client workspace" : "All my clients";
  return (
    <div className="ab-ws-wrap" ref={ref}>
      <button type="button" className="ab-ws" aria-haspopup={many ? "menu" : undefined} aria-expanded={many ? open : undefined} onClick={() => many && setOpen(!open)} title={name}>
        {current ? <AccountLogo name={current.name} url={current.logoUrl} className="ab-ws-lg" /> : <span className="ab-ws-lg">{name[0]?.toUpperCase() ?? "A"}</span>}
        <span className="ab-ws-tx"><b>{name}</b><small>{sub}</small></span>
        {many && <ChevronsUpDown size={14} className="ab-ws-i" aria-hidden />}
      </button>
      {open && access && (
        <div className="ab-pop" role="menu">
          <div className="ab-pop-h">Clients</div>
          {access.choices.map((c) => (
            <form key={c.id} action={switchClientAction.bind(null, c.id)}>
              <button type="submit" role="menuitem" className="ab-pi" aria-current={access.picked === c.id ? "true" : undefined}>
                <AccountLogo name={c.name} url={c.logoUrl} className="ab-pi-lg" /><span className="ab-pi-l">{c.name}</span>{access.picked === c.id && <Check size={14} className="ab-ok" aria-hidden />}
              </button>
            </form>
          ))}
          <div className="ab-pop-sep" />
          {access.choices.length > 1 && (
            <form action={switchClientAction.bind(null, "all")}>
              <button type="submit" role="menuitem" className="ab-pi sub"><Layers size={14} aria-hidden /><span className="ab-pi-l">All together</span>{!access.picked && <Check size={14} className="ab-ok" aria-hidden />}</button>
            </form>
          )}
          <Link href="/clients" role="menuitem" className="ab-pi sub" onClick={() => setOpen(false)}><LayoutGrid size={14} aria-hidden /><span className="ab-pi-l">All clients</span></Link>
        </div>
      )}
    </div>
  );
}

/** Name, Super Admin switch, settings and sign out, behind the person's name at the foot of the menu. */
function AccountMenu({ access, sup }: { access: NonNullable<Access>; sup: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClose(open, ref, () => setOpen(false));
  const initials = access.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  return (
    <div className="ab-me-wrap" ref={ref}>
      <button type="button" className="ab-me" aria-haspopup="menu" aria-expanded={open} aria-label={`Account: ${access.name}`} onClick={() => setOpen(!open)}>
        <span className={`ab-av${sup ? " sup" : ""}`} aria-hidden>{initials}</span>
        <span className="ab-me-tx"><b>{access.name.split(" ")[0] || "Account"}</b><small>{sup ? "Super Admin" : access.canSuperAdmin ? "Admin" : "Team member"}</small></span>
      </button>
      {open && (
        <div className="ab-pop up ab-acc" role="menu">
          <div className="ab-pop-who">
            <span className={`ab-av lg${sup ? " sup" : ""}`} aria-hidden>{initials}</span>
            <span className="ab-pop-id"><b>{access.name}</b><span title={access.email}>{access.email}</span></span>
          </div>
          <div className="ab-pop-cl">
            <span className={`role${sup ? " sup" : ""}`}><ShieldCheck size={11} aria-hidden />{sup ? "Super Admin" : access.canSuperAdmin ? "Admin" : "Team member"}</span>
            {access.clients.map((c) => <span key={c}>{c}</span>)}
          </div>
          {access.canSuperAdmin && (
            <div className="ab-pi tall" role="menuitem">
              <span className="ab-ic" aria-hidden><ShieldCheck size={14} /></span>
              <span className="ab-pi-l">Super Admin mode<small>{sup ? "Every client is visible" : "See every client"}</small></span>
              <Toggle on={sup} label="Super Admin mode" size="sm" onChange={(next) => { startNavProgress(); return switchModeAction(next ? "super" : "user", location.pathname + location.search); }} />
            </div>
          )}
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

function Gate({ title, text, superAdminSwitch, maintenance }: { title: string; text: string; superAdminSwitch?: boolean; maintenance?: boolean }) {
  // While updates are running, check back every minute: once maintenance is off the
  // proxy lets the request through and the app opens by itself.
  useEffect(() => {
    if (!maintenance) return;
    const t = window.setInterval(() => window.location.assign("/"), 60_000);
    return () => window.clearInterval(t);
  }, [maintenance]);
  return (
    <div className={`sh-gate${maintenance ? " ab-gate" : ""}`}>
      <div className="sh-gate-card" role={maintenance ? "status" : undefined}>
        <LogoMark size={48} />
        {maintenance && <div className="ab-gate-pulse" aria-hidden><i /><i /><i /></div>}
        <h1>{title}</h1>
        <p>{text}</p>
        {maintenance && <p className="ab-gate-small">You don&apos;t need to do anything. This page checks every minute and opens the app by itself once the updates are finished.</p>}
        {superAdminSwitch && <Toggle on={false} label="Super Admin" showLabel onChange={() => switchModeAction("super")} />}
        <form action={signOutAction}><button type="submit" className="btn btn-secondary">Sign out</button></form>
      </div>
    </div>
  );
}

