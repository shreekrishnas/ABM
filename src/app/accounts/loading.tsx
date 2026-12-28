"use client";
import { usePathname } from "next/navigation";
import { Bone, SkHead, SkTable, SkTabs, SkeletonPage } from "@/components/kit/skeleton";
import Generic from "../loading";
import Record from "./[id]/loading";

/** Which shape a page under /accounts waits as. A company record is caught here first, on its way
 *  to its own loading screen, so it gets the record shape here too (no jump between the two). */
export function accountsShape(path: string | null): "companies" | "record" | "generic" {
  if (path === "/accounts") return "companies";
  const rest = path?.match(/^\/accounts\/([^/]+)$/)?.[1];
  return rest && rest !== "coverage" && rest !== "export" ? "record" : "generic";
}

/** Companies: header, view tabs, the filter row and the table. */
export default function Loading() {
  const shape = accountsShape(usePathname());
  if (shape === "record") return <Record />;
  if (shape === "generic") return <Generic />;
  return (
    <SkeletonPage label="Companies">
      <SkHead actions={3} sub={false} />
      <SkTabs n={5} right />
      <div className="pf-bar2"><Bone w={84} h={30} r={8} /><Bone w={190} h={30} r={8} /><Bone w={130} h={30} r={8} /><Bone w={160} h={30} r={8} /><Bone w={150} h={30} r={8} /></div>
      <SkTable rows={9} cols={5} />
    </SkeletonPage>
  );
}
