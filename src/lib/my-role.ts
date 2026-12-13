// The signed-in person's role in the client they are working in, for page layout only:
// which default view to open ("Mine" for Reps) and which manager tools to offer in a ⋯ menu.
// It never grants anything: every action is checked again on the server (action-utils).

import { getMe } from "@/lib/me";
import { resolveScope } from "@/lib/scope";
import { atLeast, type Role } from "@/lib/roles";

export type Here = { id: string | null; role: Role; superAdmin: boolean };

export async function whoAmIHere(): Promise<Here> {
  const me = await getMe();
  // Local previews without sign-in act as an owner (production always requires sign-in).
  if (!me) return { id: null, role: "owner", superAdmin: false };
  if (me.superAdmin) return { id: me.id, role: "owner", superAdmin: true };
  const scope = await resolveScope();
  const roles = me.clients.filter((c) => !scope?.active || c.id === scope.active).map((c) => c.role);
  const role = roles.sort((a, b) => (atLeast(a, b) ? -1 : 1))[0] ?? "viewer";
  return { id: me.id, role, superAdmin: false };
}

/** "Mine" is the default for Reps; Managers and Owners start with everyone's work. */
export const defaultMine = (h: Here) => h.role === "rep" && h.id != null;
