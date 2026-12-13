import { allowedDomains, authSecret, linkSignIn } from "@/lib/auth";
import { LoginForm } from "./form";
import { LogoType } from "@/components/brand/Logo";
import { Threads } from "./threads";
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
        <Threads />
        <div className="lg-brand"><LogoType height={24} /></div>
        <h1 className="lg-headline">Your target accounts, <span>in one place.</span></h1>
        <section className="lg-card" aria-label="Sign in">
          <LoginForm next={next ?? ""} domains={domains} ready={Boolean(authSecret())} byLink={linkSignIn()} notice={notice} error={error} email={shownEmail} sent={sent === "1"} />
        </section>
        <p className="lg-copy">© {new Date().getFullYear()} ABM</p>
      </main>
    </div>
  );
}
