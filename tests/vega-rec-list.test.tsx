// Vega's list of emails to review: each row shows its weakest point, or says the checks found
// none, or (when the checks couldn't run) shows no line rather than a false "nothing found".
// No pill, no verdict, no agreement figure. No database.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RecommendedApprovals, type RecItem } from "@/app/vega/approvals";

const item = (n: number, weak: RecItem["weak"]): RecItem => ({ draftId: `d${n}`, reviewId: `r${n}`, person: `Person ${n}`, company: `Company ${n}`, subject: `Subject ${n}`, weak, waitingDays: n - 1 });
const rows = (html: string) => html.split("<li").slice(1);

describe("Vega's list of emails to review", () => {
  const html = renderToStaticMarkup(<RecommendedApprovals items={[item(1, { kind: "reworded", text: "1 claim reworded from its source" }), item(2, null), item(3, undefined)]} />);

  it("is titled for review, best first, with a count and no verdicts", () => {
    expect(html).toContain("<h2>Emails to review, best first</h2>");
    expect(html).toContain("3 waiting");
    expect(html).not.toMatch(/Strong|Fair ·|Weak ·|quality checks|agreed with Vega|strongest|jv-str/);
  });

  it("shows the weakest point with the issue marked, the muted line when nothing was found, and no line when the checks couldn't run", () => {
    const [a, b, c] = rows(html);
    expect(a).toContain('<div class="jv-rec-weak">Weakest point: <em>1 claim reworded from its source</em></div>');
    expect(b).toContain('<div class="jv-rec-weak none">No weak points found by the checks</div>');
    expect(c).not.toContain("jv-rec-weak");
  });

  it("keeps how long each email has waited, and opens Approvals on the first one", () => {
    expect(rows(html)[1]).toContain("Company 2 · waiting 1d");
    expect(rows(html)[0]).not.toContain("waiting 0d");
    const foot = html.slice(html.indexOf("jv-rec-foot"));
    expect(foot).toContain('href="/review?type=draft_approval&amp;pick=r1"');
    expect(foot).toContain("It opens on the first one");
  });

  it("says nothing is waiting when the list is empty", () => {
    const empty = renderToStaticMarkup(<RecommendedApprovals items={[]} />);
    expect(empty).toContain("<h2>Emails to review</h2>");
    expect(empty).toContain("Nothing waiting.");
  });
});
