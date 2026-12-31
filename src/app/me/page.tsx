import { notFound } from "next/navigation";
import { getMe } from "@/lib/me";
import { db } from "@/lib/db";
import { prefsFor, landingFor } from "@/lib/prefs";
import { ROLE_LABEL } from "@/lib/roles";
import { ActionButton } from "@/components/client";
import { Card, ago } from "@/components/ui";
import { Page, PageHead } from "@/components/layout/frame";
import { ProfileForm } from "./form";
import { ThemeChoice } from "./theme";
import { signOutOtherDevicesAction } from "./actions";

export const metadata = { title: "My settings" };
export const dynamic = "force-dynamic";

/** Personal settings: name, where to land, notifications, theme, clients and sign-ins. */
export default async function MyPage() {
  const me = await getMe();
  if (!me) notFound();
  const [prefs, signIns] = await Promise.all([
    prefsFor(me.email),
    db.signInEvent.findMany({ where: { email: me.email }, orderBy: { createdAt: "desc" }, take: 8 }).catch(() => []),
  ]);
  return (
    <Page className="me-page">
      <PageHead index eyebrow="Your account" title="My settings" sub={<>{me.email} · {me.canSuperAdmin ? "Super Admin" : `${me.clients.length} client${me.clients.length === 1 ? "" : "s"}`}{signIns[0] ? ` · last sign-in ${ago(signIns[0].createdAt)}` : ""}</>} />
      <div className="me-grid">
      <div className="me-col">
      <Card title="Profile and notifications"><ProfileForm name={me.name} home={landingFor(prefs)} mute={prefs.mute ?? []} superAdmin={me.canSuperAdmin} /></Card>
      <Card title="Theme" help="Kept in this browser"><ThemeChoice /></Card>
      </div>
      <div className="me-col">
      <Card title="Your clients" pad={false}>
        {me.clients.length === 0 ? <p className="muted so-pad text-sm">{me.canSuperAdmin ? "As a Super Admin you can open every client." : "No client assigned yet."}</p> : (
          <table className="data compact"><tbody>{me.clients.map((c) => <tr key={c.id}><td className="strong">{c.name}</td><td>{ROLE_LABEL[c.role]}</td></tr>)}</tbody></table>
        )}
      </Card>
      <Card title="Recent sign-ins" pad={false}>
        {signIns.length === 0 ? <p className="muted so-pad text-sm">None recorded yet.</p> : (
          <table className="data compact"><tbody>{signIns.map((s) => <tr key={s.id}><td className="muted">{ago(s.createdAt)}</td><td>{s.ok ? "Signed in" : `Failed: ${s.reason ?? ""}`}</td><td className="muted mono text-xs">{s.ip ?? ""}</td></tr>)}</tbody></table>
        )}
        <div className="so-pad"><ActionButton action={signOutOtherDevicesAction} className="btn btn-secondary btn-sm" confirm="Sign out on every other device? This one stays signed in.">Sign out other devices</ActionButton></div>
      </Card>
      </div>
      </div>
    </Page>
  );
}
