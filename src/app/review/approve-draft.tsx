"use client";

// Approve and Reject for an email draft. A claim worded differently from its source asks once
// more before approving; a claim with no source keeps Approve off. The approval action checks the
// same rules on the server, so this is the explanation, not the guard.

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2, X } from "lucide-react";
import { noSourceText, rewordedText } from "@/lib/outreach/claim-match";

export function ApproveDraft({ reworded, noSource }: { reworded: number; noSource: number }) {
  const { pending } = useFormStatus();
  const [confirming, setConfirming] = useState(false);
  const approve = useRef<HTMLButtonElement>(null);
  const anyway = useRef<HTMLButtonElement>(null);
  const blocked = noSource > 0;
  const asking = confirming && reworded > 0 && !blocked;
  const back = () => { setConfirming(false); approve.current?.focus(); };

  useEffect(() => {
    if (!asking) return;
    anyway.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setConfirming(false); approve.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking]);

  return (
    <>
      <span data-key="a">
        {/* Stays the form's first submit button, so Enter in a field never falls through to Reject. */}
        <button ref={approve} type="submit" name="decision" value="approve" className="btn btn-primary" disabled={pending || blocked}
          aria-describedby={blocked ? "approve-why" : undefined}
          onClick={(e) => { if (reworded > 0) { e.preventDefault(); setConfirming(true); } }}>
          {pending && <Loader2 size={15} className="spin" />}<Check size={15} /> Approve <kbd>A</kbd>
        </button>
      </span>
      <span data-key="r">
        <button type="submit" name="decision" value="reject" className="btn btn-secondary" disabled={pending}>
          {pending && <Loader2 size={15} className="spin" />}<X size={15} /> Reject <kbd>R</kbd>
        </button>
      </span>
      {blocked && <p id="approve-why" className="cm-why">Can&apos;t approve: {noSourceText(noSource)}. Reject it, with a note on what&apos;s missing.</p>}
      {asking && (
        <div className="cm-confirm" role="alert">
          <input type="hidden" name="rewordedAck" value={reworded} />
          <p>{rewordedText(reworded)}. Approve anyway?</p>
          <button ref={anyway} type="submit" name="decision" value="approve" className="btn btn-sm btn-primary" disabled={pending}>Approve anyway</button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={back}>Back</button>
        </div>
      )}
    </>
  );
}
