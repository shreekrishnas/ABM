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

          {/* What the app does, drawn as the screens inside it. Illustrative only: no real records. */}
          <div className="lg-scene" aria-hidden>
            <div className="lg-s lg-acc">
              <div className="lg-acc-h">
                <span className="lg-logo" />
                <span className="lg-acc-n"><span className="lg-gl w75" /><span className="lg-gl w45" /></span>
                <span className="lg-gk jade">Sales ready</span>
              </div>
              <div className="lg-acc-b">
                <div className="lg-ring">
                  <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" className="tr" /><circle cx="32" cy="32" r="27" className="fg" /></svg>
                  <b>92</b><small>Intent</small>
                </div>
                <div className="lg-acc-m">
                  <div className="lg-kv"><span>Fit</span><span className="lg-meter"><i style={{ width: "88%" }} /></span><b>88</b></div>
                  <div className="lg-kv"><span>People</span><span className="lg-meter"><i style={{ width: "64%" }} /></span><b>14</b></div>
                  <div className="lg-spark">{[18, 26, 22, 34, 30, 42, 38, 52, 48, 66, 74, 92].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>
                </div>
              </div>
              <span className="lg-gt"><i className="jade" />Matched to a target account</span>
            </div>

            <div className="lg-s lg-sig">
              <span className="lg-gk olive">Buying signals</span>
              <ul>
                <li><i className="jade" /><span>Hiring surge</span><small>2h</small></li>
                <li><i className="olive" /><span>Pricing page ×4</span><small>1d</small></li>
                <li><i className="rose" /><span>New leadership</span><small>3d</small></li>
              </ul>
              <span className="lg-gt"><i className="jade" />Source linked to every claim</span>
            </div>

            <div className="lg-s lg-mail">
              <span className="lg-gk rose">Drafted email</span>
              <span className="lg-gl w90" /><span className="lg-gl w75" /><span className="lg-gl w55" />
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
            <LoginForm next={next ?? ""} domains={domains} ready={Boolean(authSecret())} byLink={linkSignIn()} notice={notice} error={error} email={shownEmail} sent={sent === "1"} />
          </div>
        </section>
      </main>
    </div>
  );
}
