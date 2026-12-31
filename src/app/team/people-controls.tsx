"use client";

import { askConfirm } from "@/components/v7-dialog";
// Small controls for the People table: a role picker that saves on change, an "add client"
// picker, and a ⋯ menu for the less common actions.

import { useState, useTransition } from "react";
import { V7Dialog } from "@/components/v7-dialog";
import { toast } from "@/components/client";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Plus, X } from "lucide-react";
import { ROLE_HELP, type Role } from "@/lib/roles";
import { setAssignmentAction, setRoleAction, setUserStatusAction, signOutEverywhereAction, updateUserAction } from "./actions";

const ROLE_OPTS = [["owner", "Owner"], ["manager", "Manager"], ["rep", "Rep"], ["viewer", "Viewer"]] as const;

export function ClientChip({ userId, userName, clientId, clientName, role, superAdmin }: { userId: string; userName: string; clientId: string; clientName: string; role: string; superAdmin: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const setRole = (r: string) => start(async () => {
    const fd = new FormData();
    fd.set("userId", userId); fd.set("clientId", clientId); fd.set("role", r);
    const res = await setRoleAction(null, fd);
    setMsg(res && !res.ok ? res.message : null);
    router.refresh();
  });
  const unassign = async () => {
    if (!(await askConfirm(`Remove ${userName} from ${clientName}?`, "Remove"))) return;
    start(async () => { await setAssignmentAction(userId, clientId, false); router.refresh(); });
  };
  return (
    <span className={`pp-chip${pending ? " busy" : ""}`} title={msg ?? undefined}>
      <span className="pp-chip-name">{clientName}</span>
      {!superAdmin && (
        <select value={role} onChange={(e) => setRole(e.target.value)} disabled={pending} aria-label={`${userName}'s role in ${clientName}`} title={msg ?? ROLE_HELP[role as Role]}>
          {ROLE_OPTS.map(([v, l]) => <option key={v} value={v} title={ROLE_HELP[v]}>{l}</option>)}
        </select>
      )}
      <button type="button" className="pp-chip-x" onClick={unassign} disabled={pending} aria-label={`Remove ${userName} from ${clientName}`}><X size={12} /></button>
    </span>
  );
}

export function AddClient({ userId, options, disabled }: { userId: string; options: { id: string; name: string }[]; disabled?: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!options.length) return null;
  return (
    <label className={`pp-add${pending ? " busy" : ""}`}>
      <Plus size={12} aria-hidden />
      <select value="" disabled={disabled || pending} aria-label="Add to a client" onChange={(e) => { const id = e.target.value; if (id) start(async () => { await setAssignmentAction(userId, id, true); router.refresh(); }); }}>
        <option value="">Add client</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}

export function RowMenu({ userId, userName, userEmail, status, canSignOut, children }: { userId: string; userName: string; userEmail: string; status: string; canSignOut: boolean; children?: React.ReactNode }) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); setEditing(false); setMsg(null); };
  const router = useRouter();
  const run = async (fn: () => Promise<{ ok: boolean; message: string } | unknown>, ask?: string) => {
    if (ask) { setOpen(false); if (!(await askConfirm(ask))) return; }
    start(async () => {
      const r = (await fn()) as { ok?: boolean; message?: string } | undefined;
      if (r && r.ok === false && r.message) toast({ ok: false, message: r.message });
      setOpen(false);
      router.refresh();
    });
  };
  const save = (fd: FormData) => start(async () => {
    const r = await updateUserAction(userId, null, fd);
    setMsg(r?.ok ? null : r?.message ?? "Something went wrong");
    if (r?.ok) { setEditing(false); setOpen(false); router.refresh(); }
  });
  const active = status === "active";
  return (
    <>
      <button type="button" className="pp-menu-btn" aria-haspopup="dialog" aria-label={`More for ${userName}`} onClick={() => setOpen(true)}><MoreHorizontal size={16} /></button>
      <V7Dialog open={open} onClose={close} title={userName}>
      <div className="v7-rows pp-menu-pop" role="menu">
        {editing ? (
          <form className="pp-edit" action={save}>
            <label>Name<input name="name" className="glass-input" defaultValue={userName} required maxLength={120} /></label>
            <label>Google work email<input name="email" type="email" className="glass-input" defaultValue={userEmail} required /></label>
            <label className="pp-check"><input type="checkbox" name="resetGoogle" /> Let them link a different Google account</label>
            <p className="muted text-xs">Changing the email signs them out everywhere.</p>
            {msg && <p className="tm-warn text-xs" role="alert">{msg}</p>}
            <span className="inline-flex gap-1"><button type="submit" className="btn btn-primary btn-sm" disabled={pending}>Save</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button></span>
          </form>
        ) : (
          <>
            {status !== "removed" && <button type="button" role="menuitem" disabled={pending} onClick={() => setEditing(true)}>Edit details</button>}
            {active && children}
            {canSignOut && active && <button type="button" role="menuitem" disabled={pending} onClick={() => run(() => signOutEverywhereAction(userId), `Sign ${userName} out on every device?`)}>Sign out everywhere</button>}
            {active
              ? <button type="button" role="menuitem" disabled={pending} onClick={() => run(() => setUserStatusAction(userId, "inactive"), `Deactivate ${userName}? They're signed out at once and can't sign in until reactivated. Their clients and roles are kept.`)}>Deactivate</button>
              : <button type="button" role="menuitem" disabled={pending} onClick={() => run(() => setUserStatusAction(userId, "active"))}>{status === "removed" ? "Restore access" : "Reactivate"}</button>}
            {status !== "removed" && <button type="button" role="menuitem" className="danger" disabled={pending} onClick={() => run(() => setUserStatusAction(userId, "removed"), `Remove ${userName} from the team? They're signed out at once and lose their client access and Super Admin. Their history is kept.`)}>Remove from team</button>}
          </>
        )}
      </div>
      </V7Dialog>
    </>
  );
}
