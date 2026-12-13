// Where people are held while maintenance mode is on (see src/lib/maintenance.ts). The root
// layout draws the updates screen itself; this page only gives the address something to show.
import { redirect } from "next/navigation";
import { maintenanceOn } from "@/lib/maintenance";
import { getMe } from "@/lib/me";

export const metadata = { title: "Updates in progress" };

export default async function MaintenancePage() {
  if (!maintenanceOn() || (await getMe())?.canSuperAdmin) redirect("/");
  return null;
}
