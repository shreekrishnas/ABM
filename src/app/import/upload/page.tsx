import Link from "next/link";
import { Download, History } from "lucide-react";
import { db } from "@/lib/db";
import { ImportWizard } from "@/components/import-wizard";
import { Page, PageHead } from "@/components/layout/frame";
import { QueuePanel } from "@/components/queue-panel";
import { ImportRequirements } from "@/components/import-layers";
import { IMPORT_FIELDS } from "@/lib/import/fields";

export const metadata = { title: "Upload CSV" };
// Each upload step is a short request; processing steps can take a while.
export const maxDuration = 300;

export default async function UploadPage() {
  const [batches, campaigns, senders] = await Promise.all([
    db.importBatch.count(),
    db.campaign.findMany({ where: { active: true }, orderBy: { createdAt: "desc" }, select: { id: true, name: true } }),
    db.senderProfile.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <Page className="up2">
      <PageHead
        eyebrow="Prospecting"
        title="Import companies and people"
        help="One file creates linked company and people records and starts each person's journey. Re-upload any time: existing records are updated, never duplicated."
        actions={<>
          {batches > 0 && <Link href="/import#history" className="btn btn-ghost"><History size={15} /> Past imports</Link>}
          <a href="/import/template" className="btn btn-secondary"><Download size={15} /> Download template</a>
        </>}
      />

      {/* Action first: the drop zone and mapping, full width. The reference is one click away. */}
      <section id="upload" className="up-main">
        <ImportWizard campaigns={campaigns} senders={senders} />
      </section>

      <details className="up-more">
        <summary>
          <b>What your file needs</b>
          <span>Required: {IMPORT_FIELDS.filter((f) => f.requirement === "required").map((f) => f.label).join(", ")} · recommended: {IMPORT_FIELDS.filter((f) => f.requirement === "recommended").slice(0, 3).map((f) => f.label).join(", ")} · see all {IMPORT_FIELDS.length}</span>
        </summary>
        <div className="up-more-in"><ImportRequirements /></div>
      </details>

      <details className="up-more">
        <summary><b>How re-uploads work</b><span>Matching, updating, stages and what is never overwritten</span></summary>
        <ul className="up-rules">
          <li><b>Companies</b> match on website, then company LinkedIn URL, then normalized name.</li>
          <li><b>People</b> match on LinkedIn URL, then email, then full name within the company.</li>
          <li><b>Journeys</b> are unique per person + campaign + sender. The same list for Sender 2 reuses the people and creates only Sender 2&apos;s journeys — Sender 1&apos;s activity is never overwritten.</li>
          <li><b>Stage.</b> LinkedIn activity columns set the starting stage; otherwise people start at Not Contacted. A reply&apos;s meaning sets the stage.</li>
          <li><b>Updating.</b> Newer non-blank values replace old ones. Blank cells never erase anything.</li>
          <li><b>Re-checking.</b> Only changed fields lose their verified status (e.g. a new job title is re-verified before any email).</li>
          <li><b>Automatic.</b> New and changed accounts run through the pipeline right after upload, in the background, so you can close this page. Unchanged ones are skipped — no repeated spend.</li>
          <li><b>Strict.</b> Only mapped, predefined fields are stored; other columns are ignored and listed. Rows with invalid values are rejected with the row number and reason.</li>
          <li><b>Safe.</b> People erased under GDPR are never re-imported; unsubscribed people stay suppressed.</li>
        </ul>
      </details>

      <QueuePanel />

    </Page>
  );
}
