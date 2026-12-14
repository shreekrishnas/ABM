import { ArrowRight, Building2, Check, ShieldAlert } from "lucide-react";
import { resolveScope } from "@/lib/scope";
import { accountCards } from "@/lib/clients";
import { switchClientAction } from "../login/actions";
import { EmptyState } from "@/components/kit";
import { AccountLogo } from "@/components/account-logo";
import { AccountSearch } from "./search";
import { ago } from "@/components/ui";

export const metadata = { title: "Clients" };

/** Every client account this person can open, one card each. Opening one makes it the active workspace. */
export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { denied } = await searchParams;
  const scope = await resolveScope();
  const cards = await accountCards(scope);
  const active = scope?.active && scope.ids?.length === 1 ? scope.active : null;

  return (
    <div className="page-enter ac">
      <header className="ac-head">
        <div className="min-w-0">
          <h1>Clients</h1>
          <p>{cards.length === 1 ? "The client you work on." : `${cards.length} clients you work on. Each one is its own workspace: its companies, people, emails and reports stay inside it.`}</p>
        </div>
        {cards.length > 1 && (
          <form action={switchClientAction.bind(null, "all", "/")}>
            <button type="submit" className={`btn btn-secondary${active ? "" : " ac-all-on"}`}>{active ? "View all my clients together" : <><Check size={15} /> Viewing all my clients</>}</button>
          </form>
        )}
      </header>

      {denied && (
        <div className="ac-denied" role="alert"><ShieldAlert size={16} aria-hidden /> You don&apos;t have access to that client.</div>
      )}

      {cards.length === 0 ? (
        <EmptyState icon={<Building2 size={20} />} title="No clients yet" text="No client is assigned to you yet." />
      ) : (
        cards.length >= 5 ? (
          // Many clients: a table to scan and compare (cards stop working past a handful).
          <AccountSearch total={cards.length} rows head={<div className="ac-th" aria-hidden><span>Client</span><span>Companies</span><span>Waiting</span><span>Last activity</span><span /></div>}>
            {cards.map((c) => (
              <li key={c.id} className={`ac-row${active === c.id ? " on" : ""}`} data-name={c.name.toLowerCase()}>
                <span className="ac-rn"><AccountLogo name={c.name} url={c.logoUrl} className="ac-av sm" /><span className="min-w-0"><b>{c.name}</b>{active === c.id && <span className="ac-badge">Open now</span>}</span></span>
                <span className="tnum" data-l="Companies">{c.companies.toLocaleString()}</span>
                <span className="tnum" data-l="Waiting">{c.toApprove + c.decisions ? <b className="ac-wait">{(c.toApprove + c.decisions).toLocaleString()}</b> : 0}</span>
                <span className="muted" data-l="Last activity">{c.lastActivity ? ago(c.lastActivity) : "—"}</span>
                <form action={switchClientAction.bind(null, c.id, "/")}>
                  <button type="submit" className="btn btn-secondary btn-sm">{active === c.id ? "Go to dashboard" : "Open client"} <ArrowRight size={14} /></button>
                </form>
              </li>
            ))}
          </AccountSearch>
        ) : (
        <AccountSearch total={cards.length}>
          {cards.map((c) => (
            <li key={c.id} className={`ac-card${active === c.id ? " on" : ""}`} data-name={c.name.toLowerCase()}>
              <div className="ac-top">
                <AccountLogo name={c.name} url={c.logoUrl} className="ac-av" />
                <div className="min-w-0">
                  <h2>{c.name}</h2>
                  {active === c.id && <span className="ac-badge">Open now</span>}
                </div>
              </div>
              <p className="ac-stats"><span><b className="tnum">{c.companies.toLocaleString()}</b> companies</span><span><b className="tnum">{(c.toApprove + c.decisions).toLocaleString()}</b> waiting</span>{c.lastActivity && <span>active {ago(c.lastActivity)}</span>}</p>
              <p className="ac-desc">{c.description ?? "No description yet. Add one in the Account Brain."}</p>
              <div className="ac-foot">
                <form action={switchClientAction.bind(null, c.id, "/")}>
                  <button type="submit" className="btn btn-primary btn-sm">{active === c.id ? "Go to dashboard" : "Open client"} <ArrowRight size={14} /></button>
                </form>
              </div>
            </li>
          ))}
        </AccountSearch>
        )
      )}
    </div>
  );
}
