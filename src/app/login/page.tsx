import { redirect } from "next/navigation";
import { allowedDomains, authSecret } from "@/lib/auth";
import { getMe } from "@/lib/me";
import { safeNext } from "@/lib/sign-in";
import { googleConfig } from "@/lib/google-auth";
import { LoginForm } from "./form";
import { RewriteStory } from "./rewrite-story";
import { LogoMark } from "@/components/brand/Logo";
import { maintenanceOn } from "@/lib/maintenance";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; e?: string; m?: string }> }) {
  const { next, e, m } = await searchParams;
  // Already signed in: straight into the app, not a second sign-in.
  if (await getMe()) redirect(safeNext(next));
  const domains = allowedDomains();
  const notice = e === "ended" ? "Your session has ended. Sign in again to continue." : maintenanceOn() ? "Updates are being done right now. The app will open again as soon as they're finished." : undefined;
  // The sign-in route handlers send back a short code; the words live here.
  const minutes = Math.max(1, Math.min(60, Number(m) || 1));
  const error = ({
    not_setup: "Google sign-in isn't set up yet. Ask your administrator.",
    rate: `Too many sign-in attempts from this network. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
    cancelled: "Sign-in was cancelled. Try again when you're ready.",
    expired: "That sign-in took too long, or was started in another browser. Try again.",
    google: "Google couldn't confirm your account. Try again, or choose another account.",
    domain: `Use your @${domains.join(" or @")} Google work account. Personal Google accounts can't sign in.`,
    not_member: "This Google account doesn't have access. Ask an administrator to add you on Team & Access.",
    deactivated: "Your access is switched off. Ask an administrator to switch it back on.",
    removed: "You've been removed from the team. Ask an administrator if this is a mistake.",
    mismatch: "This isn't the Google account linked to your access. Use the one you signed in with before, or ask an administrator to reset the link.",
  } as Record<string, string>)[e ?? ""];
  return (
    <div className="lg-root">
      <div className="lr">
        <header className="lr-head"><span className="lr-brand" aria-label="ABM Intelligence"><LogoMark size={32} /><span aria-hidden>ABM <b>Intelligence</b></span></span></header>
        <main className="lr-main">
          <RewriteStory />
          <section className="lr-sign" aria-label="Sign in">
            <LoginForm next={typeof next === "string" ? next.slice(0, 500) : ""} domains={domains} ready={Boolean(authSecret() && googleConfig())} notice={notice} error={error} otherAccount={["domain", "not_member", "mismatch", "removed", "deactivated"].includes(e ?? "")} />
          </section>
        </main>
        <footer className="lr-foot"><span>Every fact has a source. Nothing is sent until a person approves it.</span><span>ABM Intelligence</span></footer>
      </div>
    </div>
  );
}
