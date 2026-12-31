"use client";

import { useEffect, useState } from "react";
import { ListTodo } from "lucide-react";
import { V7Dialog } from "@/components/v7-dialog";
import { ActionForm, SubmitButton } from "@/components/client";
import { createTaskAction } from "@/app/actions";

export type TaskTarget = { accountId?: string; contactId?: string; label?: string; title?: string; origin?: string };

/** Open the quick-add task window from anywhere: window.dispatchEvent(new CustomEvent("abm:task", { detail })). */
export function openTask(detail: TaskTarget) {
  window.dispatchEvent(new CustomEvent("abm:task", { detail }));
}

const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** New task (v7 pop-up): add a task about a company or person, from any page. */
export function QuickTask({ users }: { users: { id: string; name: string }[] }) {
  const [t, setT] = useState<TaskTarget | null>(null);
  const [due, setDue] = useState(day(1));
  useEffect(() => {
    const on = (e: Event) => { setT((e as CustomEvent<TaskTarget>).detail ?? {}); setDue(day(1)); };
    window.addEventListener("abm:task", on);
    return () => window.removeEventListener("abm:task", on);
  }, []);
  return (
    <V7Dialog open={Boolean(t)} onClose={() => setT(null)} title="New task">
      {t?.label && <p className="v7-sub v7-lead">About {t.label}</p>}
      <ActionForm action={async (s, fd) => { const r = await createTaskAction(s, fd); if (r?.ok) setT(null); return r; }} className="v7-form">
        {t?.accountId && <input type="hidden" name="accountId" value={t.accountId} />}
        {t?.contactId && <input type="hidden" name="contactId" value={t.contactId} />}
        <input type="hidden" name="origin" value={t?.origin ?? "manual"} />
        <label>Task<input name="title" defaultValue={t?.title ?? ""} maxLength={150} required /></label>
        <label>Due date<input type="date" name="dueAt" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <div className="v7-chips" role="group" aria-label="Quick due dates">
          {([["Today", 0], ["Tomorrow", 1], ["In 3 days", 3], ["Next week", 7]] as const).map(([l, n]) => (
            <button key={l} type="button" className={due === day(n) ? "on" : ""} aria-pressed={due === day(n)} onClick={() => setDue(day(n))}>{l}</button>
          ))}
        </div>
        <label>Notes<textarea name="body" rows={2} /></label>
        {users.length > 0 && (
          <label>Assign to
            <select name="assigneeId" defaultValue="">
              <option value="">Me</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        )}
        <SubmitButton className="btn btn-primary v7-submit">Add task</SubmitButton>
      </ActionForm>
    </V7Dialog>
  );
}

/** A button that opens the quick-add window for a company or person. */
export function AddTaskButton({ target, className = "btn btn-secondary btn-sm", children }: { target: TaskTarget; className?: string; children?: React.ReactNode }) {
  return <button type="button" className={className} onClick={() => openTask(target)} title="Add a task">{children ?? <><ListTodo size={14} /> Add task</>}</button>;
}
