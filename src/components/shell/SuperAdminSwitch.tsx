"use client";

import { Toggle } from "@/components/toggle";
import { switchModeAction } from "@/app/login/actions";
import { startNavProgress } from "./NavProgress";

/** The Super Admin ↔ User switch in the top bar (shown only to people who can be Super Admin). */
export function SuperAdminSwitch({ on }: { on: boolean }) {
  return <Toggle on={on} label="Super Admin" showLabel size="sm" onChange={(next) => { startNavProgress(); return switchModeAction(next ? "super" : "user", location.pathname + location.search); }} />;
}
