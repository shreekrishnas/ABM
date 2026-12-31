"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { locate, sectionHref, shown, type Counts } from "@/lib/nav";
import { NotificationBell } from "./NotificationBell";
import { JobsIndicator } from "./JobsIndicator";

/**
 * Top strip: breadcrumb (module › page), background jobs and notifications. The modules themselves are in the sidebar.
 * Everything opens in this tab; only the URL changes.
 */
export function AppNav({ counts, discover, sellerName, account, extras = true, superAdmin }: { counts: Counts; discover: number; sellerName: string; extras?: boolean; superAdmin?: { can: boolean; on: boolean }; account?: { name: string; many: boolean; choices: { id: string; name: string }[]; picked: string | null; everyClient: boolean } | null }) {
  const path = usePathname();

  const at = locate(path);
  // Home draws its own shell (rail + topbar).
  if (at.area === "home" || path.startsWith("/login")) return null;
  // One breadcrumb: module › page. The page's own header carries the title. Below a page (a
  // company, a person, a settings section) the last step is a link back up, not the current page.
  const below = Boolean(at.page && path !== at.page.href);
  const crumbs: { label: string; href: string }[] = [
    ...(at.section ? [{ label: at.section.label, href: sectionHref(at.section) }] : []),
    ...(at.page && at.page.label !== at.section?.label && at.page.href !== sectionHref(at.section!) ? [{ label: at.page.label, href: at.page.href }] : []),
  ];
  const pages = at.section ? shown(at.section.items, extras, path, superAdmin) : [];
  // The menu on the left lists every page, so the top bar no longer repeats the module's pages.
  const siblings: typeof pages = [];

  return (
    <header className="nav">
      <div className="nav-row">
        <nav className="nav-crumbs" aria-label="You are here">
          <ol>
            {account?.many ? (
              <>
                <li><Link href="/clients">Clients</Link></li>
                {path !== "/clients" && <li><ChevronRight size={13} aria-hidden /><Link href="/">{account.name}</Link></li>}
              </>
            ) : <li><Link href="/">Home</Link></li>}
            {crumbs.map((c, i) => (
              <li key={c.href + i}>
                <ChevronRight size={13} aria-hidden />
                {i === crumbs.length - 1 && !below ? <span aria-current="page" title={c.label}>{c.label}</span> : <Link href={c.href}>{c.label}</Link>}
              </li>
            ))}
          </ol>
        </nav>

        <div className="nav-tools">
          {/* Search, appearance and the Super Admin switch live in the rail and its workspace menu. */}
          <JobsIndicator />
          <NotificationBell />
        </div>
      </div>

      {siblings.length > 0 && (
        <nav className="nav-sub" aria-label="Pages here">
          {siblings.map((it) => {
            // The most specific sibling wins: /accounts/coverage lights Coverage, not Companies too.
            const on = it === at.page;
            const n = it.count ? counts[it.count] : 0;
            return (
              <Link key={it.href} href={it.href} className={`nav-page${on ? " on" : ""}`} aria-current={on ? (below ? "true" : "page") : undefined}>
                <it.icon size={15} strokeWidth={1.75} />
                {it.label}
                {n > 0 && <span className={`nav-count tnum${it.count === "review" ? " alert" : ""}`}>{n}</span>}
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}

