"use server";

import type { ActionState } from "@/app/actions";
import { decider, logAction } from "@/lib/action-utils";

/** Read Apollo's sequence emails now (normally hourly). Reads only: nothing is sent. */
export async function syncApolloEmailsAction(): Promise<ActionState> {
  await logAction("emails.apollo_sync");
  const { activeSellerId } = await import("@/lib/scope");
  const sellerId = await activeSellerId();
  // The Apollo account belongs to one client: its emails are recorded for that client only.
  const { apolloOwnerClient } = await import("@/lib/web/apollo-sync");
  const owner = await apolloOwnerClient();
  if (sellerId !== owner) {
    const { baseDb } = await import("@/lib/db-base");
    const name = (await baseDb.client.findUnique({ where: { id: owner }, select: { name: true } }))?.name ?? owner;
    return { ok: false, message: `The Apollo account belongs to ${name}. Switch to ${name} to sync its emails.` };
  }
  const { apolloEmailsConfigured } = await import("@/lib/email/apollo-emails");
  if (!apolloEmailsConfigured()) return { ok: false, message: "Apollo isn't connected. Add the Apollo key in Admin → Integrations." };
  const { startJob } = await import("@/lib/jobs");
  return startJob("apollo_emails", { sellerId, createdBy: await decider(), label: "Sync emails from Apollo" });
}
