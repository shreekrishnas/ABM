import { allowedDomains, authSecret, linkSignIn } from "@/lib/auth";
import { LoginForm } from "./form";
import { Logo } from "@/components/brand/Logo";
import { maintenanceOn } from "@/lib/maintenance";

export const metadata = { title: "Sign in" };

// Signal nodes for the background constellation: [x%, y%, delay s].
const NODES: [number, number, number][] = [[8, 18, 0], [22, 64, 1.2], [36, 30, 2.4], [14, 86, 0.6], [48, 78, 1.8], [62, 12, 3], [78, 40, 0.9], [90, 74, 2.1], [70, 88, 1.5], [54, 48, 2.7]];
const LINKS: [number, number][] = [[0, 2], [2, 1], [1, 3], [2, 9], [9, 4], [9, 6], [5, 6], [6, 7], [7, 8], [4, 8], [5, 2]];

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
      <div className="lg-bg" aria-hidden>
        <div className="lg-aurora a1" />
        <div className="lg-aurora a2" />
        <div className="lg-aurora a3" />
        <div className="lg-grid" />
        <svg className="lg-net" viewBox="0 0 100 100" preserveAspectRatio="none">
          {LINKS.map(([a, b], i) => (
            <line key={i} x1={NODES[a][0]} y1={NODES[a][1]} x2={NODES[b][0]} y2={NODES[b][1]} style={{ animationDelay: `${i * 0.35}s` }} />
          ))}
        </svg>
        {NODES.map(([x, y, d], i) => (
          <span key={i} className="lg-node" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }} />
        ))}
        <div className="lg-noise" />
      </div>

      <main className="lg-wrap">
        <section className="lg-hero">
          <div className="lg-brand"><Logo height={34} tone="light" sub="Account intelligence" /></div>
          <h1 className="lg-headline">Know who&apos;s ready to buy <span>before they raise their hand.</span></h1>
          <p className="lg-lede">Research, buying signals, website visitors and drafted outreach for every target account, in one place.</p>
          <ul className="lg-points">
            <li><span className="lg-pulse" /> Buying signals with a source for every claim</li>
            <li><span className="lg-pulse p2" /> Website visitors matched to your accounts</li>
            <li><span className="lg-pulse p3" /> Emails drafted, checked and waiting for you</li>
          </ul>
        </section>

        <section className="lg-card" aria-label="Sign in">
          <LoginForm next={next ?? ""} domains={domains} ready={Boolean(authSecret())} byLink={linkSignIn()} notice={notice} error={error} email={shownEmail} sent={sent === "1"} />
        </section>
      </main>
    </div>
  );
}
