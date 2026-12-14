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
            <h1 className="lg-headline">Know who&apos;s ready to buy, <em>before they raise their hand.</em></h1>
            <p className="lg-lede">Research, buying signals, website visitors and drafted outreach for every target account, in one place.</p>
          </div>

          {/* What the app does, drawn as the cards you'll see inside it. Illustrative, no real records. */}
          <div className="lg-glimpse" aria-hidden>
            <div className="lg-g lg-g1">
              <span className="lg-gk jade">Buying signal</span>
              <span className="lg-gl w80" /><span className="lg-gl w55" />
              <span className="lg-gt"><i className="jade" />Source linked to every claim</span>
            </div>
            <div className="lg-g lg-g2">
              <span className="lg-gk lilac">Website visitor</span>
              <span className="lg-gl w65" />
              <span className="lg-gt"><i className="lilac" />Matched to a target account</span>
            </div>
            <div className="lg-g lg-g3">
              <span className="lg-gk rose">Drafted email</span>
              <span className="lg-gl w90" /><span className="lg-gl w75" /><span className="lg-gl w40" />
              <span className="lg-gt"><i className="rose" />Checked, waiting for your approval</span>
            </div>
          </div>

          <p className="lg-trust">Every fact has a source. Nothing is sent until a person approves it.</p>
        </section>

        <section className="lg-main" aria-label="Sign in">
          <div className="lg-card">
            <LoginForm next={next ?? ""} domains={domains} ready={Boolean(authSecret())} byLink={linkSignIn()} notice={notice} error={error} email={shownEmail} sent={sent === "1"} />
          </div>
        </section>
      </main>
    </div>
  );
}
