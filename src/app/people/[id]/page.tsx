import { humanize, personStage } from "@/lib/labels";
import Link from "next/link";
import { InteractionRail } from "./interaction-rail";
import { LinkedInWorkspace } from "./linkedin-workspace";
import { notFound } from "next/navigation";
import { ExternalLink, Mail, MessageSquareText, Pencil, Phone, Plus, Trash2, UserPlus as Linkedin } from "lucide-react";
import { db } from "@/lib/db";
import { JOURNEY_STAGES, STAGE_INFO, stageLabel } from "@/lib/journey/stages";
import { eligibleToCall, nextAction } from "@/lib/journey/engine";
import { ActionButton, ActionForm, Modal, SubmitButton } from "@/components/client";
import { AddTaskButton } from "@/components/shell/QuickTask";
import { ReplyAssistant } from "@/components/reply-assistant";
import { Avatar, Badge, Card, Empty, ago, date } from "@/components/ui";
import { MoreMenu, NextCard } from "@/components/layout/frame";
import { Glide } from "@/components/kit/glide";
import { ProspectTrack } from "./prospect-track";
import { Crumbs } from "@/components/shell/Crumbs";
import { WebVisitsCard } from "@/components/web-visits";
import { PersonApolloEmails } from "@/app/outreach/apollo";
import { deletePersonAction, logActivityAction, setStageAction, updatePersonAction } from "../../actions";

const EVENT_LABEL: Record<string, string> = {
  connection_sent: "Connection request sent", connection_accepted: "Connection accepted", follow_up_sent: "Follow-up sent", message_sent: "Message sent", reply: "Reply received",
  details_shared: "Details shared", call_scheduled: "Call scheduled", demo_scheduled: "Demo scheduled", call_logged: "Call made", stage_set: "Stage set", note: "Note", imported: "Imported",
};

function Field({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
      <span className="secondary">{k}</span>
      <span className="text-right" style={{ color: "var(--text-primary)" }}>{v || <span className="muted">—</span>}</span>
    </div>
  );
}

const TABS = [["activity", "Activity"], ["journey", "Research & drafting log"], ["linkedin", "LinkedIn"]] as const;

// Drafting and reply analysis call the AI inside the request.
export const maxDuration = 120;

/** The browser tab names the person (looked up within the clients in view, like the page). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const c = await db.contact.findUnique({ where: { id: (await params).id }, select: { fullName: true } }).catch(() => null);
  return { title: c?.fullName ?? "Person" };
}

export default async function PersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ journey?: string; sender?: string; campaign?: string; edit?: string; track?: string; tab?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const c = await db.contact.findUnique({
    where: { id },
    include: {
      account: true,
      journeys: { include: { sender: true, campaign: true, events: { orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }], take: 200 } }, orderBy: { updatedAt: "desc" } },
    },
  });
  if (!c) notFound();
  const [campaigns, senders] = await Promise.all([
    db.campaign.findMany({ where: { active: true }, orderBy: { createdAt: "desc" }, select: { id: true, name: true } }),
    db.senderProfile.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const j =
    c.journeys.find((x) => x.id === sp.journey) ??
    c.journeys.find((x) => (!sp.sender || x.senderId === sp.sender) && (!sp.campaign || x.campaignId === sp.campaign)) ??
    c.journeys[0];
  const now = new Date();
  const tab = sp.tab === "journey" || sp.tab === "linkedin" ? sp.tab : sp.track ? "journey" : sp.journey ? "linkedin" : "activity";
  const state = j ? { stage: j.stage, followUpCount: j.followUpCount, replyCount: j.replyCount, lastEngagementAt: j.lastEngagementAt, lastEngagement: j.lastEngagement } : null;
  const next = state ? nextAction(state, now, { disqualifyReason: c.account.stage === "DISQUALIFIED" ? c.account.disqualifyReason : null }) : null;
  const call = eligibleToCall({ phone: c.phone, suppressed: c.state === "suppressed", doNotContact: c.state === "do_not_contact" || c.account.doNotContact, companyDisqualified: c.account.stage === "DISQUALIFIED" }, j?.stage ?? null);
  const hidden = j ? (
    <>
      <input type="hidden" name="contactId" value={c.id} />
      <input type="hidden" name="campaignId" value={j.campaignId} />
      <input type="hidden" name="senderId" value={j.senderId} />
    </>
  ) : null;

  // Logging a LinkedIn step: the same form in the header panel and on the LinkedIn tab.
  const logForm = j ? (
    <ActionForm action={logActivityAction} className="grid gap-2">
      {hidden}
      <select name="type" className="glass-select" defaultValue="" required aria-label="Activity">
        <option value="" disabled>Choose activity…</option>
        <option value="connection_sent">Connection request sent</option>
        <option value="connection_accepted">Connection accepted</option>
        <option value="follow_up_sent">Follow-up sent</option>
        <option value="details_shared">Details shared</option>
        <option value="call_scheduled">Call scheduled</option>
        <option value="demo_scheduled">Demo scheduled</option>
        <option value="call_logged">Call made</option>
        <option value="note">Note</option>
      </select>
      <input type="date" name="date" className="glass-input" defaultValue={now.toISOString().slice(0, 10)} aria-label="Date" />
      <input name="detail" className="glass-input" placeholder="Detail (optional)" />
      <div className="flex justify-end"><SubmitButton className="btn btn-primary btn-sm">Save activity</SubmitButton></div>
    </ActionForm>
  ) : null;
  const startJourney = (cls: string) => (
    <Modal trigger="Start a journey" title="Start a journey" eyebrow={c.fullName} triggerClass={cls}>
      <ActionForm action={setStageAction} className="grid gap-3">
        <input type="hidden" name="contactId" value={c.id} />
        <div><label className="field-label" htmlFor="nj-c">ABM Campaign or Segment</label><select id="nj-c" name="campaignId" className="glass-select" required defaultValue=""><option value="" disabled>Choose…</option>{campaigns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div><label className="field-label" htmlFor="nj-s">Sender profile</label><select id="nj-s" name="senderId" className="glass-select" required defaultValue=""><option value="" disabled>Choose…</option>{senders.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <input type="hidden" name="stage" value="not_contacted" />
        <p className="muted text-xs">Create campaigns and sender profiles in Settings or during an import.</p>
        <div className="flex justify-end"><SubmitButton className="btn btn-primary btn-sm">Start at Not Contacted</SubmitButton></div>
      </ActionForm>
    </Modal>
  );

  const editForm = (
    <ActionForm action={updatePersonAction} className="grid gap-3" resetOnSuccess={false}>
      <input type="hidden" name="id" value={c.id} />
      <div className="grid grid-cols-2 gap-3">
        <div><label className="field-label" htmlFor="pf">First name</label><input id="pf" name="firstName" defaultValue={c.firstName ?? ""} required className="glass-input" /></div>
        <div><label className="field-label" htmlFor="pl">Last name</label><input id="pl" name="lastName" defaultValue={c.lastName ?? ""} className="glass-input" /></div>
        <div><label className="field-label" htmlFor="pt">Job title</label><input id="pt" name="title" defaultValue={c.title ?? ""} className="glass-input" /></div>
        <div><label className="field-label" htmlFor="pd">Department</label><input id="pd" name="department" defaultValue={c.department ?? ""} className="glass-input" /></div>
        <div><label className="field-label" htmlFor="pe">Email</label><input id="pe" name="email" type="email" defaultValue={c.email ?? ""} className="glass-input" /></div>
        <div><label className="field-label" htmlFor="pp">Phone</label><input id="pp" name="phone" defaultValue={c.phone ?? ""} className="glass-input" placeholder="+91 98765 43210" /></div>
        <div className="col-span-2"><label className="field-label" htmlFor="pli">LinkedIn URL</label><input id="pli" name="linkedinUrl" defaultValue={c.linkedinUrl ?? ""} className="glass-input" /></div>
        <div><label className="field-label" htmlFor="ploc">Location</label><input id="ploc" name="location" defaultValue={c.location ?? ""} className="glass-input" /></div>
      </div>
      <div><label className="field-label" htmlFor="pn">Notes</label><textarea id="pn" name="personNotes" defaultValue={c.personNotes ?? ""} className="glass-textarea" rows={3} /></div>
      <p className="muted text-xs">Changing email, phone, title or LinkedIn URL marks them for re-verification before any outreach.</p>
      <div className="flex justify-end"><SubmitButton className="btn btn-primary btn-sm">Save</SubmitButton></div>
    </ActionForm>
  );

  return (
    <div className="page-enter">
      <Crumbs items={[{ label: "Companies", href: "/accounts" }, { label: c.account.name, href: `/accounts/${c.account.id}?tab=people` }, { label: c.fullName }]} />

      <header className="pv-head">
        <Avatar name={c.fullName} id={c.id} size={52} round />
        <div className="min-w-0">
          <h1 className="pv-name">{c.fullName}</h1>
          <div className="pv-role">{c.title ?? "Title unknown"} · <Link href={`/accounts/${c.account.id}`}>{c.account.name}</Link></div>
          <div className="pv-tags">
            {c.seniority && <span className="pv-tag">{humanize(c.seniority)}</span>}
            <span className="pv-tag">{humanize(c.buyingRole)}</span>
            {c.readiness && !["suppressed", "do_not_contact"].includes(c.state) && <span className="pv-tag accent">{humanize(c.readiness)}</span>}
            <span className={`pv-tag${["suppressed", "do_not_contact", "paused"].includes(c.state) ? " warn" : ""}`}>{humanize(c.state)}</span>
            {c.email && <a href={`mailto:${c.email}`} className="pv-link"><Mail size={12} />{c.email}</a>}
            {c.phone && <span className="pv-link"><Phone size={12} />{c.phone}</span>}
            {c.linkedinUrl && <a href={c.linkedinUrl} target="_blank" rel="noreferrer" className="pv-link"><Linkedin size={12} />LinkedIn<ExternalLink size={10} /></a>}
          </div>
        </div>
        <div className="pv-actions">
          {c.phone && call.ok && <a href={`tel:${c.phone}`} className="btn btn-secondary btn-sm"><Phone size={14} /> Call</a>}
          <AddTaskButton target={{ contactId: c.id, label: c.fullName }} className="btn btn-secondary btn-sm" />
          <Modal trigger={<><Pencil size={14} /> Edit</>} title={`Edit ${c.fullName}`} eyebrow="People" triggerClass="btn btn-secondary btn-sm">{editForm}</Modal>
          {j && <Modal trigger={<><Plus size={14} /> Log LinkedIn step</>} title="Log a LinkedIn step" eyebrow={`${c.fullName} · ${j.sender.name} · ${j.campaign.name}`} triggerClass="btn btn-primary btn-sm">{logForm}</Modal>}
          <MoreMenu label="Person actions">
            <ActionButton action={deletePersonAction.bind(null, c.id)} className="btn" confirm={`Delete ${c.fullName}? Their journeys and history are removed.`}><Trash2 size={14} /> Delete person</ActionButton>
          </MoreMenu>
        </div>
      </header>

      {sp.edit === "1" && <Card title="Edit person" className="mb-5">{editForm}</Card>}

      <PersonFacts contactId={c.id} stage={j ? STAGE_INFO[j.stage].label : null} followUps={j?.followUpCount ?? 0} replies={j?.replyCount ?? 0} last={j?.lastEngagementAt ?? null} />
      {j && next ? (
        <NextCard tone={next.dueAt && next.dueAt <= now ? "olive" : "jade"} label="Next step">
          <b>{next.text}</b>{next.dueAt && <span className="muted"> · {next.dueAt <= now ? "due now" : `due ${date(next.dueAt)}`}</span>}
          <small className="pv-next-via">{j.sender.name} · {j.campaign.name}{c.journeys.length > 1 ? ` · ${c.journeys.length - 1} other journey${c.journeys.length > 2 ? "s" : ""} on the LinkedIn tab` : ""}</small>
        </NextCard>
      ) : !j ? (
        <NextCard tone="lilac" label="Next step" action={startJourney("btn btn-secondary btn-sm")}>No LinkedIn journey yet. Start one to plan the steps with this person.</NextCard>
      ) : null}
      <div className="pv-grid">
        <div className="pv-main">
          <nav className="pv-tabs" aria-label="Person sections">
            {TABS.map(([k, l]) => <Link key={k} href={`/people/${c.id}${k === "activity" ? "" : `?tab=${k}`}`} scroll={false} className={tab === k ? "on" : undefined} aria-current={tab === k ? "page" : undefined}>{l}{k === "linkedin" && c.journeys.length > 0 && <span className="tnum">{c.journeys.length}</span>}</Link>)}
            <Glide />
          </nav>
          {tab === "activity" && <InteractionRail contactId={c.id} />}
          {tab === "journey" &&           <ProspectTrack contactId={c.id} accountId={c.account.id} sellerId={c.account.sellerId} filter={sp.track} />}
          {tab === "linkedin" && <>
          {j && <LinkedInWorkspace journeyId={j.id} />}
          <Card
            title="LinkedIn journey"
            help="Each sender profile keeps its own history — switching never mixes them"
            action={startJourney("btn btn-secondary btn-sm")}
          >
            {c.journeys.length === 0 || !j ? (
              <Empty title="No journey yet" sub="Import this person with a campaign and sender profile, or start a journey here." />
            ) : (
              <div className="grid gap-4">
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Sender profile">
                  {c.journeys.map((x) => (
                    <Link key={x.id} role="tab" aria-selected={x.id === j.id} href={`/people/${c.id}?journey=${x.id}`} className="badge" style={{ background: x.id === j.id ? "rgba(13, 116, 128,0.14)" : "var(--surface-card-header)", color: x.id === j.id ? "var(--accent)" : "var(--text-secondary)", border: `1px solid ${x.id === j.id ? "var(--accent)" : "transparent"}` }}>
                      {x.sender.name} · {x.campaign.name} · {stageLabel(x.stage, x.followUpCount)}
                    </Link>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <div className="rounded-xl p-3" style={{ background: "var(--surface-card-header)" }}><div className="micro">Stage</div><div className="mt-1"><Badge color={STAGE_INFO[j.stage].color}>{stageLabel(j.stage, j.followUpCount)}</Badge></div></div>
                  <div className="rounded-xl p-3" style={{ background: "var(--surface-card-header)" }}><div className="micro">Follow-ups</div><div className="display-num mt-1 text-xl tnum">{j.followUpCount}</div></div>
                  <div className="rounded-xl p-3" style={{ background: "var(--surface-card-header)" }}><div className="micro">Replies</div><div className="display-num mt-1 text-xl tnum">{j.replyCount}</div></div>
                  <div className="rounded-xl p-3" style={{ background: "var(--surface-card-header)" }}><div className="micro">Eligible to call</div><div className="mt-1 text-sm font-semibold" style={{ color: call.ok ? "var(--jade-2)" : "var(--text-secondary)" }} title={call.reason}>{call.ok ? "Yes" : "No"}</div><div className="muted text-[0.68rem]">{call.reason}</div></div>
                </div>
                <div className="grid gap-1 text-sm">
                  <div><span className="secondary">Last engagement:</span> <b style={{ color: "var(--text-primary)" }}>{j.lastEngagement ?? "—"}</b> {j.lastEngagementAt && <span className="muted">· {ago(j.lastEngagementAt)}</span>}</div>
                  <div><span className="secondary">Next suggested action:</span> <b style={{ color: "var(--text-primary)" }}>{next?.text}</b></div>
                  <div className="muted text-xs">Campaign: {j.campaign.name} · Sender: {j.sender.name}</div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl p-3" style={{ border: "1px solid var(--border-subtle)" }}>
                    <div className="micro mb-2">Log activity</div>
                    {logForm}
                  </div>
                  <div className="rounded-xl p-3" style={{ border: "1px solid var(--border-subtle)" }}>
                    <div className="micro mb-2">Set stage</div>
                    <ActionForm action={setStageAction} className="grid gap-2">
                      {hidden}
                      <select name="stage" className="glass-select" defaultValue={j.stage} aria-label="Stage">
                        {JOURNEY_STAGES.map((k) => <option key={k} value={k}>{STAGE_INFO[k].n}. {STAGE_INFO[k].label}</option>)}
                      </select>
                      <input name="reason" className="glass-input" placeholder="Reason (e.g. loss reason, referral)" />
                      <div className="flex justify-end"><SubmitButton className="btn btn-secondary btn-sm">Set stage</SubmitButton></div>
                    </ActionForm>
                  </div>
                </div>

                <div className="rounded-xl p-3" style={{ border: "1px solid var(--border-subtle)" }}>
                  <div className="micro mb-2 flex items-center gap-1.5"><MessageSquareText size={13} /> Paste a reply</div>
                  <ReplyAssistant contactId={c.id} campaignId={j.campaignId} senderId={j.senderId} />
                </div>
              </div>
            )}
          </Card>

          {j && (
            <Card title="Journey timeline" sub={`${j.sender.name} · ${j.campaign.name}`}>
              {j.events.length === 0 ? <Empty title="No activity yet" /> : (
                <ul className="timeline">
                  {j.events.map((e) => (
                    <li key={e.id} className="tl-item" style={{ ["--tl" as string]: e.toStage ? STAGE_INFO[e.toStage].color : "var(--faint)" }}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-sm">
                          <b style={{ color: "var(--text-primary)" }}>{EVENT_LABEL[e.type] ?? e.type}</b>
                          {e.fromStage && e.toStage && e.fromStage !== e.toStage && <span className="secondary"> · {STAGE_INFO[e.fromStage].label} → {STAGE_INFO[e.toStage].label}</span>}
                          {e.detail && <div className="secondary mt-0.5 whitespace-pre-wrap text-xs">{e.detail}</div>}
                        </span>
                        <span className="mono muted whitespace-nowrap text-xs">{date(e.occurredAt)} · {e.source}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          </>}
        </div>

        <aside className="pv-side">
          <PersonApolloEmails contactId={c.id} />
          <Card title="About">
            <div className="pv-sec">Contact</div>
            <Field k="Job title" v={c.title} />
            <Field k="Department" v={c.department} />
            <Field k="Seniority" v={c.seniority ? <span className="capitalize">{humanize(c.seniority)}</span> : null} />
            <Field k="Location" v={c.location} />
            <Field k="Company" v={<Link href={`/accounts/${c.account.id}`} className="hover:underline">{c.account.name}</Link>} />
            <div className="pv-sec">Email pipeline</div>
            <Field k="Buying role" v={humanize(c.buyingRole)} />
            <Field k="Readiness" v={humanize(c.readiness)} />
            <Field k="State" v={humanize(c.state)} />
            <div className="pv-sec">Record</div>
            <Field k="Data source" v={c.source} />
            <Field k="Added" v={date(c.createdAt)} />
            <div className="pv-sec">Notes</div>
            {c.personNotes ? <p className="secondary whitespace-pre-wrap text-sm">{c.personNotes}</p> : <span className="muted text-xs">No notes yet. Add them with Edit.</span>}
          </Card>
          <WebVisitsCard contactId={c.id} />
        </aside>
      </div>
    </div>
  );
}

/** The person at a glance, as one row of facts under the header: stage, what we've sent, what came back, last touch. */
async function PersonFacts({ contactId, stage, followUps, replies, last }: { contactId: string; stage: string | null; followUps: number; replies: number; last: Date | null }) {
  // LinkedIn steps the team logs (or imports) are journey events; count them with the emails.
  const [sent, emailReplies, liEvents] = await Promise.all([
    db.message.count({ where: { contactId, sentAt: { not: null } } }),
    db.reply.count({ where: { contactId } }),
    db.journeyEvent.groupBy({ by: ["type"], where: { journey: { contactId }, type: { in: ["connection_sent", "follow_up_sent", "message_sent", "details_shared", "reply"] } }, _count: true }),
  ]);
  const ev = (t: string[]) => liEvents.filter((e) => t.includes(e.type)).reduce((n, e) => n + e._count, 0);
  const liOut = ev(["connection_sent", "follow_up_sent", "message_sent", "details_shared"]);
  const liIn = ev(["reply"]);
  return (
    <dl className="pv-facts" aria-label="At a glance">
      <div><dt>Stage</dt><dd className="ps-stage">{personStage(stage, sent)}</dd></div>
      <div title={`${sent} email · ${liOut} LinkedIn · ${followUps} follow-up${followUps === 1 ? "" : "s"}`}><dt>Messages</dt><dd className="tnum">{sent + liOut} <small>{sent} email · {liOut} LinkedIn</small></dd></div>
      <div title={`${emailReplies} email · ${liIn} LinkedIn`}><dt>Replies</dt><dd className="tnum">{Math.max(replies, emailReplies + liIn)}</dd></div>
      <div title={last ? date(last) : "No engagement recorded"}><dt>Last touch</dt><dd>{last ? ago(last) : "None yet"}</dd></div>
    </dl>
  );
}
