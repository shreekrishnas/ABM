import { redirect } from "next/navigation";
import { allowedDomains, authSecret } from "@/lib/auth";
import { getMe } from "@/lib/me";
import { safeNext } from "@/lib/sign-in";
import { googleConfig } from "@/lib/google-auth";
import { LoginForm } from "./form";
import { Logo } from "@/components/brand/Logo";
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
      <main className="lg-wrap">
        <section className="lg-side" aria-label="About ABM">
          <div className="lg-brand"><Logo height={30} sub="Account intelligence" /></div>
          <div className="lg-pitch">
            <h1 className="lg-headline">Know who&apos;s ready to buy, <em>before they raise their hand.</em></h1>
            <p className="lg-lede">Research, buying signals, website visitors and drafted outreach for every target account, in one place.</p>
          </div>

          {/* What the app does, as three steps drawn like the screens inside it. Illustrative only: no real records. */}
          <div className="lg-scene" aria-hidden>
            <svg className="lg-path" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M46 16 C 62 14, 74 16, 76 24" /><path d="M51 66 C 49 74, 50 82, 48 84" /></svg>

            <div className="lg-s lg-sig">
              <div className="lg-s-h"><span className="lg-step">01</span><span className="lg-gk olive">Buying signals</span><span className="lg-live"><i />Live</span></div>
              <ul>
                <li><i className="jade" /><span>Hiring 40 operations roles</span><small>2h</small></li>
                <li><i className="olive" /><span>Pricing page, 4 visits</span><small>1d</small></li>
                <li><i className="rose" /><span>New Head of Operations</span><small>3d</small></li>
              </ul>
              <span className="lg-gt"><i className="jade" />Source linked to every claim</span>
            </div>

            <div className="lg-s lg-acc">
              <div className="lg-s-h"><span className="lg-step">02</span><span className="lg-gk jade">Sales ready</span></div>
              <div className="lg-acc-h">
                <span className="lg-logo" />
                <span className="lg-acc-n"><span className="lg-gl w75" /><small>Logistics · 4,200 employees</small></span>
              </div>
              <div className="lg-acc-b">
                <div className="lg-ring">
                  <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" className="tr" /><circle cx="32" cy="32" r="27" className="fg" /></svg>
                  <b>92</b><small>Intent</small>
                </div>
                <div className="lg-acc-m">
                  <div className="lg-kv"><span>Fit</span><span className="lg-meter"><i style={{ width: "88%" }} /></span><b>88</b></div>
                  <div className="lg-kv"><span>People</span><span className="lg-meter"><i style={{ width: "64%" }} /></span><b>14</b></div>
                  <div className="lg-spark">{[18, 26, 22, 34, 30, 42, 38, 52, 48, 66, 74, 92].map((h, i) => <i key={i} style={{ height: `${h}%`, animationDelay: `${0.4 + i * 0.05}s` }} />)}</div>
                </div>
              </div>
              <span className="lg-gt"><i className="jade" />Matched to a target account</span>
            </div>

            <div className="lg-s lg-mail">
              <div className="lg-s-h"><span className="lg-step">03</span><span className="lg-gk rose">Drafted email</span></div>
              <b className="lg-subj">Onboarding new hub partners</b>
              <p className="lg-body">Saw you&apos;re opening three new hubs. Partner checks usually become the bottleneck at that pace<span className="lg-caret" /></p>
              <div className="lg-mail-f">
                <span className="lg-src">2 sources</span>
                <span className="lg-ghost">Edit</span>
                <span className="lg-go">Approve</span>
              </div>
              <span className="lg-gt"><i className="rose" />Checked, waiting for your approval</span>
            </div>
          </div>

          <p className="lg-trust">Every fact has a source. Nothing is sent until a person approves it.</p>
        </section>

        <section className="lg-main" aria-label="Sign in">
          <div className="lg-card">
            <LoginForm next={typeof next === "string" ? next.slice(0, 500) : ""} domains={domains} ready={Boolean(authSecret() && googleConfig())} notice={notice} error={error} otherAccount={["domain", "not_member", "mismatch", "removed", "deactivated"].includes(e ?? "")} />
          </div>
        </section>
      </main>
    </div>
  );
}
