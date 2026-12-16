// The app's map: Home, then the modules (Accounts, Prospecting, Engage, Pipeline, Insights, Admin) › page.
// Used by the top bar (trail and sibling pages), the hub pages and the command palette.

import {
  Activity, BarChart3, Brain, BriefcaseBusiness, Building2, CalendarRange, ClipboardCheck, Compass, FileSpreadsheet, Gauge, Handshake, Icon, Import, LayoutDashboard, Lightbulb, ListChecks, Mail, MousePointerClick, Network, Plug, ScanSearch, Send, Settings2, Shapes, SlidersHorizontal, Sunrise, TrendingUp, UserCog, UsersRound, Workflow,
} from "lucide-react";

export type Counts = { review: number; handoffs: number; tasks: number };
export type Icon = React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
/**
 * `extra` pages are hidden from menus until a Super Admin switches them on for the client; they still open by address.
 * `superAdmin` pages are listed only in Super Admin mode (the page itself checks again on the server).
 */
export type NavPage = { href: string; label: string; blurb: string; icon: Icon; count?: keyof Counts; extra?: boolean; superAdmin?: boolean };
export type NavSection = { key: string; label: string; blurb: string; icon: Icon; items: NavPage[] };

export const IMPORT_PAGES: NavPage[] = [
  { href: "/import/upload", label: "Upload CSV", blurb: "Map columns, preview, import", icon: FileSpreadsheet },
  { href: "/import/describe", label: "Describe companies", blurb: "Find companies from a description", icon: ScanSearch },
  { href: "/import/lookalikes", label: "Lookalikes", blurb: "Companies like one website", icon: Shapes, extra: true },
  { href: "/import/apollo", label: "Website visitors", blurb: "Companies visiting your website", icon: MousePointerClick },
];

// The product's modules. Every page keeps its address; modules only group them.
export const SECTIONS: NavSection[] = [
  {
    key: "accounts", label: "Accounts", blurb: "Every company, its people and the signals behind it", icon: Building2,
    items: [
      { href: "/accounts", label: "Companies", blurb: "Every company: filter, sort, table or priority map", icon: Building2 },
      { href: "/people", label: "People", blurb: "The buying group at each company", icon: UsersRound },
      { href: "/accounts/coverage", label: "Coverage", blurb: "Buying groups by role: who is found, contacted, engaged", icon: Network, extra: true },
      { href: "/signals", label: "Signals", blurb: "Buying events, with sources", icon: Activity, extra: true },
    ],
  },
  {
    key: "prospecting", label: "Prospecting", blurb: "Find new companies and bring them in", icon: Compass,
    items: [
      { href: "/import", label: "All ways in", blurb: "Every way to bring companies in", icon: Import },
      ...IMPORT_PAGES,
      { href: "/discover", label: "Market signals", blurb: "New companies and rising industries", icon: TrendingUp, extra: true },
    ],
  },
  {
    // Outreach and what follows it (hand-offs, deals, tasks) are one area: fewer places to look.
    key: "engage", label: "Engage", blurb: "Today's work, approvals, conversations, hand-offs and deals", icon: Send,
    items: [
      { href: "/work/today", label: "Today", blurb: "Replies, approvals, follow-ups and hot companies", icon: Sunrise },
      { href: "/review", label: "Approvals", blurb: "Drafts and decisions waiting for you", icon: ClipboardCheck, count: "review" },
      { href: "/outreach", label: "Emails", blurb: "Sequences, sent emails and replies", icon: Mail },
      { href: "/handoffs", label: "Hand-offs", blurb: "Companies ready for a rep", icon: Handshake, count: "handoffs" },
      { href: "/crm/opportunities", label: "Deals", blurb: "Open deals by stage", icon: BriefcaseBusiness },
      { href: "/crm/tasks", label: "Tasks", blurb: "Due and overdue work", icon: ListChecks, count: "tasks" },
    ],
  },
  {
    key: "insights", label: "Insights", blurb: "How the program is doing", icon: BarChart3,
    items: [
      { href: "/overview", label: "Program overview", blurb: "Coverage, pipeline and results", icon: LayoutDashboard },
      { href: "/overview/weekly", label: "Weekly report", blurb: "This week on one page, ready to print or share", icon: CalendarRange },
      { href: "/analytics", label: "What's working", blurb: "What the team approves, where companies stop, cost per email", icon: Lightbulb },
      { href: "/pipeline", label: "Behind the scenes", blurb: "What the brain did and why", icon: Workflow, extra: true },
    ],
  },
  {
    key: "admin", label: "Admin", blurb: "Connections, brain, team and settings", icon: Settings2,
    items: [
      { href: "/admin", label: "Overview", blurb: "Workspace settings in one place", icon: Gauge },
      { href: "/admin/integrations", label: "Integrations", blurb: "Every connection, its status and last sync", icon: Plug, superAdmin: true },
      { href: "/brain", label: "Account Brain", blurb: "What the client sells and to whom", icon: Brain },
      { href: "/settings", label: "Settings", blurb: "Seller pack, senders, knowledge", icon: SlidersHorizontal },
      { href: "/team", label: "Team & Access", blurb: "People, clients, system health (Super Admin)", icon: UserCog, superAdmin: true },
    ],
  },
];

export const isOn = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

/** Who is looking: whether they can switch Super Admin mode on, and whether it is on. */
export type NavViewer = { can: boolean; on: boolean };

/**
 * The pages to list. Extras only when switched on for the client; Super Admin pages only in Super
 * Admin mode. The page being viewed always stays listed (a Super Admin page only for someone who
 * can switch the mode on), so the current tab never disappears under you.
 */
export const shown = (items: NavPage[], extras: boolean, path?: string, viewer?: NavViewer) =>
  items.filter((p) => {
    const here = path != null && isOn(path, p.href);
    if (p.extra && !extras && !here) return false;
    if (p.superAdmin && !viewer?.on && !(viewer?.can && here)) return false;
    return true;
  });

/** Where a path sits in the map: the area, the section and the page, for the trail. */
export function locate(path: string): { area: "home" | "import" | "work"; section?: NavSection; page?: NavPage } {
  if (path === "/") return { area: "home" };
  const sectionKey = path.match(/^\/work\/([^/]+)/)?.[1];
  for (const s of SECTIONS) {
    // The most specific page wins (/import/upload is Upload CSV, not "All ways in").
    const page = s.items.filter((p) => isOn(path, p.href)).sort((a, b) => b.href.length - a.href.length)[0];
    if (page || s.key === sectionKey) return { area: "work", section: s, page };
  }
  return { area: "work" };
}

/** Where a section card goes: straight to the page when the section has one, else the section's hub. */
export const sectionHref = (s: NavSection) => s.items[0].href;
