"use client";

import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";

// Sign in with Google: a plain link to /login/google (a route handler, not a server action: the
// request gate refuses every server action from a signed-out visitor). Errors come back as a short
// code on the address and are worded by the page.

/** The Google "G", drawn in the button's own text colour. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden focusable="false">
      <path fill="currentColor" d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z" />
    </svg>
  );
}

export function LoginForm({ next, domains, ready, notice, error }: { next: string; domains: string[]; ready: boolean; notice?: string; error?: string }) {
  const [pending, setPending] = useState(false);
  const href = `/login/google${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  const message = error ?? notice ?? (!ready ? "Google sign-in isn't set up yet. Ask your administrator." : undefined);
  return (
    <div className="lg-form">
      <div>
        <span className="lg-icon" aria-hidden><ShieldCheck size={20} /></span>
        <h2>Sign in</h2>
        <p className="lg-sub">Use your <b>{domains.map((d) => `@${d}`).join(" or ")}</b> Google work account.</p>
        {message && <p className="lg-error" role="alert">{message}</p>}
        {ready ? (
          <a href={href} className="lg-btn lg-google" aria-busy={pending} onClick={() => setPending(true)}>
            {pending ? <Loader2 size={18} className="lg-spin" /> : <><GoogleMark /> Sign in with Google</>}
          </a>
        ) : (
          <button type="button" className="lg-btn lg-google" disabled><GoogleMark /> Sign in with Google</button>
        )}
        <p className="lg-fine">Google asks which account to use, so you can switch accounts there. Only people an administrator has added can sign in.</p>
      </div>
    </div>
  );
}
