import { describe, expect, it } from "vitest";
import { htmlToText, mapStatus, normalizeMessage, normalizeSequence, settle } from "@/lib/email/apollo-emails";

describe("Apollo sequence emails: reading Apollo's records", () => {
  it("maps a sent email with its sequence step, recipient and counts", () => {
    const n = normalizeMessage({
      id: "m1", status: "completed", emailer_campaign_id: "c1", emailer_step: { position: 2 }, contact_id: "ct1",
      to_email: "Ravi@Example.com", to_name: "Ravi Iyer", from_email: "Maya@Seller.com", from_name: "Maya",
      subject: "Hello", body_html: "<p>Hi Ravi,</p><p>Worth a call?&nbsp;</p>", completed_at: "2026-12-10T09:00:00Z", due_at: "2026-12-10T08:59:00Z",
      num_opens: 3, num_clicks: 1,
    })!;
    expect(n).toMatchObject({ apolloId: "m1", sequenceId: "c1", stepNumber: 2, apolloContactId: "ct1", toEmail: "ravi@example.com", fromEmail: "maya@seller.com", status: "delivered", opens: 3, clicks: 1 });
    expect(n.sentAt?.toISOString()).toBe("2026-12-10T09:00:00.000Z");
    expect(n.bodyText).toBe("Hi Ravi,\n\nWorth a call?");
  });

  it("takes the recipient from recipients or the contact when to_email is missing", () => {
    expect(normalizeMessage({ id: "m2", status: "scheduled", recipients: [{ raw_address: "a@b.co" }] })?.toEmail).toBe("a@b.co");
    expect(normalizeMessage({ id: "m3", status: "scheduled", contact: { email: "c@d.co", first_name: "Ann", last_name: "Lee" } })).toMatchObject({ toEmail: "c@d.co", toName: "Ann Lee", status: "scheduled" });
  });

  it("skips records with no id or no recipient", () => {
    expect(normalizeMessage({ status: "completed", to_email: "x@y.z" })).toBeNull();
    expect(normalizeMessage({ id: "m4", status: "completed" })).toBeNull();
  });

  it("maps Apollo's status words and lets a bounce win", () => {
    expect(mapStatus("completed", {})).toBe("delivered");
    expect(mapStatus("scheduled", {})).toBe("scheduled");
    expect(mapStatus("failed", {})).toBe("failed");
    expect(mapStatus("drafted", {})).toBe("draft");
    expect(mapStatus("completed", { bounced: true })).toBe("bounced");
    expect(mapStatus("weird", { sentAt: new Date() })).toBe("delivered");
    expect(mapStatus(null, {})).toBe("other");
    const n = normalizeMessage({ id: "m5", status: "completed", to_email: "a@b.co" })!;
    expect(settle(n, new Set(["bounced"]))).toBe("bounced");
    expect(settle(n, new Set(["opened"]))).toBe("delivered");
  });

  it("reads a sequence and its counts", () => {
    expect(normalizeSequence({ id: "c1", name: "Ops", active: true, num_steps: 3, unique_delivered: 10, unique_replied: 2 })).toEqual({ apolloId: "c1", name: "Ops", active: true, archived: false, steps: 3, stats: { delivered: 10, replied: 2 } });
    expect(normalizeSequence({ name: "No id" })).toBeNull();
  });

  it("turns email HTML into readable text", () => {
    expect(htmlToText("Line one<br>Line two<div>Three &amp; four</div>")).toBe("Line one\nLine two\nThree & four");
  });
});
