"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Check, ChevronRight, House as HomeIcon, Layers, LayoutGrid, LogOut, Menu, PanelLeft, Search, Settings2, ShieldCheck, MessageSquareReply, Wrench } from "lucide-react";
import { V7Dialog } from "@/components/v7-dialog";
import { LogoMark } from "@/components/brand/Logo";
import { signOutAction, switchClientAction, switchModeAction } from "@/app/login/actions";
import { Toggle } from "@/components/toggle";
import { AccountLogo } from "@/components/account-logo";
import { SECTIONS, isOn, locate, shown, type Counts, type NavPage } from "@/lib/nav";
import { VEGA_OPEN_EVENT } from "@/components/vega/panel";
import { VegaKey } from "./VegaKey";
import { startNavProgress } from "./NavProgress";
import { UpdatesScreen, UpdateWatcher } from "./Updates";
import { useTour } from "@/components/tour/store";
import { TourLayer } from "@/components/tour/tour";
import { menuTarget } from "@/lib/tour";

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
 * The frame every signed-in page lives in: the rail on the left and the page on the right (v7).
 * The rail is 88px (icon above a short label) or 225px wide (icon beside the label, with counts and
 * Approvals, Tasks and Ask Vega); the choice is remembered in this browser. All screens, each module
 * (Discover, Engage, Insights, Admin) and the workspace open as a v7 pop-up. On phones the rail
 * slides in from the left, wide.
 */
export function Shell({ counts, access, extras = true, maintenance = false, children }: { counts: Counts; access: Access; extras?: boolean; maintenance?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  // The one pop-up the rail has open: All screens, a module's pages, or the workspace.
  const [sheet, setSheet] = useState<string | null>(null);
  // "Saved": the company and person records opened most recently in this browser (real records only).
  const [saved, setSaved] = useState<{ href: string; name: string }[]>([]);
  // The Get started walkthrough, if one is running in this browser: what it points at glows.
  const tour = useTour();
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
  useEffect(() => { setWide(document.documentElement.dataset.nav === "wide"); }, []);
  useEffect(() => { setOpen(false); setSheet(null); }, [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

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
  const toggleWide = () => {
    const next = !wide;
    setWide(next);
    if (next) document.documentElement.dataset.nav = "wide";
    else delete document.documentElement.dataset.nav;
    try { localStorage.setItem("abm-nav", next ? "full" : "mini"); } catch {}
  };
  const accounts = SECTIONS.find((s) => s.key === "accounts")!;
  const sections = ORDER.map((k) => SECTIONS.find((s) => s.key === k)!).filter(Boolean);
  const current = access?.choices.find((c) => c.id === access.picked);
  const clientName = current?.name ?? (access?.choices.length === 1 ? access.choices[0].name : access?.choices.length ? "All my clients" : "ABM");
  const many = Boolean(access && (access.choices.length > 1 || sup));
  const engage = SECTIONS.find((s) => s.key === "engage");
  const page = (href: string) => engage?.items.find((p) => p.href === href);
  // Walkthrough: only for the account in view. At "menu", its route glows: a module (then the page
  // inside its pop-up) or a page in the rail; on phones the menu button first. Approvals is in the
  // wide and phone menus; the narrow one has it under Engage.
  const here = access?.picked ?? (access?.choices.length === 1 ? access.choices[0].id : null);
  const liveTour = tour && access && (!here || tour.client === here) ? tour : null;
  const glow = liveTour?.stage === "menu" ? menuTarget(liveTour.at, wide || open) : null;
  const glowsAt = (href: string) => Boolean(glow && !glow.section && glow.item === href);

  const item = (p: NavPage) => {
    const on = at.page?.href === p.href;
    const n = p.count ? counts[p.count] : 0;
    return (
      <Link key={p.href} href={p.href} className={`ab-ni${on ? " on" : ""}${glowsAt(p.href) ? " tour-glow" : ""}`} data-tour-tag={glowsAt(p.href) ? glow?.tag : undefined} aria-current={on ? (path === p.href ? "page" : "true") : undefined} title={p.label}>
        <span className="ab-ic" aria-hidden><p.icon size={20} strokeWidth={1.65} /></span>
        <span className="ab-ni-l">{p.label}</span>
        {n > 0 && <small className="ab-ct tnum">{n > 99 ? "99+" : n}</small>}
      </Link>
    );
  };
  // A module's pages, as the v7 pop-up lists them: name and a chevron, the page you are on marked.
  const inPop = glow?.section && sheet === glow.section ? glow.item : null;
  const links = (pages: NavPage[]) => (
    <div className="v7-links">
      {pages.map((p) => (
        <Link key={p.href} href={p.href} className={`v7-link${at.page?.href === p.href ? " on" : ""}${inPop === p.href ? " tour-glow" : ""}`} aria-current={at.page?.href === p.href ? "page" : undefined}>
          <span>{p.label}</span>
          {inPop === p.href && <em className="tour-in">Open this</em>}
          {p.superAdmin && <ShieldCheck size={13} className="v7-link-sa" aria-label="Super Admin only" />}
          <ChevronRight size={16} aria-hidden />
        </Link>
      ))}
    </div>
  );
  const openSection = sections.find((s) => s.key === sheet);

  return (
    <div className="sh-outer ab">
      <div className={`sh ab-sh${open ? " ab-open" : ""}`} data-section={active || undefined}>
        <aside className="ab-sb rl" aria-label="Main">
          <div className="rl-top">
            <button type="button" className="rl-id" onClick={toggleWide} aria-label={wide ? "Collapse menu" : "Expand menu"} title="Toggle navigation">
              <LogoMark size={33} /><span className="rl-full">ABM <b>Intelligence</b><em>{clientName}</em></span>
            </button>
            <button type="button" className="rl-fold" onClick={toggleWide} aria-label="Collapse menu" title="Collapse menu"><PanelLeft size={17} aria-hidden /></button>
          </div>

          <nav className="ab-sb-scroll rl-scroll" aria-label="Main menu">
            <button type="button" className="rl-way" onClick={() => setSheet("pages")} title="All screens">
              <span className="ab-ic" aria-hidden><LayoutGrid size={20} strokeWidth={1.65} /></span>
              <span className="rl-h-l"><span className="rl-short">Pages</span><span className="rl-long">All screens</span></span>
            </button>
            <button type="button" className="rl-way ab-search" onClick={() => window.dispatchEvent(new Event("abm:palette"))} aria-label="Search (Ctrl+K)" title="Search">
              <span className="ab-ic" aria-hidden><Search size={20} strokeWidth={1.65} /></span><span className="rl-h-l">Search</span><small className="ab-ct">⌘ K</small>
            </button>

            <div className="rl-grp direct">
              <Link href="/" className={`ab-ni${active === "home" ? " on" : ""}`} aria-current={active === "home" ? "page" : undefined} title="Home">
                <span className="ab-ic" aria-hidden><HomeIcon size={20} strokeWidth={1.65} /></span><span className="ab-ni-l">Home</span>
              </Link>
              {shown(accounts.items, extras, path, viewer).map((p) => item(p))}
            </div>

            <div className="rl-grp rl-col">
              {sections.map((s) => {
                if (!shown(s.items, extras, path, viewer).length) return null;
                const due = s.items.reduce((n, p) => n + (p.count === "review" ? counts.review : 0), 0);
                return (
                  <button key={s.key} type="button" className={`rl-way${active === s.key ? " current" : ""}${glow?.section === s.key ? " tour-glow" : ""}`} data-tour-tag={glow?.section === s.key ? glow.tag : undefined} onClick={() => setSheet(s.key)} title={s.label} aria-haspopup="dialog">
                    <span className="ab-ic" aria-hidden><s.icon size={20} strokeWidth={1.65} />{due > 0 && <i className="rl-dot" />}</span>
                    <span className="rl-h-l"><span className="rl-short">{SHORT[s.key] ?? s.label}</span><span className="rl-long">{s.label}</span></span>
                  </button>
                );
              })}
              {access && many && (
                <Link href="/clients" className={`ab-ni${active === "clients" ? " on" : ""}`} aria-current={active === "clients" ? "page" : undefined} title="All clients">
                  <span className="ab-ic" aria-hidden><Layers size={20} strokeWidth={1.65} /></span><span className="ab-ni-l"><span className="rl-short">Clients</span><span className="rl-long">All clients</span></span>
                </Link>
              )}
            </div>

            <div className="rl-grp rl-extras">
              {[page("/review"), page("/crm/tasks")].filter((p): p is NavPage => Boolean(p)).map((p) => item(p))}
              {sup && (
                <button type="button" className="ab-ni ab-vega" onClick={() => window.dispatchEvent(new Event(VEGA_OPEN_EVENT))} title="Ask Vega (Ctrl+J)">
                  <span className="ab-ic" aria-hidden><MessageSquareReply size={20} strokeWidth={1.65} /></span><span className="ab-ni-l">Ask Vega</span>
                </button>
              )}
              {sup && <VegaKey />}
            </div>

            {saved.length > 0 && (
              <div className="rl-grp direct rl-saved">
                <div className="rl-cap-on">Saved</div>
                {saved.map((x) => (
                  <Link key={x.href} href={x.href} className={`ab-ni${path === x.href ? " on" : ""}`} aria-current={path === x.href ? "page" : undefined} title={x.name}>
                    <span className="ab-ic rl-init" aria-hidden>{initials(x.name)}</span>
                    <span className="ab-ni-l"><span className="rl-short">{x.name.split(/\s+/)[0]}</span><span className="rl-long">{x.name}</span></span>
                  </Link>
                ))}
              </div>
            )}
          </nav>

          <div className="ab-foot rl-base">
            {access && <AccountButton access={access} sup={sup} onOpen={() => setSheet("account")} />}
            <button type="button" className="rl-expand" onClick={toggleWide} aria-label="Expand menu" title="Expand menu"><ChevronRight size={16} aria-hidden /></button>
          </div>
        </aside>
        <button type="button" className="ab-scrim" aria-label="Close menu" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />

        <V7Dialog open={sheet === "pages"} onClose={() => setSheet(null)} title="All screens" variant="wide">
          <AllScreens groups={[
            { key: "home", label: "Home", items: [{ href: "/", label: "Home", blurb: "", icon: HomeIcon } as NavPage] },
            { key: "accounts", label: accounts.label, items: shown(accounts.items, extras, path, viewer) },
            ...sections.map((s) => ({ key: s.key, label: s.label, items: shown(s.items, extras, path, viewer) })),
            { key: "more", label: "More", items: [
              ...(many ? [{ href: "/clients", label: "All clients", blurb: "", icon: Layers } as NavPage] : []),
              ...(sup ? [{ href: "/vega", label: "Vega", blurb: "", icon: MessageSquareReply } as NavPage] : []),
              { href: "/me", label: "My settings", blurb: "", icon: Settings2 } as NavPage,
            ] },
          ]} current={active === "home" ? "/" : at.page?.href} />
        </V7Dialog>
        <V7Dialog open={Boolean(openSection)} onClose={() => setSheet(null)} title={openSection?.label ?? ""}>
          {openSection && links(shown(openSection.items, extras, path, viewer))}
        </V7Dialog>
        {access && (
          <V7Dialog open={sheet === "account"} onClose={() => setSheet(null)} title={clientName}>
            <Workspace access={access} sup={sup} wide={wide} onWide={toggleWide} onDone={() => setSheet(null)} />
          </V7Dialog>
        )}

        <TourLayer tour={liveTour} path={path} sheet={sheet} drawerOpen={open} watch={`${liveTour?.at}|${liveTour?.stage}|${open}|${wide}|${path}|${sheet}`} />

        <div className="sh-body" id="sh-scroll">
          <div className="ab-mtop">
            <button type="button" className={`ab-mbtn${glow && !open ? " tour-glow" : ""}`} data-tour-tag={glow && !open ? "Open the menu" : undefined} onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}><Menu size={18} aria-hidden /></button>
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

/** All screens (v7): a search field, then every page you can open, grouped by module in columns. */
function AllScreens({ groups, current }: { groups: { key: string; label: string; items: NavPage[] }[]; current?: string }) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const list = groups.map((g) => ({ ...g, items: g.items.filter((p) => !t || p.label.toLowerCase().includes(t) || g.label.toLowerCase().includes(t)) })).filter((g) => g.items.length);
  return (
    <>
      <label className="v7-search">
        <Search size={16} aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a screen" aria-label="Find a screen" />
      </label>
      <div className="v7-map">
        {list.map((g) => (
          <section key={g.key}>
            <h3>{g.label}</h3>
            {g.items.map((p) => (
              <Link key={p.href} href={p.href} className={`v7-link${current === p.href ? " on" : ""}`} aria-current={current === p.href ? "page" : undefined}>
                <span>{p.label}</span>
                {p.superAdmin && <ShieldCheck size={13} className="v7-link-sa" aria-label="Super Admin only" />}
                <ChevronRight size={16} aria-hidden />
              </Link>
            ))}
          </section>
        ))}
        {!list.length && <p className="v7-none">No screen matches.</p>}
      </div>
    </>
  );
}

/** The person's initials at the foot of the rail; opens the workspace pop-up. */
function AccountButton({ access, sup, onOpen }: { access: NonNullable<Access>; sup: boolean; onOpen: () => void }) {
  const initials = access.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  const role = sup ? "Super Admin" : access.canSuperAdmin ? "Admin" : "Team member";
  return (
    <button type="button" className="ab-me rl-me" aria-haspopup="dialog" aria-label={`Account: ${access.name}`} title="Workspace and appearance" onClick={onOpen}>
      <span className={`ab-av${sup ? " sup" : ""}`} aria-hidden>{initials}</span>
      <span className="ab-me-tx"><b>{access.name.split(" ")[0] || "Account"}</b><small>{role}</small></span>
    </button>
  );
}

/**
 * Workspace and appearance (v7 pop-up): who you are, the clients you may switch to, Super Admin
 * mode, dark appearance, the menu width, then My settings, Integrations, Team & Access and sign out.
 */
function Workspace({ access, sup, wide, onWide, onDone }: { access: NonNullable<Access>; sup: boolean; wide: boolean; onWide: () => void; onDone: () => void }) {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.dataset.theme === "dark"); }, []);
  const theme = (next: boolean) => {
    setDark(next);
    if (next) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem("abm-theme", next ? "dark" : "light"); } catch {}
  };
  const role = sup ? "Super Admin" : access.canSuperAdmin ? "Admin" : "Team member";
  const many = access.choices.length > 1 || access.superAdmin;
  return (
    <div className="v7-ws">
      <p>{access.name} · {role}</p>
      <p className="v7-sub">{access.email}</p>
      {many && (
        <div className="v7-item v7-clients">
          <h3>Workspace</h3>
          {access.choices.map((c) => (
            <form key={c.id} action={switchClientAction.bind(null, c.id)}>
              <button type="submit" className="v7-link" aria-current={access.picked === c.id ? "true" : undefined}>
                <AccountLogo name={c.name} url={c.logoUrl} className="ab-pi-lg" /><span>{c.name}</span>{access.picked === c.id && <Check size={15} className="ab-ok" aria-hidden />}
              </button>
            </form>
          ))}
          {access.choices.length > 1 && (
            <form action={switchClientAction.bind(null, "all")}>
              <button type="submit" className="v7-link"><Layers size={15} aria-hidden /><span>All together</span>{!access.picked && <Check size={15} className="ab-ok" aria-hidden />}</button>
            </form>
          )}
        </div>
      )}
      {access.canSuperAdmin && (
        <div className="v7-item between">
          <div><h3>Super Admin mode</h3><small>{sup ? "Every client is visible" : "See every client"}</small></div>
          <Toggle on={sup} label="Super Admin mode" size="sm" onChange={(next) => { startNavProgress(); return switchModeAction(next ? "super" : "user", location.pathname + location.search); }} />
        </div>
      )}
      <div className="v7-item between">
        <div><h3>Dark appearance</h3><small>Remembered in this browser</small></div>
        <Toggle on={dark} label="Dark appearance" size="sm" onChange={theme} />
      </div>
      <div className="v7-item between">
        <div><h3>Left menu</h3><small>Desktop navigation</small></div>
        <button type="button" className="v7-pill" onClick={onWide}>{wide ? "Compact" : "Expand"}</button>
      </div>
      <div className="v7-spaced">
        <Link href="/me" className="v7-pill" onClick={onDone}>My settings <ArrowRight size={16} aria-hidden /></Link>
        <Link href="/?gs=open#get-started" className="v7-pill" onClick={onDone}>Get started</Link>
        <Link href="/admin/integrations" className="v7-pill" onClick={onDone}>Integrations</Link>
        {sup && <Link href="/team" className="v7-pill" onClick={onDone}>Team &amp; Access</Link>}
        <form action={signOutAction}><button type="submit" className="v7-pill danger"><LogOut size={15} aria-hidden />Sign out</button></form>
      </div>
    </div>
  );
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

