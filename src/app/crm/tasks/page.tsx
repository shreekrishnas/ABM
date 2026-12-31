import Link from "next/link";
import { SearchField } from "@/components/layout/client";
import { peopleInView } from "@/lib/people";
import { CheckCircle2, Circle, ListTodo, Phone, Plus, Timer, UserPlus as Linkedin } from "lucide-react";
import { db } from "@/lib/db";
import { ActionButton, ActionForm, DoneButton, Modal, SubmitButton } from "@/components/client";
import { Badge, Card, Empty, ago, cx, date } from "@/components/ui";
import { Page, PageHead, Pager, Seg, Toolbar, ViewTabs } from "@/components/layout/frame";
import { Collapse } from "@/components/kit";
import { completeTasksAction, createTaskAction, setTaskStatusAction } from "../../actions";
import { getMe } from "@/lib/me";
import { SelectAllBox } from "@/app/accounts/filters";
import { PeekPanel, closeHref, peekHref } from "@/components/peek/panel";
import { ListKeys } from "@/components/peek/list-keys";

export const metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ view?: string; peek?: string; when?: string; who?: string; pg?: string; q?: string }> }) {
  const sp = await searchParams;
  const view = sp.view ?? "open";
  const keep = { view: sp.view, when: sp.when, who: sp.who };
  const me = await getMe();
  const now0 = new Date();
  const startToday = new Date(now0.getFullYear(), now0.getMonth(), now0.getDate());
  const endToday = new Date(startToday.getTime() + 86_400_000);
  const endWeek = new Date(startToday.getTime() + 7 * 86_400_000);
  const WHEN: Record<string, object> = {
    overdue: { dueAt: { lt: startToday } },
    today: { dueAt: { gte: startToday, lt: endToday } },
    week: { dueAt: { gte: endToday, lt: endWeek } },
    later: { OR: [{ dueAt: { gte: endWeek } }, { dueAt: null }] },
  };
  const when = sp.when && WHEN[sp.when] ? sp.when : null;
  const who = sp.who === "me" || sp.who === "none" ? sp.who : null;
  const whoWhere = who === "me" ? { assignee: { email: me?.email ?? "-" } } : who === "none" ? { assigneeId: null } : {};
  const open = { status: { in: ["todo", "in_progress"] as ("todo" | "in_progress")[] } };
  const counts = Object.fromEntries(await Promise.all(Object.entries(WHEN).map(async ([k, w]) => [k, await db.task.count({ where: { ...open, ...whoWhere, ...w } })] as const)));
  const doneCount = await db.task.count({ where: { status: "done", ...whoWhere } });
  const PER = 50;
  const pg = Math.max(1, Number(sp.pg) || 1);
  // Search: task title, company or owner.
  const term = sp.q?.trim() ?? "";
  const termWhere = term ? { AND: [{ OR: [{ title: { contains: term, mode: "insensitive" as const } }, { account: { name: { contains: term, mode: "insensitive" as const } } }, { assignee: { name: { contains: term, mode: "insensitive" as const } } }] }] } : {};
  const listWhere = view === "done" ? { status: "done" as const, ...whoWhere, ...termWhere } : { ...open, ...whoWhere, ...(when ? WHEN[when] : {}), ...termWhere };
  const total = await db.task.count({ where: listWhere });
  const openCount = Object.values(counts).reduce((a, b) => a + Number(b), 0);
  const q = (patch: Record<string, string | undefined>) => { const n = new URLSearchParams(Object.entries({ view: sp.view, when: sp.when, who: sp.who, q: sp.q, pg: undefined, ...patch }).filter(([, v]) => v) as [string, string][]); return `/crm/tasks${n.size ? `?${n}` : ""}`; };
  const [tasks, accounts, users] = await Promise.all([
    db.task.findMany({
      where: listWhere,
      include: { account: true, contact: true, assignee: true },
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      skip: (pg - 1) * PER,
      take: PER,
    }),
    db.account.findMany({ where: { mergedIntoId: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    peopleInView({ activeOnly: false }),
  ]);

  const sub = openCount
    ? <>{counts.overdue ? <><b className="tk-bad">{counts.overdue} overdue</b> · </> : null}{counts.today} due today · {openCount} open{who === "me" ? " for you" : ""}</>
    : "Nothing open";
  return (
    <Page>
      <ListKeys />
      <PeekPanel peek={sp.peek} close={closeHref("/crm/tasks", keep)} />
      <PageHead
        eyebrow="Engage"
        title="Tasks"
        sub={sub}
        actions={
          <Modal trigger={<><Plus size={16} /> New task</>} title="Create a task" eyebrow="Pipeline" triggerClass="btn btn-brand">
              <ActionForm action={createTaskAction} className="grid gap-3">
                <div><label className="field-label" htmlFor="tt">Title</label><input id="tt" name="title" required className="glass-input" /></div>
                <div><label className="field-label" htmlFor="tb">Details</label><textarea id="tb" name="body" className="glass-textarea" /></div>
                <div className="grid grid-cols-3 gap-3">
                  <div><label className="field-label" htmlFor="ta">Account</label><select id="ta" name="accountId" className="glass-select"><option value="">None</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
                  <div><label className="field-label" htmlFor="tu">Assignee</label><select id="tu" name="assigneeId" className="glass-select"><option value="">Unassigned</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
                  <div><label className="field-label" htmlFor="td">Due</label><input id="td" name="dueAt" type="date" className="glass-input" /></div>
                </div>
                <div className="flex justify-end"><SubmitButton>Create task</SubmitButton></div>
              </ActionForm>
          </Modal>
        }
      />
      <Toolbar
        views={<ViewTabs label="When" items={[
          { key: "open", label: "All open", n: openCount, href: q({ view: undefined, when: undefined }), on: view === "open" && !when },
          ...([["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["later", "Later"]] as const).map(([k, l]) => ({ key: k, label: l, n: Number(counts[k]), href: q({ view: undefined, when: k }), on: view === "open" && when === k })),
          { key: "done", label: "Done", n: doneCount, href: q({ view: "done", when: undefined }), on: view === "done" },
        ]} />}
      >
        <Seg label="Whose" items={[
          { key: "all", label: "Everyone", href: q({ who: undefined }), on: !who },
          { key: "me", label: "Mine", href: q({ who: "me" }), on: who === "me" },
          { key: "none", label: "Unassigned", href: q({ who: "none" }), on: who === "none" },
        ]} />
      </Toolbar>
      <div className="pf-bar2 tk7-bar">
        <SearchField placeholder="Find a task, company or owner" />
        <span className="pf-bar2-r"><span className="pf-count tnum">{total} shown</span>{term && <Link href={q({ q: undefined })} className="co7-reset">Reset</Link>}</span>
      </div>
      <ActionForm action={completeTasksAction}>
      {view !== "done" && tasks.length > 0 && <div className="tk-bulk"><label className="inline-flex items-center gap-2 text-xs"><SelectAllBox /> Select all</label><SubmitButton className="btn btn-secondary btn-sm"><CheckCircle2 size={14} /> Mark ticked done</SubmitButton></div>}
      <Card pad={false}>
        {tasks.length === 0 ? <Empty icon={<ListTodo size={20} />} title={view === "done" ? "Nothing completed yet" : "All caught up"} /> : (
          <ul>
            {/* A task marked done (or reopened) closes up; another view, filter or page swaps the list at once. */}
            <Collapse group={[view, when ?? "", who ?? "", pg].join("|")}>
            {tasks.map((t, i) => {
              const overdue = t.status !== "done" && t.dueAt && t.dueAt < startToday;
              const group = (x: typeof t) => x.status === "done" ? "" : !x.dueAt ? "Later" : x.dueAt < startToday ? "Overdue" : x.dueAt < endToday ? "Today" : x.dueAt < endWeek ? "This week" : "Later";
              const heading = group(t) && (i === 0 || group(tasks[i - 1]) !== group(t)) ? group(t) : null;
              const Icon = t.channel === "linkedin" ? Linkedin : t.channel === "call" ? Phone : Timer;
              return (
                <li key={t.id} className="tk-row">
                  {heading && <div className={`tk-h${heading === "Overdue" ? " bad" : ""}`}>{heading}</div>}
                  <div className="flex items-start gap-3 px-5 py-3.5">
                  {t.status !== "done" && <input type="checkbox" name="ids" value={t.id} aria-label={`Select ${t.title}`} className="mt-1.5" />}
                  {t.status === "done" ? (
                    <ActionButton action={setTaskStatusAction.bind(null, t.id, "todo")} className="btn btn-icon -mt-1.5 h-8 w-8" title="Reopen">
                      <CheckCircle2 size={18} style={{ color: "var(--success)" }} />
                    </ActionButton>
                  ) : (
                    <DoneButton action={setTaskStatusAction.bind(null, t.id, "done")} className="btn btn-icon -mt-1.5 h-8 w-8"><Circle size={18} /></DoneButton>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className={cx("text-sm font-semibold", t.status === "done" && "line-through opacity-60")} style={{ color: "var(--text-primary)" }}>{t.title}</div>
                    {t.body && <div className="secondary mt-0.5 line-clamp-2 text-xs">{t.body}</div>}
                    <div className="muted mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="inline-flex items-center gap-1"><Icon size={12} />{t.origin}</span>
                      {t.account && <Link href={peekHref("/crm/tasks", keep, "a", t.account.id)} scroll={false} className="hover:underline">{t.account.name}</Link>}
                      {t.contact && <Link href={peekHref("/crm/tasks", keep, "p", t.contact.id)} scroll={false} className="hover:underline">{t.contact.fullName}</Link>}
                      <span>{t.assignee?.name ?? "Unassigned"}</span>
                      <span>created {ago(t.createdAt)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {t.status === "todo" && <ActionButton action={setTaskStatusAction.bind(null, t.id, "in_progress")} className="btn btn-ghost btn-sm">Start</ActionButton>}
                    {overdue ? <Badge color="var(--danger)">due {date(t.dueAt)}</Badge> : t.dueAt ? <Badge color="var(--muted)">{date(t.dueAt)}</Badge> : null}
                  </div>
                  </div>
                </li>
              );
            })}
            </Collapse>
          </ul>
        )}
      </Card>
      </ActionForm>
      <Pager from={total ? (pg - 1) * PER + 1 : 0} to={Math.min(total, pg * PER)} total={total} prev={pg > 1 ? q({ pg: String(pg - 1) }) : undefined} next={pg * PER < total ? q({ pg: String(pg + 1) }) : undefined} />
    </Page>
  );
}
