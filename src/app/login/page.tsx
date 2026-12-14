import { allowedDomains, authSecret, linkSignIn } from "@/lib/auth";
import { LoginForm } from "./form";
import { Logo } from "@/components/brand/Logo";
import { maintenanceOn } from "@/lib/maintenance";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; e?: string; m?: string; email?: string; sent?: string }> }) {
  const { next, e, m, email, sent } = await searchParams;
  const notice = e === "used" ? "That sign-in link was already used. Ask for a new one." : e === "expired" ? "That sign-in link has expired. Ask for a new one." : e === "ended" ? "Your session has ended. Sign in again to continue." : maintenanceOn() ? "Updates are being done right now. The app will open again as soon as they're finished." : undefined;
  const domains = allowedDomains();
  // The sign-in route handler sends back a short code; the words are the ones the form always showed.
  const minutes = Math.max(1, Math.min(60, Number(m) || 1));
  const error = ({
    not_setup: "Sign-in is not available right now.",
    no_email: "Enter your work email address.",
    rate: `Too many sign-in attempts. Try again in ${minutes} minutes.`,
    domain: `Only @${domains.join(" or @")} addresses can sign in.`,
    not_member: "This email doesn't have access.",
    email_failed: "We couldn't send the sign-in email. Try again in a minute.",
  } as Record<string, string>)[e ?? ""];
  const shownEmail = typeof email === "string" ? email.slice(0, 200) : undefined;
  return (
    <div className="lg-root">
      <main className="lg-wrap">
        <section className="lg-side" aria-label="About ABM">
          <div className="lg-brand"><Logo height={30} sub="Account intelligence" /></div>
          <div className="lg-pitch">
            <h1 className="lg-headline">Your target accounts, <em>in one place.</em></h1>
            <p className="lg-lede">Research, buying signals, website visitors and outreach in one workspace.</p>
          </div>

          {/* A preview of an account as it appears in the app. Illustrative only: no real records. */}
          <div className="lg-stage" aria-hidden>
            <div className="lg-acc">
              <div className="lg-acc-h">
                <span className="lg-acc-av" />
                <span className="lg-acc-t"><span className="lg-gl w60" /><span className="lg-gl w35 soft" /></span>
                <span className="lg-pill">Engaged</span>
              </div>
              <div className="lg-acc-m">
                <span><small>Fit</small><b className="lg-meter"><i style={{ width: "82%" }} /></b></span>
                <span><small>Intent</small><b className="lg-meter"><i style={{ width: "64%" }} /></b></span>
                <span><small>Engagement</small><b className="lg-meter"><i style={{ width: "48%" }} /></b></span>
              </div>
              <ul className="lg-acc-l">
                <li><i className="jade" /><span className="lg-k">Buying signal</span><span className="lg-gl w70" /></li>
                <li><i className="lilac" /><span className="lg-k">Website visit</span><span className="lg-gl w50" /></li>
                <li><i className="rose" /><span className="lg-k">Draft ready</span><span className="lg-gl w60" /></li>
              </ul>
            </div>
          </div>
        </section>

        <section className="lg-main" aria-label="Sign in">
          <div className="lg-card">
            <LoginForm next={next ?? ""} domains={domains} ready={Boolean(authSecret())} byLink={linkSignIn()} notice={notice} error={error} email={shownEmail} sent={sent === "1"} />
          </div>
          <p className="lg-copy">© {new Date().getFullYear()} ABM</p>
        </section>
      </main>
    </div>
  );
}
