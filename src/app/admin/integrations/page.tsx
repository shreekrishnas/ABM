import { SuperAdminNeeded } from "@/components/super-admin-needed";
import Link from "next/link";
import { SearchField } from "@/components/layout/client";
import { Fragment } from "react";
import { ago } from "@/components/ui";
import { Page, PageHead } from "@/components/layout/frame";
import { integrations, type IntegrationState } from "@/lib/admin/integrations";
import { INTEGRATION_KEYS, integrationKeyStates } from "@/lib/integration-keys";
import { aiPause } from "@/lib/admin/ai-pause";
import { getMe, superAdminGate } from "@/lib/me";
import { IntegrationCard } from "./card";
import { notFound } from "next/navigation";

export const metadata = { title: "Integrations" };
export const dynamic = "force-dynamic";

const STATE: Record<IntegrationState, { word: string; cls: string }> = {
  connected: { word: "On", cls: "ok" },
  paused: { word: "Waiting", cls: "warn" },
  setup: { word: "Needs a key", cls: "info" },
  off: { word: "Off", cls: "off" },
  planned: { word: "Coming soon", cls: "off" },
  sample: { word: "Sample data", cls: "warn" },
};

// Which card each key set belongs to (the visitor sync follows Apollo's key and switch).
const CARD_KEYS: Record<string, string> = { openrouter: "openrouter", search: "search", apollo: "apollo", email: "email" };

// Grouped by what they are for; what stops working when each is off, in plain words.
const GROUPS: { label: string; keys: string[] }[] = [
  { label: "Email", keys: ["email"] },
  { label: "Data & research", keys: ["openrouter", "search", "apollo", "visitors-sync"] },
  { label: "Website", keys: ["tracking"] },
  { label: "CRM & alerts", keys: ["hubspot", "slack"] },
];
const IF_OFF: Record<string, string> = {
  email: "Approved emails can't be sent.",
  openrouter: "No research, scoring or drafts.",
  search: "Research can't find news or company pages.",
  apollo: "No contact lookup or website visitors.",
  "visitors-sync": "Website visitors stop updating.",
  tracking: "Visits to your site aren't recorded.",
  hubspot: "Nothing syncs with the CRM.",
  slack: "No alerts when something stops.",
};

/** Every connection in one place: a switch to turn it on or off, and its keys typed in place. */
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = (await searchParams).q?.trim().toLowerCase() ?? "";
  const [list, keys, paused, me] = await Promise.all([integrations(), integrationKeyStates(), aiPause(), getMe()]);
  // Super Admins only. A Super Admin in User mode is one switch away; everyone else gets "not found".
  const gate = superAdminGate(me);
  if (gate === "switch") return <SuperAdminNeeded title="Integrations" />;
  if (gate === "hidden" || !me?.superAdmin) notFound();
  const canEdit = Boolean(me?.fullSuperAdmin);
  const live = list.filter((i) => i.state === "connected").length;
  const cards = list.map((i) => {
    const spec = INTEGRATION_KEYS.find((s) => s.key === CARD_KEYS[i.key]);
    const k = spec ? keys.get(spec.key) : undefined;
    // A switch only where there is something to switch: OpenRouter follows the AI pause; the others their own setting.
    const on = !spec || !k ? null : spec.key === "openrouter" ? k.ready && !paused : k.ready && k.enabled;
    const state: IntegrationState = k && !k.ready && i.state !== "sample" ? "setup" : spec && k && k.ready && !k.enabled && spec.key !== "openrouter" ? "off" : spec?.key === "search" && on && !keys.get("openrouter")?.ready ? "paused" : i.state;
    // Web search reads pages with the AI: on, but waiting, until OpenRouter has its key.
    const waitsForAi = spec?.key === "search" && on && !keys.get("openrouter")?.ready;
    const technical = /[A-Z]{3,}_[A-Z_]+/.test(i.detail);
    let detail = spec && k && !k.ready ? "Add the key to switch this on." : technical ? (i.key === "visitors-sync" ? "Follows Apollo: works once Apollo has its key and is on." : "") : i.detail;
    if (waitsForAi) detail = "Also needs the OpenRouter key: the AI reads the pages search finds.";
    const bad = state !== "connected" && state !== "sample" && i.state !== "planned";
    if (bad && IF_OFF[i.key]) detail = `${IF_OFF[i.key]} ${detail}`.trim();
    return { key: i.key, bad, hit: !q || `${i.name} ${i.detail}`.toLowerCase().includes(q), el: (
            <IntegrationCard
              key={i.key}
              id={spec?.key ?? i.key}
              name={i.name}
              what={i.what}
              state={STATE[state].cls}
              stateWord={spec?.key === "openrouter" && state === "paused" ? "Paused" : !spec && state === "setup" ? "Not set up" : STATE[state].word}
              detail={detail}
              last={i.lastLabel ? (i.last ? `${i.lastLabel} ${ago(i.last)}` : `${i.lastLabel}: never`) : ""}
              note={spec?.note}
              on={on}
              ready={k?.ready ?? false}
              fields={k?.fields ?? []}
              anyOf={spec?.anyOf}
              canEdit={canEdit}
            />
    ) };
  });
  const seen = new Set(GROUPS.flatMap((g) => g.keys));
  const groups = [...GROUPS, { label: "Other", keys: list.map((i) => i.key).filter((k) => !seen.has(k)) }]
    .map((g) => ({ label: g.label, items: cards.filter((c) => c.hit && g.keys.includes(c.key)).sort((x, y) => Number(y.bad) - Number(x.bad)) }))
    .filter((g) => g.items.length)
    .sort((x, y) => Number(y.items.some((c) => c.bad)) - Number(x.items.some((c) => c.bad)));
  const attention = cards.filter((c) => c.bad).length;
  return (
    <Page className="ig2">
      <PageHead index="h2.ig2-h" eyebrow="Admin" title="Integrations" sub={`${live} of ${list.length} on${attention ? ` · ${attention} need${attention === 1 ? "s" : ""} attention` : ""}${canEdit ? "" : " · read only"}`} help={canEdit ? "Keys are stored encrypted." : undefined} />
      <div className="pf-bar2 ig7-bar">
        <SearchField placeholder="Find a service" />
        <span className="pf-bar2-r"><span className="pf-count tnum">{groups.reduce((n, g) => n + g.items.length, 0)} shown</span>{q && <Link href="/admin/integrations" className="co7-reset">Reset</Link>}</span>
      </div>
      {groups.length === 0 && <p className="muted text-sm">No service matches.</p>}
      <div className="ig2-groups">
      {groups.map((g) => (
        <section key={g.label} className={g.items.length > 1 ? "ig2-grp wide" : "ig2-grp"} aria-label={g.label}>
          <h2 className="ig2-h">{g.label}{g.items.some((c) => c.bad) && <span className="ig2-att">Needs attention</span>}</h2>
          <div className="ig-grid">{g.items.map((c) => <Fragment key={c.key}>{c.el}</Fragment>)}</div>
        </section>
      ))}
      </div>
    </Page>
  );
}
