"use client";

// A group header on Approvals: the shared reason, how many, and (for rule-outs and "right person?")
// one decision for the whole group. The first click lists who it applies to; groups over 10 need a
// second click. Then the batch waits 8 seconds behind Undo, like every one-click decision here.

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useUndo } from "@/components/kit";
import { toast } from "@/components/client";
import { decideGroupAction } from "../actions";
import { batchLabel, needsConfirm, type GroupAction } from "@/lib/review-groups";

export function GroupHead({ kind, reason, ids, names, actions }: { kind: string; reason: string; ids: string[]; names: string[]; actions: GroupAction[] }) {
  const hold = useUndo();
  const router = useRouter();
  const [, start] = useTransition();
  const [picked, setPicked] = useState<GroupAction | null>(null);
  const [held, setHeld] = useState(false);
  const n = ids.length;

  const send = (a: GroupAction) => {
    setHeld(true);
    hold(batchLabel(a.decision, n), async () => {
      const r = await decideGroupAction(ids, a.decision, reason);
      toast(r);
      start(() => router.refresh());
      return r;
    }, () => { setHeld(false); setPicked(null); });
  };
  const choose = (a: GroupAction) => {
    if (held) return;
    setPicked(a);
    if (!needsConfirm(n)) send(a); // small groups: listed and held behind Undo at once
  };

  return (
    <div className="rv2-ghead">
      <div className="rv2-gtop">
        {kind && <span className="rv2-gk">{kind}</span>}
        <h3 className="rv2-gt">{reason} <span className="rv2-gn tnum" aria-label={`${n} waiting`}>{n}</span></h3>
      </div>
      {actions.length > 0 && !held && !picked && (
        <div className="rv2-gact">
          {actions.map((a) => (
            <button key={a.decision} type="button" data-gkey={a.key} className={`btn btn-sm btn-secondary rv2-gbtn${a.destructive ? " out" : ""}`} onClick={() => choose(a)}>
              {a.label} <kbd>⇧{a.key.toUpperCase()}</kbd>
            </button>
          ))}
        </div>
      )}
      {picked && (
        <div className="rv2-gwho">
          <p>{held ? batchLabel(picked.decision, n) : `${picked.label}:`}</p>
          <ul>{names.map((x, i) => <li key={i}>{x}</li>)}</ul>
          {!held && (
            <div className="rv2-gact">
              <button type="button" data-gkey={picked.key} className={`btn btn-sm btn-secondary rv2-gbtn${picked.destructive ? " out" : ""}`} onClick={() => send(picked)}>Confirm {n}</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPicked(null)}>Cancel</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Shift+A / Shift+R press the matching group button of the group you are in: the one holding the
 * keyboard focus, else the one holding the open item. A / R / J / K stay per item.
 */
export function GroupKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, select, [contenteditable]")) return;
      const k = e.key.toLowerCase();
      if (k !== "a" && k !== "r") return;
      const group = t.closest?.("[data-group]") ?? document.querySelector("[data-group][data-current]");
      const b = group?.querySelector<HTMLButtonElement>(`.rv2-ghead [data-gkey="${k}"]:not([disabled])`);
      if (b) { e.preventDefault(); b.click(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
