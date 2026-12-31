"use client";

import { type ReactNode } from "react";
import { Sheet } from "@/components/v7-dialog";

/** The tab bar's "More" tabs: a v7 pop-up listing the tabs that don't fit; picking one closes it. */
export function TabMore({ summary, active, children }: { summary: string; active: boolean; children: ReactNode }) {
  return <Sheet trigger={summary} title={summary} triggerClass={active ? "tab active" : "tab"}>{children}</Sheet>;
}
