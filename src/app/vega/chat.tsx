"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, RotateCcw, Send, Star, X } from "lucide-react";
import type { Answer } from "@/lib/assistant/run";
import { askVega, confirmVegaProposal, dismissVegaProposal, listVegaSavedQuestions, removeVegaSavedQuestion, saveVegaQuestion, vegaReady, vegaThisWeek, type VegaMessage } from "./actions";
import { RETRY_TEXT, THIS_WEEK_STILL_WORKS, waitWords, type VegaReadiness } from "@/lib/agent/vega-ready";
import type { Proposal } from "@/lib/agent/proposals";

const STARTERS = (company: string | null) =>
  company
    ? [`Why is ${company} a priority?`, `Who is in ${company}'s buying group, and who is missing?`, `Research ${company} again`]
    : ["What changed in the last 24 hours?", "Show me the strongest emails to approve", "Which companies should we focus on this week, and why?"];

function refHref(r: Answer["references"][number]) {
  if (r.type === "company") return `/accounts/${r.id}`;
  if (r.type === "review") return `/review?pick=${r.id}`;
  if (r.type === "client") return `/team/client/${encodeURIComponent(r.id)}`;
  if (r.type === "error") return "/team?tab=system";
  return null;
}

function AnswerView({ a }: { a: Answer }) {
  return (
    <div className="jv-answer">
      <b className="jv-a-title">{a.title}</b>
      {a.facts.length > 0 && <dl className="jv-a-facts">{a.facts.map((f, i) => <div key={i}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}
      <p>{a.summary}</p>
      {a.confirmed.length > 0 && <div className="jv-a-sec ok"><span>Confirmed</span><ul>{a.confirmed.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {a.possible.length > 0 && <div className="jv-a-sec maybe"><span>Possible, needs checking</span><ul>{a.possible.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {a.unknown.length > 0 && <div className="jv-a-sec unk"><span>Unknown</span><ul>{a.unknown.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {a.recommendedAction && <p className="jv-a-next"><b>Suggested next step:</b> {a.recommendedAction}</p>}
      {a.references.length > 0 && (
        <div className="jv-a-refs">{a.references.map((r, i) => { const h = refHref(r); return h ? <Link key={i} href={h}>{r.label}</Link> : <span key={i}>{r.label}</span>; })}</div>
      )}
    </div>
  );
}

/** A change Vega proposed. Nothing happens until the person confirms; the result is the real outcome. */
function ProposalCard({ p, clientId }: { p: Proposal; clientId: string }) {
  const [state, setState] = useState<{ status: string; outcome: string | null }>({ status: p.status, outcome: p.outcome ?? null });
  const [pending, start] = useTransition();
  const router = useRouter();
  const open = state.status === "awaiting_approval";
  return (
    <div className={`jv-prop ${state.status}`}>
      <div className="jv-prop-what"><b>{p.summary}</b><small>{p.costUsd ? `about $${p.costUsd.toFixed(2)}` : "free"} · {p.reversible ? "can be undone" : "can't be undone"}</small></div>
      {open ? (
        <div className="jv-prop-btns">
          <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => start(async () => { const r = await confirmVegaProposal(clientId, p.id); setState({ status: r.ok ? "done" : r.status === "refused" ? "cancelled" : "failed", outcome: r.message }); router.refresh(); })}>{pending ? "Working…" : "Confirm"}</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => start(async () => { await dismissVegaProposal(clientId, p.id); setState({ status: "cancelled", outcome: "Dismissed" }); })}>Dismiss</button>
          {p.tool === "approve_drafts" && <Link href="/review?type=draft_approval" className="jv-prop-alt" prefetch={false}>Review each in Approvals instead</Link>}
        </div>
      ) : <span className="jv-prop-out">{state.outcome ?? (state.status === "cancelled" ? "Dismissed" : state.status)}</span>}
    </div>
  );
}

/**
 * `embedded`: inside the Vega panel on another page. The conversation stays where the person is
 * (no jump to /vega); `onConversation` lets the panel keep its "full workspace" link current, and
 * `weekSlot` is the place in the panel's header where the "This week" button goes.
 */
export function VegaChat({ clientId, clientName, accountId, accountName, conversationId, initial, embedded = false, onConversation, weekSlot, nav }: { clientId: string; clientName: string; accountId: string | null; accountName: string | null; conversationId: string | null; initial: VegaMessage[]; embedded?: boolean; onConversation?: (id: string) => void; weekSlot?: HTMLElement | null; nav?: ReactNode }) {
  const [messages, setMessages] = useState<VegaMessage[]>(initial);
  const [conv, setConv] = useState(conversationId);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null); // the question to try again
  const [ready, setReady] = useState<VegaReadiness | null>(null);
  const [waiting, setWaiting] = useState<{ kind: "ask" | "week"; since: number } | null>(null);
  const [, tick] = useState(0);
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [saved, setSaved] = useState<{ id: string; text: string }[]>([]);
  const loadSaved = () => listVegaSavedQuestions(clientId).then(setSaved).catch(() => setSaved([]));
  // If the check itself fails, behave as before: offer the questions and let the answer say what went wrong.
  const checkReady = () => vegaReady(clientId).then(setReady).catch(() => setReady({ ready: true, message: null }));
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, pending]);
  useEffect(() => { loadSaved(); checkReady(); }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setMessages(initial); setConv(conversationId); }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps
  // The wait line counts up once a second while an answer is on its way.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [waiting]);
  const off = ready?.ready === false;

  const started = (id: string) => {
    if (conv) return;
    setConv(id);
    onConversation?.(id);
    if (!embedded) router.replace(`/vega?${new URLSearchParams({ c: clientId, conv: id, ...(accountId ? { a: accountId } : {}) })}`, { scroll: false });
  };
  const thisWeek = () => {
    if (pending) return;
    setError(null);
    setFailed(null);
    setWaiting({ kind: "week", since: Date.now() });
    start(async () => {
      const r = await vegaThisWeek({ clientId, conversationId: conv });
      setWaiting(null);
      if (!r.ok) { setError(r.error); return; }
      setMessages((m) => [...m, { id: `local-${Date.now()}`, role: "user", content: "This week", answer: null, tools: [], proposals: [], ms: null, at: new Date().toISOString() }, r.message]);
      started(r.conversationId);
    });
  };
  const star = (q: string) => start(async () => { const r = await saveVegaQuestion(clientId, q); if (!r.ok && r.error) setError(r.error); await loadSaved(); });
  const unstar = (id: string) => start(async () => { await removeVegaSavedQuestion(clientId, id); await loadSaved(); });

  /** `again`: the question is already on screen from the failed try; don't show it twice. */
  const send = (q: string, again = false) => {
    const question = q.trim();
    if (!question || pending || off) return;
    setError(null);
    setFailed(null);
    if (!again) {
      setText("");
      setMessages((m) => [...m, { id: `local-${Date.now()}`, role: "user", content: question, answer: null, tools: [], proposals: [], ms: null, at: new Date().toISOString() }]);
    }
    setWaiting({ kind: "ask", since: Date.now() });
    start(async () => {
      const r = await askVega({ clientId, conversationId: conv, accountId, question });
      setWaiting(null);
      if (!r.ok) {
        setError(r.error);
        if (r.error === RETRY_TEXT) setFailed(question);
        else checkReady(); // AI may have been paused since the panel opened
        return;
      }
      setMessages((m) => [...m, r.message]);
      started(r.conversationId);
    });
  };

  const week = <button type="button" className="btn btn-secondary btn-sm jv-pillbtn jv-week" onClick={thisWeek} disabled={pending} title="What happened in the last 7 days, counted from the records (no AI, free)"><CalendarDays size={13} /> This week</button>;

  return (
    <section className={`jv-chat${embedded ? " jv-flat" : " jv-card"}`} aria-label={`Conversation with Vega about ${accountName ?? clientName}`}>
      {embedded ? (weekSlot ? createPortal(week, weekSlot) : <div className="jv-flat-h">{week}</div>) : (
        <div className="jv-card-h">
          <h2>Ask Vega</h2>
          {accountName && <span className="jv-about">About {accountName}</span>}
          <div className="jv-h-tools">{week}{nav}</div>
        </div>
      )}
      {saved.length > 0 && !off && (
        <div className="jv-saved" aria-label="Saved questions">
          {saved.map((q) => (
            <span key={q.id} className="jv-saved-q">
              <button type="button" onClick={() => send(q.text)} disabled={pending} title="Ask again">{q.text}</button>
              <button type="button" className="jv-saved-x" onClick={() => unstar(q.id)} aria-label={`Remove saved question: ${q.text}`}><X size={11} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="jv-msgs" aria-live="polite">
        {messages.length === 0 && off && ready && (
          <p className="jv-off jv-off-empty" role="status"><i className="jv-dot idle" aria-hidden /><span><b>{ready.message}</b> {THIS_WEEK_STILL_WORKS}</span></p>
        )}
        {messages.length === 0 && !off && (
          <div className="jv-empty">
            <p>Ask about your accounts. Answers come from the records, with their sources linked.</p>
            {ready && <div className="jv-starters">{STARTERS(accountName).map((s) => <button key={s} type="button" className="jv-starter" onClick={() => send(s)} disabled={pending}>{s}</button>)}</div>}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`jv-msg ${m.role}`}>
            {m.role === "user" ? <p>{m.content}{m.content !== "This week" && !saved.some((q) => q.text === m.content) && <button type="button" className="jv-star" onClick={() => star(m.content)} aria-label="Save this question" title="Save this question"><Star size={12} /></button>}</p> : m.answer ? <AnswerView a={m.answer} /> : <p>{m.content}</p>}
            {m.role === "assistant" && m.proposals.length > 0 && <div className="jv-props">{m.proposals.map((p) => <ProposalCard key={p.id} p={p} clientId={clientId} />)}</div>}
            {m.role === "assistant" && m.tools.length > 0 && <small className="jv-tools">Looked at: {[...new Set(m.tools.map((t) => t.tool.replaceAll("_", " ")))].join(", ")}{m.ms ? ` · ${(m.ms / 1000).toFixed(1)} s` : ""}</small>}
          </div>
        ))}
        {waiting && <div className="jv-msg assistant jv-thinking" role="status">{waiting.kind === "week" ? "Counting from the records…" : waitWords((Date.now() - waiting.since) / 1000)}</div>}
        <div ref={end} />
      </div>
      {error && (
        <p className="jv-error" role="alert">
          {error}
          {failed && <button type="button" className="btn btn-secondary btn-sm jv-retry" onClick={() => send(failed, true)} disabled={pending}><RotateCcw size={13} aria-hidden /> Try again</button>}
        </p>
      )}
      <form className="jv-input" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} rows={2} maxLength={2000} placeholder={off ? "Questions need AI, which is off right now" : accountName ? `Ask about ${accountName}…` : "Ask about your accounts…"} aria-label="Your question" disabled={pending || off} />
        <button type="submit" className="btn btn-primary btn-sm" disabled={pending || off || !text.trim()} aria-label="Send"><Send size={15} /></button>
      </form>
      {off && ready && messages.length > 0 && (
        <p className="jv-off" role="status"><i className="jv-dot idle" aria-hidden /><span><b>{ready.message}</b> {THIS_WEEK_STILL_WORKS}</span></p>
      )}
      {embedded && <p className="jv-foot">Vega looks things up. Changes need your Confirm.</p>}
    </section>
  );
}
