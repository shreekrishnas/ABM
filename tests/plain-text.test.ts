import { describe, expect, it } from "vitest";
import { datesInText, fieldLabel, formatDate, formatDateTime, formatNumber, industryLabel, nameFromDomain, plural, reasonText, seedLabel, versionLine } from "@/lib/plain-text";
import { ago, date } from "@/components/ui";

describe("field labels", () => {
  it("names stored keys in words", () => {
    expect(fieldLabel("partner_network")).toBe("Partner network size");
    expect(fieldLabel("owner_function")).toBe("Who owns the problem");
    expect(fieldLabel("buying_trigger", "What changed")).toBe("What changed");
    expect(fieldLabel("buying_trigger")).toBe("Buying trigger");
  });

  it("formats plain numbers with thousands separators and leaves other text alone", () => {
    expect(formatNumber("4000")).toBe("4,000");
    expect(formatNumber(1250000)).toBe("1,250,000");
    expect(formatNumber("about 4000")).toBe("about 4000");
  });

  it("rewrites a sources-disagree reason with the label, separators and unit", () => {
    expect(reasonText("partner_network: sources disagree (4000 vs 12000)")).toBe("Partner network size: sources disagree (4,000 vs 12,000 partners)");
    expect(reasonText("partner_network: sources disagree (4000 vs 12000) and no official source")).toBe("Partner network size: sources disagree (4,000 vs 12,000 partners) and no official source");
    expect(reasonText("owner_function: sources disagree (it vs procurement)")).toBe("Who owns the problem: sources disagree (it vs procurement)");
    // A count field whose values aren't numbers gets no unit.
    expect(reasonText("partner_network: sources disagree (large vs small)")).toBe("Partner network size: sources disagree (large vs small)");
  });

  it("uses the client's question label for keys it doesn't know", () => {
    expect(reasonText("hiring_signal: sources disagree (yes vs no)", (k) => (k === "hiring_signal" ? "Hiring for the team" : null))).toBe("Hiring for the team: sources disagree (yes vs no)");
  });

  it("leaves reasons without a stored key as they were", () => {
    for (const r of ["Possible blocker: Acquired, reported by one source only", "Arnab: Email unknown", "Fit 0.31 below floor", ""]) expect(reasonText(r)).toBe(r);
  });

  it("leaves no underscore key on screen", () => {
    expect(reasonText("some_new_key: sources disagree (a vs b)")).not.toMatch(/\w_\w/);
  });
});

describe("industry names", () => {
  it.each([
    ["fmcg", "FMCG"],
    ["Fmcg", "FMCG"],
    ["nbfc lending", "NBFC lending"],
    ["Nbfc lending", "NBFC lending"],
    ["information technology & services", "Information technology & services"],
    ["INFORMATION TECHNOLOGY", "Information technology"],
    ["sap / erp consulting", "SAP / ERP consulting"],
    ["mdm and kyc", "MDM and KYC"],
    ["gst compliance", "GST compliance"],
    ["b2b", "B2B"],
    ["it services", "IT services"],
    ["FMCG / CPG & beverages", "FMCG / CPG & beverages"],
    ["oil & energy", "Oil & energy"],
    ["mechanical_or_industrial_engineering", "Mechanical or industrial engineering"],
    ["b2b saas", "B2B SaaS"],
    ["services by region", "Services by region"],
    ["dry goods", "Dry goods"],
  ])("%s → %s", (input, out) => expect(industryLabel(input)).toBe(out));

  it("shows nothing for a missing industry", () => {
    expect(industryLabel(null)).toBe("");
    expect(industryLabel("  ")).toBe("");
  });
});

describe("plurals", () => {
  it.each([
    [1, "deal", "1 deal"],
    [2, "deal", "2 deals"],
    [0, "deal", "0 deals"],
    [1, "company", "1 company"],
    [3, "company", "3 companies"],
    [2, "person", "2 people"],
    [2, "reply", "2 replies"],
    [2, "day", "2 days"],
    [2, "match", "2 matches"],
    [1200, "email", "1,200 emails"],
  ])("%i %s → %s", (n, one, out) => expect(plural(n, one)).toBe(out));

  it("takes an explicit plural", () => {
    expect(plural(2, "new person", "new people")).toBe("2 new people");
  });
});

describe("dates", () => {
  const d = new Date(2026, 11, 1, 9, 5);

  it("formats every absolute date as 1 Dec 2026", () => {
    expect(formatDate(d)).toBe("1 Dec 2026");
    expect(formatDate(new Date(2026, 8, 29))).toBe("29 Sep 2026");
    expect(formatDate(d.toISOString())).toBe("1 Dec 2026");
    expect(date(d)).toBe("1 Dec 2026");
  });

  it("rewrites ISO dates inside system-written text", () => {
    expect(datesInText("Acme bought a rival (2026-11-29); and Asha replied (2026-12-25)")).toBe("Acme bought a rival (29 Nov 2026); and Asha replied (25 Dec 2026)");
    expect(datesInText("no dates here")).toBe("no dates here");
  });

  it("shows a dash for a missing or broken date", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not a date")).toBe("—");
  });

  it("adds the time of day when asked, in a time zone if given", () => {
    expect(formatDateTime(d)).toBe("1 Dec 2026, 09:05");
    expect(formatDateTime(new Date("2026-12-01T20:00:00Z"), "Asia/Kolkata")).toBe("2 Dec 2026, 01:30");
  });

  it("keeps relative times, and uses the same date once older than a month", () => {
    expect(ago(new Date(Date.now() - 8 * 60_000))).toBe("8m ago");
    const old = new Date(Date.now() - 90 * 86_400_000);
    expect(ago(old)).toBe(formatDate(old));
  });
});

describe("lookalike search label", () => {
  it("names a website the way the search does", () => {
    expect(nameFromDomain("coastalcement.com")).toBe("Coastalcement");
    expect(nameFromDomain("coastal-cement.co.in")).toBe("Coastal Cement");
  });

  it("shows the company's own name when one of its companies made the seed", () => {
    const known = [{ name: "Coastal Cement", domain: "coastalcement.com" }, { name: "Acme", domain: null }];
    expect(seedLabel("Coastalcement", known)).toBe("Coastal Cement");
    expect(seedLabel("Northwind", known)).toBe("Northwind");
    expect(seedLabel(null, known)).toBe("");
  });
});

describe("Account Brain version line", () => {
  it("says which version runs use, without the version id", () => {
    expect(versionLine(undefined)).toBe("Using the built-in version · not edited yet");
    expect(versionLine({ number: 3, createdAt: new Date(2026, 11, 1), isReset: false })).toBe("Version 3, saved 1 Dec 2026");
    expect(versionLine({ number: 4, createdAt: new Date(2026, 11, 2), isReset: true })).toBe("Using the built-in version · restored 2 Dec 2026");
  });
});
