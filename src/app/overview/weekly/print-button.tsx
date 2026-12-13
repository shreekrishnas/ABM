"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";

/**
 * Opens the browser's print dialog ("Save as PDF" there gives the PDF to send on). Before any print,
 * from this button or Ctrl+P, every collapsed row and "+N more" opens, so the paper has everything;
 * afterwards they close again.
 */
export function PrintButton() {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [...document.querySelectorAll<HTMLDetailsElement>(".weekly-report details:not([open])")];
      opened.forEach((d) => { d.open = true; });
    };
    const after = () => { opened.forEach((d) => { d.open = false; }); opened = []; };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);
  return (
    <button type="button" className="btn btn-primary no-print" onClick={() => window.print()}>
      <Printer size={14} aria-hidden /> Print or save as PDF
    </button>
  );
}
