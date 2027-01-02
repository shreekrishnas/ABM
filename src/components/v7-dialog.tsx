"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * The v7 pop-up: one native dialog, centred, with a serif title and a round close button, over a
 * soft blurred backdrop. `wide` is the All screens map; `peek` slides in from the right for a record
 * preview. Escape, the close button and a click on the backdrop close it. Content is drawn only
 * while open. Focus starts on the element marked `data-autofocus`, else the first text field.
 */
export function V7Dialog({ open, onClose, title, variant, className = "", children }: { open: boolean; onClose: () => void; title: ReactNode; variant?: "wide" | "peek"; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      d.scrollTop = 0;
      (d.querySelector<HTMLElement>("[data-autofocus]") ?? d.querySelector<HTMLInputElement>("input:not([type=hidden]):not([type=checkbox])"))?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`v7d${variant ? ` v7d-${variant}` : ""}${className ? ` ${className}` : ""}`}
      aria-label={typeof title === "string" ? title : undefined}
      onClose={onClose}
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
      }}
    >
      {open && (
        <>
          <div className="v7d-h">
            <h2>{title}</h2>
            <button type="button" className="v7d-x" onClick={onClose} aria-label="Close"><X size={18} strokeWidth={1.7} aria-hidden /></button>
          </div>
          {children}
        </>
      )}
    </dialog>
  );
}

/**
 * A button that opens a v7 pop-up of choices (in place of a small dropdown). Children are links,
 * buttons or forms; each shows as a row, and picking one closes the pop-up.
 */
export function Sheet({ trigger, title, label, triggerClass = "btn btn-secondary btn-sm", children }: { trigger: ReactNode; title: string; label?: string; triggerClass?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={triggerClass} aria-haspopup="dialog" aria-label={label} title={label} onClick={() => setOpen(true)}>{trigger}</button>
      <V7Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <div className="v7-rows" role="menu" aria-label={title} onClick={(e) => { if ((e.target as HTMLElement).closest("a, button")) setTimeout(() => setOpen(false), 0); }}>{children}</div>
      </V7Dialog>
    </>
  );
}

/** Ask before a destructive step, in a v7 pop-up instead of the browser's grey box. Resolves true on Confirm. */
export function askConfirm(message: string, ok = "Confirm"): Promise<boolean> {
  return new Promise((resolve) => window.dispatchEvent(new CustomEvent("abm:confirm", { detail: { message, ok, resolve } })));
}

/** Draws the confirm pop-up; mounted once in the root layout. */
export function ConfirmHost() {
  const [ask, setAsk] = useState<{ message: string; ok: string; resolve: (v: boolean) => void } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setAsk((e as CustomEvent).detail);
    window.addEventListener("abm:confirm", on);
    return () => window.removeEventListener("abm:confirm", on);
  }, []);
  const done = (v: boolean) => { ask?.resolve(v); setAsk(null); };
  return (
    <V7Dialog open={Boolean(ask)} onClose={() => done(false)} title="Are you sure?">
      <p className="v7-confirm">{ask?.message}</p>
      <div className="v7-spaced">
        <button type="button" className="v7-pill primary" onClick={() => done(true)} autoFocus>{ask?.ok}</button>
        <button type="button" className="v7-pill" onClick={() => done(false)}>Cancel</button>
      </div>
    </V7Dialog>
  );
}
