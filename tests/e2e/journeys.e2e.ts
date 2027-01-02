// The main desktop journeys, clicked through in a real browser against the app running on
// stand-in services and sample data. Any page error or failed page load fails the test.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Playwright comes with the machine's browser install (not a project dependency), so it's loaded at run time.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Page = any;
type Browser = any;
type BrowserContext = any;
const require = createRequire(import.meta.url);
const { chromium } = require("playwright") as { chromium: any };
const PORT = Number(process.env.E2E_PORT ?? 3200);
const BASE = `http://localhost:${PORT}`;
const session = JSON.parse(readFileSync(new URL("./.session.json", import.meta.url), "utf8")) as { token: string; client: string; roles: Record<"rep" | "viewer" | "limited" | "newcomer" | "returning" | "founder", string> };

let server: ChildProcess;
let browser: Browser;
let ctx: BrowserContext;
const errors: string[] = [];

// The tests use the wide rail (Approvals, Tasks and Ask Vega listed with counts); one test checks the narrow rail.
async function wide(c: BrowserContext): Promise<BrowserContext> {
  await c.addInitScript(() => { try { localStorage.setItem("abm-nav", "full"); } catch {} });
  return c;
}

async function open(path: string, before?: (p: Page) => void): Promise<Page> {
  const p = await ctx.newPage();
  p.on("pageerror", (e: Error) => errors.push(`${path}: ${e.message}`));
  before?.(p);
  const res = await p.goto(BASE + path, { waitUntil: "networkidle" });
  expect(res?.status(), `${path} loads`).toBeLessThan(400);
  return p;
}

beforeAll(async () => {
  server = spawn("npx", ["next", "start", "-p", String(PORT)], {
    env: { ...process.env, NODE_ENV: "production", VITEST: undefined, GOOGLE_CLIENT_ID: "e2e-client.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "e2e-not-a-secret", DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgresql://abm:abm@localhost:5432/abm_e2e?schema=public", ADAPTER_MODE: "mock", AUTH_SECRET: process.env.AUTH_SECRET ?? "e2e-secret" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/login`)).status < 500) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  browser = await chromium.launch();
  ctx = await wide(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
  await ctx.addCookies([
    { name: "abm_session", value: session.token, url: BASE },
    { name: "abm_mode", value: "super", url: BASE },
    { name: "abm_client", value: session.client, url: BASE },
  ]);
}, 120_000);

afterAll(async () => {
  await browser?.close();
  server?.kill();
  expect(errors, "no page errors").toEqual([]);
});

describe("1. Understand a company", () => {
  it("Companies list → company page → research card with sources and confidence", async () => {
    const p = await open("/accounts");
    const first = p.locator(".dir-table tbody a.dir-co").first();
    await expect(first.count()).resolves.toBeGreaterThan(0);
    await first.click();
    await p.waitForSelector(".peek-drawer");
    await p.locator("[data-peek-open]").click();
    await p.waitForURL(/\/accounts\/[^/?]+$/);
    // "What we know" lives on the Research tab now.
    await p.goto(p.url() + "?tab=research", { waitUntil: "networkidle" });
    const card = p.locator("section:has(h2:text('What we know'))");
    await expect(card.count()).resolves.toBe(1);
    expect(await card.locator(".rs-conf").count()).toBeGreaterThan(0);
    await p.close();
  });
});

describe("2. Find companies", () => {
  it("Market signals shows Recommended today and its controls", async () => {
    const p = await open("/discover");
    await expect(p.locator("#recommended").count()).resolves.toBe(1);
    await p.close();
  });
  it("Lookalikes, Describe companies and Website visitors open", async () => {
    for (const path of ["/import", "/import/lookalikes", "/import/describe", "/import/apollo"]) (await open(path)).close();
  });
});

describe("3. Long tasks don't hold up the app", () => {
  it("Research again › Continue (the pipeline run) answers at once and another section opens straight away", async () => {
    const p = await open("/accounts");
    await p.locator(".dir-table tbody a.dir-co").first().click();
    await p.waitForSelector(".peek-drawer");
    await p.locator("[data-peek-open]").click();
    await p.waitForURL(/\/accounts\/[^/?]+$/);
    const t = Date.now();
    // The pipeline run sits in the page's ⋯ pop-up, under Research again › Continue.
    await p.locator('.pf-rh button[aria-label="Company actions"]').first().click();
    await p.locator("dialog[open]").getByRole("button", { name: /^Continue/ }).click();
    await p.waitForSelector("text=/Started:|Already running|Live research is off/", { timeout: 10_000 });
    expect(Date.now() - t).toBeLessThan(5_000);
    const t2 = Date.now();
    await p.goto(`${BASE}/discover`, { waitUntil: "domcontentloaded" });
    expect(Date.now() - t2).toBeLessThan(5_000);
    await p.close();
  });
});

describe("5. Approving an email", () => {
  it("Approvals shows why the email says what it says", async () => {
    const p = await open("/review");
    expect(await p.locator(".wte").count()).toBeGreaterThan(0);
    expect(await p.locator(".wte").first().innerText()).toMatch(/Why now/);
    await p.close();
  });

  it("each claim is compared with its saved quote, and a reworded one asks once more before approving", async () => {
    // SwiftMove's sample email: its first claim is the quote word for word, its second adds words to it.
    const list = await open("/review?type=draft_approval");
    const href = await list.locator(".dz-item", { hasText: "SwiftMove Logistics" }).first().getAttribute("href");
    await list.close();
    expect(href, "SwiftMove's email is waiting").toBeTruthy();
    const p = await open(href!);
    const claims = p.locator(".dz-claims li");
    await expect(claims.count()).resolves.toBe(2);
    expect(await claims.nth(0).locator(".cm-badge").innerText()).toContain("Matches source");
    expect(await claims.nth(1).locator(".cm-badge").innerText()).toContain("Reworded");
    expect(await claims.nth(1).locator("u").innerText()).toContain("which is the same moment");
    expect(await claims.nth(1).innerText()).toMatch(/Source\s*“SwiftMove Logistics plans to add 3,000 distributors/);
    const text = await p.locator(".dz-claims").innerText();
    expect(text).not.toMatch(/Verified|Checked: the source says this/);
    expect(await p.locator(".rv2-evidence").innerText()).not.toMatch(/Guardrail passed/);

    // Approve asks first; Esc and Back both leave the email waiting.
    const approve = p.locator('form.dz-form [data-key="a"] button');
    const confirm = p.locator(".cm-confirm");
    await approve.click();
    expect(await confirm.innerText()).toContain("1 claim is worded differently from its source. Approve anyway?");
    expect(await p.evaluate(() => document.activeElement?.textContent)).toBe("Approve anyway");
    await p.keyboard.press("Escape");
    await expect(confirm.count()).resolves.toBe(0);
    await approve.click();
    await confirm.getByRole("button", { name: "Back" }).click();
    await expect(confirm.count()).resolves.toBe(0);
    expect(new URL(p.url()).searchParams.get("pick")).toBe(new URL(BASE + href).searchParams.get("pick"));
    await p.close();
  });
});

describe("5b. Approvals renders every kind of item", () => {
  const types = ["draft_approval", "proposed_rejection", "identity_conflict", "contradiction", "needs_human_reply", "no_usable_person"];
  it("opens each item type without an error, with no 'couldn't load' card", async () => {
    for (const t of types) {
      const p = await open(`/review?type=${t}`);
      expect(await p.getByText("This page couldn't load").count(), `${t} renders`).toBe(0);
      await p.close();
    }
  });

  it("an open email draft shows labelled fields, a live word count, and working Approve / Reject buttons", async () => {
    const p = await open("/review?type=draft_approval");
    const form = p.locator("form.dz-form").first();
    await expect(form.count()).resolves.toBe(1);
    for (const [label, name] of [["Subject", "subject"], ["Body", "body"], ["Note", "note"]] as const) {
      const field = form.locator(`[name="${name}"]`);
      const id = await field.getAttribute("id");
      expect(id, `${name} has an id`).toBeTruthy();
      expect(await form.locator(`label[for="${id}"]`).innerText(), `${name} label`).toContain(label);
    }
    // Editing the body updates the word count (the editor is interactive, not just rendered).
    const words = form.locator(".dz-words");
    const before = await words.innerText();
    const body = form.locator('[name="body"]');
    // The count stops at the unsubscribe/footer lines, so add words at the top.
    await body.fill(`One two three four five six seven eight nine ten.\n\n${await body.inputValue()}`);
    await expect.poll(() => words.innerText()).not.toBe(before);
    for (const v of ["approve", "reject"]) {
      const b = form.locator(`button[name="decision"][value="${v}"]`);
      await expect(b.count()).resolves.toBe(1);
      expect(await b.isEnabled(), `${v} enabled`).toBe(true);
    }
    await p.close();
  });

  it("Companies filters still filter, and Add company keeps its labelled fields", async () => {
    const p = await open("/accounts");
    // The filter panel on the page (FilterPanel, not FormField): choosing a value changes the address.
    const filter = p.locator("select:visible").first();
    const before = p.url();
    const value = await filter.locator("option").nth(1).getAttribute("value");
    expect(value, "a filter option to pick").toBeTruthy();
    await filter.selectOption(value!);
    await expect.poll(() => p.url(), { timeout: 10_000 }).not.toBe(before);
    // Add company is the client-side FormField user: each label must point at its input.
    await p.goto(BASE + "/accounts", { waitUntil: "networkidle" });
    await p.locator("button", { hasText: "Add company" }).first().click();
    const name = p.locator('input[name="name"]').first();
    await name.waitFor();
    const nid = await name.getAttribute("id");
    expect(nid, "company name has an id").toBeTruthy();
    expect(await p.locator(`label[for="${nid}"]`).innerText()).toContain("Company name");
    await p.close();
  });
});

describe("5c. One count for what's waiting", () => {
  it("the Approvals count in the menu, Home, Today and Approvals show the same total, and every Approvals tile opens a list of that size", async () => {
    const num = (t: string) => Number((t.match(/\d+/) ?? ["NaN"])[0]);
    const home = await open("/");
    const badge = num(await home.locator('.ab-sb a[href="/review"] .ab-ct').first().innerText());
    const homeCard = num(await home.locator(".h7-metric:first-child strong").innerText());
    await home.close();
    const today = await open("/work/today");
    const todayTab = num(await today.locator('.td3-tabs a[href*="q=decisions"]').first().innerText());
    await today.close();
    const review = await open("/review");
    const all = num(await review.locator('nav[aria-label="Status"] a', { hasText: "Waiting" }).first().innerText());
    const tiles: { href: string; n: number }[] = await review.evaluate(() => [...document.querySelectorAll("a")].filter((a) => /^(Right person\?|Rule out a company\?|Emails to approve|Everything else)/.test(a.textContent ?? "")).map((a) => ({ href: a.getAttribute("href")!, n: Number((a.textContent!.match(/\?(\d+)|approve(\d+)|else(\d+)/) ?? []).slice(1).find(Boolean)) })));
    await review.close();
    expect(badge).toBeGreaterThan(0);
    expect([homeCard, todayTab, all]).toEqual([badge, badge, badge]);
    expect(tiles).toHaveLength(4);
    expect((tiles as { n: number }[]).reduce((t, x) => t + x.n, 0)).toBe(badge);
    for (const t of tiles) {
      if (!t.n) continue;
      const p = await open(t.href);
      expect(await p.locator(".dz-item").count(), `${t.href} lists what its tile counts`).toBe(Math.min(t.n, 50));
      await p.close();
    }
  });
});

describe("4. Daily work", () => {
  it("Home, Today, Approvals and Insights open", async () => {
    for (const path of ["/", "/work/today", "/review", "/pipeline", "/analytics"]) (await open(path)).close();
  });

  it("Home previews a company and a decision in a side panel, and a funnel bar opens its companies", async () => {
    const p = await open("/");
    await p.locator(".h7-tbl tbody tr").first().locator("td").nth(1).click();
    await p.waitForSelector(".peek-drawer");
    expect(p.url()).toMatch(/peek=a_/);
    await p.keyboard.press("Escape");
    await p.waitForURL((u: URL) => !u.search.includes("peek="));
    await p.locator("a.h7-q").first().click();
    await p.waitForSelector(".peek-drawer");
    expect(await p.locator("[data-peek-open]").innerText()).toMatch(/Open in Approvals/);
    await p.goto(BASE + "/accounts?flow=qualified", { waitUntil: "networkidle" });
    expect(await p.locator(".pf-chips").innerText()).toMatch(/Reached: Qualified/);
    await p.close();
  });
});

describe("8. Vega", () => {
  it("opens for a Super Admin with the briefing, chat and company focus, and settles", async () => {
    const p = await open("/vega");
    const text = await p.locator("body").innerText();
    expect(text).toMatch(/Ask Vega/);
    expect(text).toMatch(/waiting for you/);
    expect(await p.locator(".jv-ctx").count()).toBe(1);
    await p.close();
  });

  it("lists the emails to review with each one's weakest point and no verdicts, on /vega and in Home's Vega panel", async () => {
    const p = await open("/vega");
    const card = p.locator(".jv-rec");
    expect(await card.locator("h2").innerText()).toBe("Emails to review, best first");
    const row = (company: string) => card.locator("li", { hasText: company }).first().locator(".jv-rec-weak");
    // SwiftMove's sample email adds words to its source quote; Summit Cables' matches its quote.
    expect(await row("SwiftMove Logistics").innerText()).toBe("Weakest point: 1 claim reworded from its source");
    expect(await row("Summit Cables").innerText()).toBe("No weak points found by the checks");
    expect(await row("Summit Cables").getAttribute("class")).toContain("none");
    const text = await p.locator("body").innerText();
    for (const verdict of [/Strong · approve/, /Passed all \d+ quality checks/, /Right first time/, /Opens with a sourced fact/, /you agreed with Vega/]) expect(text).not.toMatch(verdict);
    await p.close();

    const home = await open("/");
    const tip = (await home.locator("#jo-tip").textContent()) ?? "";
    expect(tip).toMatch(/\d+ emails? to review/);
    expect(tip).not.toMatch(/strong/i);
    await home.locator("button.jo").click();
    await home.waitForSelector(".jo-panel .jv-rec");
    const panel = await home.locator(".jo-panel .jv-rec").innerText();
    expect(panel).toMatch(/Emails to review, best first/i); // shown as a small-caps section label in the panel
    expect(panel).toContain("Weakest point: 1 claim reworded from its source");
    expect(panel).not.toMatch(/Strong · approve|quality checks/);
    await home.keyboard.press("Escape");
    await home.close();
  }, 60_000);
});

// Runs last: these journeys make real decisions on the seeded items.
describe("9. One Approvals workspace for every decision", () => {
  const pick = (p: Page) => new URL(p.url()).searchParams.get("pick");
  const decidedCount = async () => {
    const p = await open("/review?status=decided");
    const n = Number((await p.locator('nav[aria-label="Status"] a', { hasText: "Recently decided" }).innerText()).match(/\d+/)?.[0]);
    await p.close();
    return n;
  };
  const waitingIds = async (path: string) => {
    const p = await open(path);
    const ids = await p.locator(".dz-item").evaluateAll((as: Element[]) => as.map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get("pick")));
    await p.close();
    return ids;
  };
  // An email with a claim worded differently from its source asks once more before it is approved.
  const confirmIfAsked = async (p: Page) => {
    const anyway = p.locator(".cm-confirm button", { hasText: "Approve anyway" });
    if (await anyway.count()) await anyway.click();
  };

  it("Home → Approvals: a Home item opens that exact item, and the decision is recorded", async () => {
    const before = await decidedCount();
    const p = await open("/");
    const link = p.locator('a[href*="/review?type="][href*="pick="]').first();
    const target = new URL(BASE + (await link.getAttribute("href"))).searchParams.get("pick");
    await link.click();
    await p.waitForURL(/\/review\?/);
    expect(pick(p)).toBe(target);
    expect(await p.locator(".dz-item.on").getAttribute("href")).toContain(`pick=${target}`);
    await p.locator(".dz-actions button").first().click(); // the item's main decision
    await confirmIfAsked(p);
    await p.waitForTimeout(9500); // one-click decisions wait 8 s behind Undo before they run
    await p.close();
    expect(await decidedCount()).toBe(before + 1);
    expect(await waitingIds("/review")).not.toContain(target);
  }, 60_000);

  it("Today → Approvals: an email from Today opens in Approvals, is rejected, and the next one opens", async () => {
    const before = await decidedCount();
    const p = await open("/work/today?q=approvals");
    const row = p.locator('a[href*="type=draft_approval&pick="]').first();
    const target = new URL(BASE + (await row.getAttribute("href"))).searchParams.get("pick");
    await row.click();
    await p.waitForURL(/\/review\?/);
    expect(pick(p)).toBe(target);
    await p.locator('form.dz-form button[name="decision"][value="reject"]').click();
    await expect.poll(() => pick(p), { timeout: 15_000 }).not.toBe(target);
    await p.close();
    expect(await decidedCount()).toBe(before + 1);
    expect(await waitingIds("/review?type=draft_approval")).not.toContain(target);
  }, 60_000);

  it("Vega → Approvals: Vega's recommendation links to the email, which is approved in Approvals", async () => {
    const p = await open("/vega");
    expect(await p.getByRole("button", { name: /Approve .* selected/ }).count(), "no separate approve button in Vega").toBe(0);
    const link = p.locator("a.jv-rec-open").first();
    const target = new URL(BASE + (await link.getAttribute("href"))).searchParams.get("pick");
    await link.click();
    await p.waitForURL(/\/review\?/);
    expect(pick(p)).toBe(target);
    await p.locator('form.dz-form button[name="decision"][value="approve"]').click();
    await confirmIfAsked(p);
    await expect.poll(() => pick(p), { timeout: 15_000 }).not.toBe(target);
    await p.close();
    expect(await waitingIds("/review?type=draft_approval")).not.toContain(target);
  }, 60_000);

  it("Edit a draft → approve: the edited email is approved and shows as decided", async () => {
    const p = await open("/review?type=draft_approval");
    const target = pick(p) ?? new URL((await p.locator(".dz-item.on").evaluate((a: Element) => (a as HTMLAnchorElement).href))).searchParams.get("pick");
    const form = p.locator("form.dz-form").first();
    await form.locator('[name="subject"]').fill("Edited in the approvals journey");
    await form.locator('[name="note"]').fill("tightened the subject");
    await form.locator('button[name="decision"][value="approve"]').click();
    await confirmIfAsked(p);
    await expect.poll(async () => (await waitingIds("/review?type=draft_approval")).includes(target), { timeout: 15_000 }).toBe(false);
    await p.close();
    const d = await open(`/review?status=decided&type=draft_approval&pick=${target}`);
    expect(await d.locator(".dz-pane").innerText()).toMatch(/Resolved|Dismissed/);
    expect(await d.locator(".dz-pane button").count(), "decided items are read-only").toBe(0);
    await d.close();
  }, 60_000);

  it("Resolve an item → the next pending item opens straight away", async () => {
    const ids = await waitingIds("/review?type=contradiction");
    expect(ids.length).toBeGreaterThan(1);
    const p = await open(`/review?type=contradiction&pick=${ids[0]}`);
    await p.locator(".dz-actions button", { hasText: "Resolve" }).click();
    await expect.poll(() => pick(p), { timeout: 5_000 }).toBe(ids[1]);
    await p.waitForTimeout(9500);
    await p.close();
    expect(await waitingIds("/review?type=contradiction")).not.toContain(ids[0]);
  }, 60_000);

  it("filters by Checks and Sign-offs, with counts that match the shared totals", async () => {
    const p = await open("/review?kind=approval");
    // The Type menu lists All types, Checks, Sign-offs first.
    await p.locator(".pf-pick-btn", { hasText: /^Type:/ }).first().click();
    const seg = await p.locator('dialog[open] [role="menu"] a').allTextContents();
    await p.keyboard.press("Escape");
    const n = (s: string) => Number(s.match(/\d+/)?.[0]);
    expect(n(seg[0])).toBe(n(seg[1]) + n(seg[2]));
    expect(await p.locator(".dz-item").count()).toBe(Math.min(n(seg[2]), 50));
    await p.close();
  });
});

describe("10. One Vega everywhere", () => {
  it("no floating buttons: other pages open Vega from the sidebar, and Home keeps its core", async () => {
    const accounts = await open("/accounts");
    expect(await accounts.locator(".assistant-fab, .vg-fab").count()).toBe(0);
    await accounts.locator(".ab-sb .ab-vega").click();
    await accounts.waitForSelector(".jo-panel");
    await accounts.close();
    const home = await open("/");
    await home.locator("button.jo").click();
    await home.waitForSelector(".jo-panel");
    expect(await home.locator(".jo-panel .jo-hist").count()).toBe(1);
    expect(await home.locator(".jo-panel .jo-tools .jv-week").count(), '"This week" sits in the panel\'s top row of controls').toBe(1);
    await home.keyboard.press("Escape");
    await home.close();
  });

  it("on a company page, Ctrl+J opens Vega focused on that company, with a link to the full workspace", async () => {
    const list = await open("/accounts");
    const link = list.locator(".dir-table tbody a.dir-co").first();
    const peek = new URL(BASE + (await link.getAttribute("href"))).searchParams.get("peek")!; // a_<id>
    const name = (await link.locator("b, strong").first().innerText().catch(async () => (await link.innerText()).split("\n")[0])).trim();
    await list.close();
    const id = peek.slice(2);
    const p = await open(`/accounts/${id}`);
    await p.keyboard.press("Control+j");
    await p.waitForSelector(".jo-panel");
    await expect.poll(() => p.locator(".jo-focus").innerText().catch(() => ""), { timeout: 10_000 }).toContain(name);
    expect(await p.locator(".jo-full").getAttribute("href")).toContain(`a=${id}`);
    await p.close();
    // A company previewed in the side panel of the list counts too.
    const prev = await open(`/accounts?peek=${peek}`);
    await prev.locator(".ab-sb .ab-vega").click();
    await expect.poll(() => prev.locator(".jo-focus").innerText().catch(() => ""), { timeout: 10_000 }).toContain(name);
    await prev.close();
  });

  it('"This week" answers from the records inside the panel, without leaving the page', async () => {
    const p = await open("/analytics");
    const before = p.url();
    await p.locator(".ab-sb .ab-vega").click();
    await p.waitForSelector(".jo-panel");
    await p.locator(".jo-panel .jv-week").click();
    await expect.poll(() => p.locator(".jo-panel .jv-a-title").first().innerText().catch(() => ""), { timeout: 20_000 }).toMatch(/^This week/);
    expect(p.url()).toBe(before);
    await p.locator(".jo-panel .jo-hist").click();
    expect(await p.locator(".jo-history").innerText()).toMatch(/New conversation/);
    await p.close();
  });
});

describe("11. Navigation", () => {
  // Every module page: the browser title, heading, trail, sub-tab and rail all name the same page.
  const PAGES: { href: string; label: string; section: string; title?: string; h1?: RegExp | null }[] = [
    { href: "/accounts", label: "Companies", section: "Accounts" },
    { href: "/people", label: "People", section: "Accounts" },
    { href: "/accounts/coverage", label: "Coverage", section: "Accounts", title: "Buying-group coverage", h1: /^Coverage$/ },
    { href: "/signals", label: "Signals", section: "Accounts" },
    { href: "/import", label: "All ways in", section: "Prospecting", h1: null },
    { href: "/import/upload", label: "Upload CSV", section: "Prospecting", h1: null },
    { href: "/import/describe", label: "Describe companies", section: "Prospecting", h1: null },
    { href: "/import/lookalikes", label: "Lookalikes", section: "Prospecting", h1: null },
    { href: "/import/apollo", label: "Website visitors", section: "Prospecting", h1: null },
    { href: "/discover", label: "Market signals", section: "Prospecting" },
    { href: "/work/today", label: "Today", section: "Engage", h1: /^Today/ },
    { href: "/review", label: "Approvals", section: "Engage" },
    { href: "/outreach", label: "Emails", section: "Engage" },
    { href: "/handoffs", label: "Hand-offs", section: "Engage" },
    { href: "/crm/opportunities", label: "Deals", section: "Engage" },
    { href: "/crm/tasks", label: "Tasks", section: "Engage" },
    { href: "/overview", label: "Program overview", section: "Insights" },
    { href: "/analytics", label: "What's working", section: "Insights" },
    { href: "/pipeline", label: "Behind the scenes", section: "Insights" },
    { href: "/admin", label: "Overview", section: "Admin", title: "Admin overview" },
    { href: "/admin/integrations", label: "Integrations", section: "Admin" },
    { href: "/brain", label: "Account Brain", section: "Admin" },
    { href: "/settings", label: "Settings", section: "Admin" },
    { href: "/team", label: "Team & Access", section: "Admin" },
  ];
  const FIRST = new Set(["/accounts", "/import", "/work/today", "/overview", "/admin"]);
  const consoleErrors: string[] = [];
  const watch = (p: Page, where: string) => p.on("console", (m: any) => m.type() === "error" && !/status of 404/.test(m.text()) && consoleErrors.push(`${where}: ${m.text().slice(0, 160)}`));
  // A module's pages are listed in its rail pop-up: open it, read them, close it.
  const tabs = async (p: Page, section = "Admin") => {
    await p.locator(`.ab-sb .rl-way[title="${section}"]`).click();
    const d = p.getByRole("dialog", { name: section });
    const out = (await d.locator(".v7-link").allInnerTexts()).map((t: string) => t.replace(/\d+$/, "").trim());
    await p.keyboard.press("Escape");
    await d.waitFor({ state: "detached" });
    return out;
  };
  async function as(role: "rep" | "viewer" | "limited" | "full") {
    const c = await wide(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
    await c.addCookies([
      { name: "abm_session", value: role === "full" ? session.token : session.roles[role], url: BASE },
      { name: "abm_mode", value: "super", url: BASE }, // asked for by everyone; only Super Admins get it
      { name: "abm_client", value: session.client, url: BASE },
    ]);
    return c;
  }

  it("every module page: title, heading, trail, active menu item and its module agree", async () => {
    for (const pg of PAGES) {
      const p = await open(pg.href, (x) => watch(x, pg.href));
      expect(await p.title(), pg.href).toBe(`${pg.title ?? pg.label} · ABM Intelligence`);
      if (pg.h1 !== null) expect((await p.locator("main h1").first().textContent())?.trim(), pg.href).toMatch(pg.h1 ?? new RegExp(`^${pg.label}$`));
      expect((await p.locator('.nav-crumbs [aria-current="page"]').textContent())?.trim(), pg.href).toBe(FIRST.has(pg.href) ? pg.section : pg.label);
      if (pg.section === "Accounts") {
        // The records sit in the rail itself.
        expect((await p.locator(".ab-sb .rl-grp.direct .ab-ni.on .ab-ni-l").innerText()).trim(), pg.href).toBe(pg.label);
      } else {
        // Every other module is one rail button, lit while on one of its pages; its pop-up marks the page.
        const way = p.locator(".ab-sb .rl-way.current");
        expect(await way.getAttribute("title"), pg.href).toBe(pg.section);
        await way.click();
        expect((await p.locator('dialog[open] a[aria-current="page"]').innerText()).trim(), pg.href).toContain(pg.label);
      }
      await p.close();
    }
    const home = await open("/");
    expect(await home.title()).toBe("Home · ABM Intelligence");
    await home.close();
  }, 180_000);

  it("old addresses still redirect, and a company page names the company and links back up", async () => {
    for (const [from, to] of [["/companies", "/accounts"], ["/crm", "/people"], ["/crm/contacts", "/people"], ["/work", "/work/today"], ["/jarvis", "/vega"]]) {
      const p = await open(from);
      expect(new URL(p.url()).pathname, from).toBe(to);
      await p.close();
    }
    const list = await open("/accounts");
    const id = (await list.locator(".dir-table tbody a.dir-co").first().getAttribute("href"))!.match(/a_([^&]+)/)![1];
    await list.close();
    const p = await open(`/accounts/${id}`, (x) => watch(x, "company"));
    const name = (await p.locator("main h1").first().textContent())!.trim();
    expect(await p.title()).toBe(`${name} · ABM Intelligence`);
    expect(await p.locator('.nav-crumbs [aria-current="page"]').count()).toBe(0);
    await p.locator('.nav-crumbs a[href="/accounts"]').click();
    await p.waitForURL(/\/accounts$/);
    await p.close();
  });

  it("the narrow rail opens a module's pages in a pop-up, and widening is remembered", async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await c.addCookies([{ name: "abm_session", value: session.token, url: BASE }, { name: "abm_mode", value: "super", url: BASE }, { name: "abm_client", value: session.client, url: BASE }]);
    const p = await c.newPage();
    watch(p, "narrow rail");
    await p.goto(`${BASE}/accounts`, { waitUntil: "networkidle" });
    expect(await p.locator('.ab-sb a[href="/review"]').isVisible()).toBe(false);
    await p.locator(".rl-way", { hasText: "Engage" }).click();
    await p.getByRole("dialog", { name: "Engage" }).locator('a[href="/review"]').click();
    await p.waitForURL(/\/review/);
    expect(await p.locator(".rl-way.current").count()).toBe(1);
    await p.locator(".rl-id").click();
    expect(await p.evaluate(() => [document.documentElement.dataset.nav, localStorage.getItem("abm-nav")])).toEqual(["wide", "full"]);
    expect(await p.locator('.ab-sb a[href="/crm/tasks"]').isVisible()).toBe(true);
    await c.close();
  });

  it("works from the keyboard: skip link, tabs, and the command palette", async () => {
    const p = await open("/crm/opportunities", (x) => watch(x, "keyboard"));
    await p.keyboard.press("Tab");
    expect(await p.evaluate(() => document.activeElement?.textContent)).toBe("Skip to content");
    await p.locator('.ab-sb a[href="/crm/tasks"]').focus();
    await p.keyboard.press("Enter");
    await p.waitForURL(/\/crm\/tasks$/);
    expect(await p.locator('.ab-sb a[href="/crm/tasks"]').getAttribute("aria-current")).toBe("page");
    await p.keyboard.press("Control+k");
    await p.locator(".palette-list").waitFor();
    await p.keyboard.type("What's working");
    await p.locator('.palette-list [role="option"]', { hasText: "What's working" }).first().waitFor();
    await p.keyboard.press("Enter");
    await p.waitForURL(/\/analytics$/);
    await p.close();
  });

  it("shows each role only what it can open: Rep, Viewer, limited and full Super Admin", async () => {
    const want = { rep: false, viewer: false, limited: true, full: true } as const;
    for (const role of ["rep", "viewer", "limited", "full"] as const) {
      const c = await as(role);
      const p = await c.newPage();
      p.on("pageerror", (e: Error) => errors.push(`${role}: ${e.message}`));
      watch(p, role);
      await p.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
      expect((await tabs(p)).includes("Team & Access"), role).toBe(want[role]);
      // Today → Approvals is open to everyone.
      await p.goto(`${BASE}/work/today`, { waitUntil: "networkidle" });
      await p.locator('.ab-sb a[href="/review"]').click();
      await p.waitForURL(/\/review/);
      expect((await p.locator("main h1").first().textContent())?.trim(), role).toBe("Approvals");
      // Vega stays with Super Admins covering the client.
      expect(await p.locator(".ab-sb .ab-vega").count(), role).toBe(want[role] ? 1 : 0);
      // The palette offers Team & Access to Super Admins only.
      await p.keyboard.press("Control+k");
      await p.locator(".palette-list").waitFor();
      await p.keyboard.type("Team & Access");
      await p.waitForTimeout(400);
      expect(await p.locator('.palette-list [role="option"]', { hasText: "Team & Access" }).count(), role).toBe(want[role] ? 1 : 0);
      await p.keyboard.press("Escape");
      await p.waitForLoadState("networkidle");
      // The page itself still decides: no Super Admin, no Team & Access.
      await p.goto(`${BASE}/team`, { waitUntil: "networkidle" });
      if (want[role]) {
        expect((await p.locator("main h1").first().textContent())?.trim(), role).toBe("Team & Access");
        const sections = await p.locator(".tm-tabs").innerText();
        expect(sections, role).toMatch(/Clients/);
        expect(/System health/.test(sections), role).toBe(role === "full");
      } else {
        // Not found (streamed, so the status line is already sent): nothing of the page shows.
        expect(await p.locator("main").innerText(), role).toMatch(/This page isn.t here/);
        expect(await p.locator(".tm-tabs").count(), role).toBe(0);
      }
      await c.close();
    }
  }, 120_000);

  it("switching client changes the workspace and shows only that client's companies", async () => {
    const c = await as("full");
    const p = await c.newPage();
    p.on("pageerror", (e: Error) => errors.push(`clients: ${e.message}`));
    watch(p, "clients");
    await p.goto(`${BASE}/clients`, { waitUntil: "networkidle" });
    expect(await p.title()).toBe("Clients · ABM Intelligence");
    expect((await p.locator("main h1").textContent())?.trim()).toBe("Clients");
    await p.locator("li.ac-card", { hasText: "Second client" }).getByRole("button", { name: /Open client/ }).click();
    await p.waitForURL(`${BASE}/`);
    await p.goto(`${BASE}/accounts`, { waitUntil: "networkidle" });
    expect(await p.locator(".nav-crumbs").innerText()).toMatch(/Clients[\s\S]*Second client[\s\S]*Accounts/);
    expect(await p.locator(".dir-table tbody a.dir-co").count()).toBe(0);
    await p.goto(`${BASE}/clients`, { waitUntil: "networkidle" });
    await p.locator("li.ac-card", { hasText: "Sample client" }).getByRole("button", { name: /Open client/ }).click();
    await p.waitForURL(`${BASE}/`);
    await p.goto(`${BASE}/accounts`, { waitUntil: "networkidle" });
    expect(await p.locator(".dir-table tbody a.dir-co").count()).toBeGreaterThan(0);
    await c.close();
    expect(consoleErrors, "no console errors").toEqual([]);
  }, 60_000);
});

// Runs last: it ends the Rep's sessions and removes the Viewer.
describe("12. Session security", () => {
  async function signedIn(token: string) {
    const c = await wide(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
    await c.addCookies([
      { name: "abm_session", value: token, url: BASE },
      { name: "abm_client", value: session.client, url: BASE },
    ]);
    return c;
  }
  /** What an old cookie gets now, straight from the server (no browser redirects followed). */
  async function withCookie(token: string, path: string, init: RequestInit = {}) {
    const res = await fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers as Record<string, string>), cookie: `abm_session=${token}; abm_client=${session.client}` } });
    return { status: res.status, location: res.headers.get("location") ?? "", body: await res.text(), cleared: /abm_session=;/.test(res.headers.get("set-cookie") ?? "") };
  }
  /** Use a row's menu on Team & Access, and wait until the change has been saved. */
  async function menu(admin: Page, name: string, item: string) {
    await admin.locator(`button[aria-label="More for ${name}"]`).first().click();
    const saved = admin.waitForResponse((r: { request: () => { method: () => string; headers: () => Record<string, string> } }) => r.request().method() === "POST" && Boolean(r.request().headers()["next-action"]));
    await admin.locator("dialog[open]").getByRole("menuitem", { name: item }).click();
    // A step that ends access asks first, in the v7 confirm pop-up.
    const ask = admin.getByRole("dialog", { name: "Are you sure?" });
    if (await ask.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await ask.getByRole("button", { name: "Confirm" }).click();
    await saved;
  }

  it("Sign out everywhere and Remove access end that person's open sessions at once; nobody else is affected", async () => {
    // The sign-in page offers Google only: no email box, one button that starts Google sign-in.
    const outCtx = await wide(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
    const out = await outCtx.newPage();
    await out.goto(BASE + "/login?next=%2Faccounts", { waitUntil: "networkidle" });
    expect(await out.locator("input[name=email]").count()).toBe(0);
    const google = out.getByRole("link", { name: "Continue with Google" });
    expect(await google.getAttribute("href")).toBe("/login/google?next=%2Faccounts");
    await outCtx.close();
    // The Rep is signed in (a Google session; Google itself can't be reached from the test); the Viewer is already working.
    const repCtx = await signedIn(session.roles.rep);
    const rep = await repCtx.newPage();
    // Reps open on their own companies; "any" shows everyone's, proving the session reads data.
    await rep.goto(BASE + "/accounts?owner=any", { waitUntil: "networkidle" });
    expect(await rep.locator(".dir-table tbody a.dir-co").count()).toBeGreaterThan(0);
    const repToken = (await repCtx.cookies()).find((c: { name: string; value: string }) => c.name === "abm_session")!.value;
    const viewerCtx = await signedIn(session.roles.viewer);
    const viewer = await viewerCtx.newPage();
    await viewer.goto(BASE + "/work/today", { waitUntil: "networkidle" });
    expect(new URL(viewer.url()).pathname).toBe("/work/today");

    // A Super Admin signs the Rep out everywhere from Team & Access.
    const admin = await open("/team?tab=people");
    await menu(admin, "E2E Rep", "Sign out everywhere");

    // The Rep's very next click: sent to sign in, told why, and the old cookie is gone.
    await rep.goto(BASE + "/accounts", { waitUntil: "networkidle" });
    expect(new URL(rep.url()).pathname).toBe("/login");
    expect(new URL(rep.url()).searchParams.get("e")).toBe("ended");
    expect(await rep.locator(".lg-alert").innerText()).toMatch(/session has ended/i);
    expect((await repCtx.cookies()).some((c: { name: string; value: string }) => c.name === "abm_session" && c.value)).toBe(false);

    // The old cookie, used directly: no page, no data, no server action.
    const page = await withCookie(repToken, "/accounts");
    expect(page.status).toBe(307);
    expect(page.location).toMatch(/\/login\?next=%2Faccounts&e=ended$/);
    expect(page.body).not.toMatch(/Brightpath/);
    expect(page.cleared).toBe(true);
    const data = await withCookie(repToken, "/accounts", { headers: { RSC: "1" } });
    expect(data.status).toBe(307);
    expect(data.body).not.toMatch(/Brightpath/);
    const action = await withCookie(repToken, "/accounts", { method: "POST", headers: { "next-action": "0".repeat(42), "content-type": "text/plain;charset=UTF-8" }, body: "[]" });
    expect(action.status).toBe(401);
    expect(await (await fetch(BASE + "/api/jobs/mine", { redirect: "manual", headers: { cookie: `abm_session=${repToken}` } })).status).toBe(307);

    // Remove access for the Viewer: the same, on the next click.
    await menu(admin, "E2E Viewer", "Remove from team");
    await viewer.goto(BASE + "/work/today", { waitUntil: "networkidle" });
    expect(new URL(viewer.url()).pathname).toBe("/login");
    expect((await withCookie(session.roles.viewer, "/accounts")).body).not.toMatch(/Brightpath/);

    // Everyone else carries on: the Super Admin and the limited Super Admin.
    await admin.goto(BASE + "/accounts", { waitUntil: "networkidle" });
    expect(new URL(admin.url()).pathname).toBe("/accounts");
    expect(await admin.locator(".dir-table tbody a.dir-co").count()).toBeGreaterThan(0);
    const limited = await withCookie(session.roles.limited, "/accounts");
    expect(limited.status).toBe(200);
    expect(limited.body).toMatch(/Brightpath/);
    await repCtx.close();
    await viewerCtx.close();
  }, 90_000);
});

describe("13. Website visitors", () => {
  const seeded = JSON.parse(readFileSync(new URL("./.visitors.json", import.meta.url), "utf8")) as { inPipeline: string | null };
  const rowOf = (p: Page, name: string) => p.locator("table.data tbody tr", { hasText: name }).first();

  it("shows annual revenue and employees (or Not available) and adds a company to the pipeline once; the state survives a reload", async () => {
    const p = await open("/import/apollo");
    for (const h of ["Annual revenue", "Employees", "ABM pipeline"]) await p.getByRole("columnheader", { name: h }).waitFor();
    // A company already in the pipeline: its own record's figures, and no second add.
    if (seeded.inPipeline) {
      const known = rowOf(p, seeded.inPipeline);
      expect(await known.getByRole("button", { name: /Added to pipeline/ }).isDisabled()).toBe(true);
      expect(await known.innerText()).toMatch(/Company record/);
    }
    // A new visitor with nothing recorded: no figures made up.
    const lumen = rowOf(p, "Lumen Retail");
    expect((await lumen.innerText()).match(/Not available/g)?.length).toBe(2);
    await lumen.getByRole("button", { name: "Add to pipeline: Lumen Retail" }).click();
    const dialog = p.getByRole("dialog", { name: "Confirm ABM pipeline import" });
    await dialog.waitFor();
    await dialog.getByRole("button", { name: /Add 1 eligible company to pipeline/ }).click();
    const added = () => rowOf(p, "Lumen Retail").getByRole("button", { name: /Added to pipeline/ });
    await added().waitFor({ timeout: 30_000 });
    expect(await added().isDisabled()).toBe(true);
    // A refresh reads the state from the records: still added, and no Add button to press twice.
    await p.reload({ waitUntil: "networkidle" });
    expect(await added().isDisabled()).toBe(true);
    expect(await rowOf(p, "Lumen Retail").getByRole("button", { name: "Add to pipeline: Lumen Retail" }).count()).toBe(0);
    await p.close();
  });
});

describe("14. Motion", () => {
  type Fold = { t: number; h: number; inert: boolean };
  // Record, frame by frame, the height of any row that is closing up (Collapse marks it data-leaving).
  const watchFolds = (p: Page) => p.evaluate(() => {
    const w = window as unknown as { __folds: Fold[] };
    w.__folds = [];
    const tick = () => {
      const el = document.querySelector<HTMLElement>("[data-leaving]");
      if (el) w.__folds.push({ t: performance.now(), h: el.getBoundingClientRect().height, inert: el.inert });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const folds = (p: Page): Promise<Fold[]> => p.evaluate(() => (window as unknown as { __folds: Fold[] }).__folds);
  const expectFold = (f: Fold[]) => {
    expect(f.length, "the row closed up over several frames").toBeGreaterThan(3);
    expect(f.every((x) => x.inert), "a row on its way out can't be clicked").toBe(true);
    expect(f[0].h).toBeGreaterThan(20);
    expect(f.at(-1)!.h).toBeLessThan(4);
    f.slice(1).forEach((x, i) => expect(x.h, "it only ever gets smaller").toBeLessThanOrEqual(f[i].h + 0.5));
    const ms = f.at(-1)!.t - f[0].t;
    expect(ms, "short: about 200 ms").toBeGreaterThan(100);
    expect(ms).toBeLessThan(500);
  };
  // How far the highlight is from covering the item exactly: the largest gap at any edge, in pixels.
  const gap = async (bar: Page, item: Page) => {
    const m = await bar.locator(":scope > .glide").boundingBox(), i = await item.boundingBox();
    return Math.max(Math.abs(m.x - i.x), Math.abs(m.y - i.y), Math.abs(m.width - i.width), Math.abs(m.height - i.height));
  };

  it("a tab's highlight moves to the clicked tab at once, and stays with it once the page has changed", async () => {
    const p = await open("/work/today?q=decisions");
    // Hold the page's answer back, so the moment before the page changes can be seen.
    await p.route("**/*", async (route: any) => {
      if (route.request().headers()["rsc"]) await new Promise((r) => setTimeout(r, 1200));
      await route.continue();
    });
    const bar = p.locator(".td3-tabs");
    await expect.poll(() => bar.getAttribute("data-glide")).toBe("on");
    expect(await gap(bar, bar.locator(".tab.active"))).toBeLessThan(0.5);
    const currentColour = await bar.locator(".tab.active").evaluate((e: HTMLElement) => getComputedStyle(e).color);
    const tasks = bar.locator('a[href*="q=tasks"]');
    await tasks.click();
    await p.waitForTimeout(300); // past the label's colour fade, well before the page answers
    expect(p.url(), "the page has not changed yet").toContain("q=decisions");
    expect(await bar.getAttribute("data-glide")).toBe("pick");
    expect(await gap(bar, tasks), "the highlight is already under the clicked tab").toBeLessThan(0.5);
    expect(await tasks.evaluate((e: HTMLElement) => getComputedStyle(e).color), "which reads as the current one").toBe(currentColour);
    await p.waitForURL(/q=tasks/);
    await expect.poll(() => bar.getAttribute("data-glide")).toBe("on");
    expect(await bar.locator(".tab.active").getAttribute("href")).toContain("q=tasks");
    expect(await gap(bar, bar.locator(".tab.active"))).toBeLessThan(0.5);
    await p.close();
  });

  it("every kind of bar shows one highlight, on its current item", async () => {
    for (const [path, barSel, current] of [
      ["/crm/tasks", ".k-seg", "a.on"],
      ["/review", ".pf-views", "a.on"],
      ["/me", ".k-seg", 'button[aria-pressed="true"]'],
    ] as const) {
      const p = await open(path);
      const bar = p.locator(barSel).first();
      await expect.poll(() => bar.getAttribute("data-glide"), { message: path }).toBe("on");
      const item = bar.locator(`:scope > ${current}`);
      expect(await gap(bar, item), `${path}: the highlight covers the current item`).toBeLessThan(0.5);
      // The item's own highlight is off, so there is only ever one.
      const own = await item.evaluate((e: HTMLElement) => ({ bg: getComputedStyle(e).backgroundColor, after: getComputedStyle(e, "::after").content }));
      expect(own.bg, path).toBe("rgba(0, 0, 0, 0)");
      expect(own.after, path).toBe("none");
      await p.close();
    }
  });

  it("a task marked done closes up in place, then leaves", async () => {
    const p = await open("/crm/tasks");
    const row = p.locator("li.tk-row").first();
    const id = await row.locator('input[name="ids"]').getAttribute("value");
    await watchFolds(p);
    await row.getByRole("button", { name: "Mark done" }).click();
    await p.locator(`input[name="ids"][value="${id}"]`).waitFor({ state: "detached", timeout: 15_000 });
    expectFold(await folds(p));
    expect(await p.locator("[data-leaving]").count()).toBe(0);
    await p.close();
  });

  it("a decision closes up in Approvals once it is sent, and the queue moves up into its place", async () => {
    const p = await open("/review?type=proposed_rejection");
    const target = new URL(BASE + (await p.locator(".dz-item.on").getAttribute("href"))).searchParams.get("pick");
    await watchFolds(p);
    await p.locator(".dz-actions button").first().click();
    // It waits behind Undo for 8 seconds, then is sent and closes up.
    await p.waitForFunction((t: string) => !document.querySelector(`.dz-item[href*="pick=${t}"]`), target, { timeout: 20_000 });
    expectFold(await folds(p));
    await p.close();
  }, 60_000);

  it("menus open as v7 pop-ups that ease in", async () => {
    const p = await open("/people?view=list");
    // A row's ⋯ opens a centred pop-up titled with the person, listing their actions.
    await p.locator('button[aria-label^="Actions for"]').first().click();
    const row = p.locator("dialog.v7d[open]");
    expect(await row.evaluate((el: HTMLElement) => getComputedStyle(el).animationName)).toBe("v7d-in");
    expect(await row.locator('[role="menu"] :is(a, button)').count()).toBeGreaterThan(0);
    await p.keyboard.press("Escape");
    await row.waitFor({ state: "detached" });
    // The account button opens the workspace pop-up.
    await p.getByRole("button", { name: /^Account:/ }).click();
    expect(await p.locator("dialog.v7d[open]").evaluate((el: HTMLElement) => getComputedStyle(el).animationName)).toBe("v7d-in");
    await p.close();
  });

  it("with reduced motion, a finished task just goes and menus just appear", async () => {
    const p = await open("/crm/tasks");
    await p.emulateMedia({ reducedMotion: "reduce" });
    const row = p.locator("li.tk-row").first();
    const id = await row.locator('input[name="ids"]').getAttribute("value");
    await watchFolds(p);
    await row.getByRole("button", { name: "Mark done" }).click();
    await p.locator(`input[name="ids"][value="${id}"]`).waitFor({ state: "detached", timeout: 15_000 });
    expect(await folds(p), "no frame of a row closing up").toEqual([]);
    await p.getByRole("button", { name: /^Account:/ }).click();
    expect(await p.locator("dialog.v7d[open]").evaluate((el: HTMLElement) => getComputedStyle(el).animationName)).toBe("none");
    await p.close();
  });
});

describe("15. Page entrances leave nothing behind", () => {
  // The page and each of its sections animate in. A filled animation would keep each section in
  // its own layer afterwards: menus opened under the next section, and fixed bars were placed
  // against their section instead of the screen. For each visible item of an open menu: is it
  // what a click at its middle would hit?
  const covered = (menu: Page): Promise<string[]> => menu.evaluate((m: HTMLElement) =>
    [...m.querySelectorAll<HTMLElement>("a, button")].filter((el) => el.getBoundingClientRect().height > 0).flatMap((el) => {
      const b = el.getBoundingClientRect();
      return m.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)) ? [] : [el.textContent!.trim()];
    }));
  const settle = (p: Page) => p.waitForTimeout(700); // the entrance (420 ms, staggered) has played
  const openMenu = async (p: Page, button: Page): Promise<Page> => {
    await button.evaluate((el: HTMLElement) => el.scrollIntoView({ block: "center" }));
    await button.click();
    await p.waitForTimeout(300); // the pop-up's ease-in
    const menu = p.locator('dialog[open] [role="menu"]');
    expect(await menu.locator("a, button").count(), "the menu opened").toBeGreaterThan(0);
    return menu;
  };

  it("once played, the page and its sections hold no animation", async () => {
    const p = await open("/work/today");
    await settle(p);
    const held = await p.evaluate(() => [...document.querySelectorAll(".page-enter, .page-enter > *")].flatMap((el) => el.getAnimations().map((a) => `${el.className}: ${(a as CSSAnimation).animationName}`)));
    expect(held).toEqual([]);
    await p.close();
  });

  it.each<[string, string, (p: Page) => Page]>([
    ["Today: the ⋯ menu, over the first card", "/work/today", (p) => p.locator('header.pf-head button[aria-label="More actions"]').first()],
    ["Approvals: the Type filter, over the evidence", "/review", (p) => p.locator(".pf-pick-btn", { hasText: /^Type:/ }).first()],
    ["People: the last row's menu, over the pager", "/people?view=list", (p) => p.locator('button[aria-label^="Actions for"]').last()],
  ])("menus open on top. %s", async (_name, path, find) => {
    const p = await open(path);
    await settle(p);
    const menu = await openMenu(p, find(p));
    expect(await covered(menu), `${path}: menu items hidden under another part of the page`).toEqual([]);
    await p.close();
  });

  it("ticking a company brings the bulk-action bar up at the bottom of the screen", async () => {
    const p = await open("/accounts");
    await settle(p);
    await p.locator('input[name="ids"]').first().check();
    const bar = p.locator(".pf-bulk.on");
    await bar.waitFor();
    await p.waitForTimeout(300); // it slides up
    const at = await bar.evaluate((el: HTMLElement) => { const b = el.getBoundingClientRect(); return { gap: innerHeight - b.bottom, off: b.left + b.width / 2 - innerWidth / 2 }; });
    expect(Math.abs(at.gap - 24), "24 px above the bottom of the screen, not of the list").toBeLessThan(2);
    expect(Math.abs(at.off), "centred on the screen").toBeLessThan(2);
    const menu = await openMenu(p, bar.locator('button[aria-haspopup="dialog"]').first());
    expect(await covered(menu)).toEqual([]);
    await p.close();
  });

  it("a sticky toolbar stays above the list scrolling under it", async () => {
    const p = await open("/people?view=list");
    await settle(p);
    // The shell's top bar also sticks at the top and sits over the stuck toolbar; take it out of
    // the way so the toolbar is compared with the list alone.
    await p.addStyleTag({ content: "header.nav { visibility: hidden !important; }" });
    await p.locator('button[aria-label^="Actions for"]').nth(12).evaluate((el: HTMLElement) => el.scrollIntoView({ block: "start" }));
    await p.waitForTimeout(100);
    const r = await p.locator(".pf-bar.sticky").evaluate((bar: HTMLElement) => {
      const b = bar.getBoundingClientRect(), list = document.querySelector(".pf-table")!.getBoundingClientRect();
      return { under: list.top < b.top, onTop: [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].every((f) => bar.contains(document.elementFromPoint(b.left + b.width * f, b.top + b.height / 2))) };
    });
    expect(r.under, "the list has scrolled under the toolbar").toBe(true);
    expect(r.onTop, "the toolbar covers the list, not the other way round").toBe(true);
    await p.close();
  });

  it("with reduced motion nothing animates in, and menus open on top", async () => {
    const p = await open("/work/today");
    await p.emulateMedia({ reducedMotion: "reduce" });
    const menu = await openMenu(p, p.locator('header.pf-head button[aria-label="More actions"]').first());
    expect(await covered(menu)).toEqual([]);
    await p.close();
  });
});

describe("16. Approvals grouped by reason", () => {
  const group = (p: Page, reason: string) => p.locator(".rv2-group", { has: p.locator(".rv2-gt", { hasText: reason }) });
  const heads = (p: Page) => p.locator(".rv2-gt").allTextContents();

  it("groups waiting items by type and reason, with group decisions only for rule-outs and people", async () => {
    const p = await open("/review");
    expect(await heads(p)).toEqual(expect.arrayContaining(["Outside target countries 9", "Too small 4", "Acquired 3", "Competitor 1"]));
    expect(await group(p, "Outside target countries").locator(".rv2-ghead button").allTextContents()).toEqual(["Rule out all 9 ⇧R", "Keep all 9 ⇧A"]);
    expect(await group(p, "Email to approve").locator(".rv2-ghead button").count(), "emails are decided one at a time").toBe(0);
    expect(await group(p, "Competitor").locator(".rv2-ghead button").count(), "a group of one is decided in the pane").toBe(0);
    await p.getByRole("link", { name: "One by one" }).click();
    await p.waitForURL(/list=one/);
    expect(await p.locator(".rv2-group").count()).toBe(0);
    await p.close();
  });

  it("lists who a group decision applies to, and Undo leaves every item waiting", async () => {
    const p = await open("/review");
    const g = group(p, "Acquired");
    await g.locator("button", { hasText: "Rule out all 3" }).click();
    expect(await g.locator(".rv2-gwho li").count()).toBe(3);
    expect(await p.locator(".k-toast").textContent()).toContain("3 companies ruled out");
    await p.locator(".k-toast-undo").click();
    await p.waitForTimeout(9000); // past the 8 seconds: nothing was sent
    await p.reload({ waitUntil: "networkidle" });
    expect(await heads(p)).toContain("Acquired 3");
    await p.close();
  });

  it("Shift+R rules out the group you are in once the 8 seconds pass, and says what happened", async () => {
    const p = await open("/review");
    await group(p, "Too small").locator(".dz-item").first().focus();
    await p.keyboard.press("Shift+R");
    expect(await p.locator(".k-toast").textContent()).toContain("4 companies ruled out");
    await p.locator("[role=status]", { hasText: "4 ruled out" }).waitFor({ timeout: 15000 });
    await p.waitForTimeout(500);
    expect(await heads(p)).not.toContain("Too small 4");
    await p.close();
  });
});

describe("17. Loading screens and the done check", () => {
  // Hold the server's answers back, so what shows while a page or a save is on its way can be seen.
  // Only the page itself is held back: the loading screen was already fetched ahead with the link,
  // as it is in use (where the server also sends it first, before the page).
  const slowRsc = (p: Page, ms: number) => p.route("**/*", async (route: any) => {
    const h = route.request().headers();
    if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((r) => setTimeout(r, ms));
    await route.continue();
  });
  const slowActions = (p: Page, ms: number) => p.route("**/*", async (route: any) => {
    if (route.request().headers()["next-action"]) await new Promise((r) => setTimeout(r, ms));
    await route.continue();
  });

  it("Approvals loads behind a screen shaped like it, which fades in and then gives way to the page", async () => {
    const p = await open("/accounts");
    await slowRsc(p, 1500);
    await p.locator('aside a[href="/review"]').first().click();
    const sk = p.locator('.sk[aria-label="Loading Approvals"]');
    await sk.waitFor({ timeout: 5000 });
    expect(await sk.locator(".rv2-grid.three").count()).toBe(1);
    expect(await sk.evaluate((e: HTMLElement) => getComputedStyle(e).animationName)).toBe("skIn");
    await p.locator(".rv2-queue").waitFor({ timeout: 15000 });
    expect(await p.locator(".sk").count()).toBe(0);
    await p.close();
  });

  it("a company record loads behind a screen shaped like a record", async () => {
    const p = await open("/review");
    await slowRsc(p, 1500);
    // Watch every loading screen that shows on the way: only the record shape may appear.
    await p.evaluate(() => {
      const w = window as unknown as { __sk: string[] }; w.__sk = [];
      const tick = () => { document.querySelectorAll(".sk").forEach((e) => w.__sk.push(e.getAttribute("aria-label") ?? "")); if (!document.querySelector(".pf-rh h1, .pf-rh .page-title")) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await p.locator('.rv2-head a[href^="/accounts/"]').first().click();
    const sk = p.locator('.sk[aria-label="Loading company"]');
    await sk.waitFor({ timeout: 5000 });
    expect(await sk.locator(".pf-rec-rail").count()).toBe(1);
    await p.locator(".pf-rh .page-title, .pf-rh h1").first().waitFor({ timeout: 15000 });
    expect([...new Set(await p.evaluate(() => (window as unknown as { __sk: string[] }).__sk))]).toEqual(["Loading company"]);
    await p.close();
  });

  it("marking a task done draws the check at once and keeps it while it saves", async () => {
    const p = await open("/crm/tasks");
    await slowActions(p, 800);
    const row = p.locator("li.tk-row").first();
    const id = await row.locator('input[name="ids"]').getAttribute("value");
    const btn = row.getByRole("button", { name: "Mark done" });
    await btn.click();
    const check = row.locator(".dn-check");
    await check.waitFor({ timeout: 1000 });
    expect(await btn.isDisabled(), "can't be clicked twice").toBe(true);
    expect(await check.locator("path").evaluate((e: SVGElement) => getComputedStyle(e).animationName)).toBe("dnDraw");
    await p.waitForTimeout(400);
    expect(await check.locator("path").evaluate((e: SVGElement) => getComputedStyle(e).strokeDashoffset), "fully drawn").toBe("0px");
    await p.locator(`input[name="ids"][value="${id}"]`).waitFor({ state: "detached", timeout: 15_000 });
    await p.close();
  });

  it("with reduced motion the check just appears", async () => {
    const p = await open("/work/today?q=tasks");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await slowActions(p, 600);
    await p.locator(".td2-tasks li").first().getByRole("button", { name: "Mark done" }).click();
    const path = p.locator(".td2-tasks .dn-check path").first();
    await path.waitFor({ timeout: 1000 });
    expect(await path.evaluate((e: SVGElement) => ({ a: getComputedStyle(e).animationName, o: getComputedStyle(e).strokeDashoffset }))).toEqual({ a: "none", o: "0px" });
    await p.waitForTimeout(1500); // let the save finish before the page closes
    await p.close();
  });

  it("with reduced motion loading screens neither fade nor pulse", async () => {
    const p = await open("/accounts");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await slowRsc(p, 1500);
    await p.locator('aside a[href="/review"]').first().click();
    const sk = p.locator(".sk").first();
    await sk.waitFor({ timeout: 5000 });
    expect(await sk.evaluate((e: HTMLElement) => getComputedStyle(e).animationName)).toBe("none");
    expect(await sk.locator(".sk-bone").first().evaluate((e: HTMLElement) => getComputedStyle(e).animationName)).toBe("none");
    await p.locator(".rv2-queue").waitFor({ timeout: 15000 });
    await p.close();
  });
});

describe("18. A company record leads with the next step, why it fits and its scores", () => {
  const openRecord = async () => {
    const p = await open("/review");
    await p.locator('.rv2-head a[href^="/accounts/"]').first().click();
    await p.waitForURL(/\/accounts\/[^/?]+$/);
    await p.locator(".rc7-head").waitFor();
    return p;
  };
  const inView = (p: Page, sel: string) => p.locator(sel).evaluateAll((els: Element[]) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).length);

  it("shows the header, outreach line, steps and the account scores without scrolling at 1440 × 900", async () => {
    const p = await openRecord();
    expect(p.viewportSize()).toEqual({ width: 1440, height: 900 });
    for (const sel of [".rc7-head", ".rc7-status", ".rc7-steps", ".rc7-scores h2"]) expect(await inView(p, sel), sel).toBe(1);
    expect(await p.locator(".rc7-steps li").count()).toBe(9);
    await p.close();
  });

  it("shows four scores as bars, and the full breakdown under 'How the score is built'", async () => {
    const p = await openRecord();
    expect(await p.locator(".rc7-scores dt").allInnerTexts()).toEqual(["Priority", "Fit", "Intent", "Engagement"]);
    for (const t of await p.locator(".rc7-scores dd b").allInnerTexts()) expect(t).toMatch(/^(\d+|—)\/\d+$/);
    expect(await p.locator(".rc7-note").textContent()).toMatch(/fit|signal|company|scored/);
    await p.locator(".rc-built > summary").click();
    expect(await p.locator(".rc-built .rc-sn").first().textContent()).toMatch(/^Intent \d+ · Fit \d+ · Value \d+ · Timing \d+$/);
    expect(await p.locator(".rc-built .rc-fit").count(), "the fit breakdown stays in here").toBe(1);
    await p.close();
  });

  it("every quote card links to its source in a new tab", async () => {
    const p = await openRecord();
    const links = await p.locator(".rc-q-m a").evaluateAll((els: HTMLAnchorElement[]) => els.map((a) => ({ href: a.href, target: a.target, rel: a.rel })));
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) expect(l).toMatchObject({ href: expect.stringMatching(/^https?:\/\//), target: "_blank", rel: "noreferrer" });
    expect(await p.locator(".rc-ev header a").textContent()).toMatch(/^See all \d+ facts?$/);
    await p.close();
  });

  it("has one main button, with both research options in More", async () => {
    const p = await openRecord();
    expect(await p.locator(".rc7-head .pf-act > .btn-primary").count()).toBe(1);
    await p.locator('.rc7-head button[aria-label="Company actions"]').first().click();
    const menu = p.locator('dialog[open] [role="menu"]');
    expect(await menu.locator(".rc-menu-h").textContent()).toBe("Research again");
    expect(await menu.locator(".rc-menu-2").allTextContents()).toEqual([expect.stringMatching(/^Continue/), expect.stringMatching(/^Start over/)]);
    await p.close();
  });
});

describe("20. Each colour means one thing", () => {
  const rgb = (p: Page, sel: string, prop: "color" | "backgroundColor" | "borderTopColor") => p.locator(sel).first().evaluate((el: Element, k: string) => getComputedStyle(el)[k as "color"], prop);
  const tokenRgb = (p: Page, token: string) => p.evaluate((t: string) => { const d = document.createElement("i"); d.style.color = `var(${t})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, token);

  it("a hot company on Companies shows green intent bars, not rose", async () => {
    const p = await open("/accounts");
    const hot = p.locator(".co7-int.hot");
    expect(await hot.count(), "the sample data has a hot company").toBeGreaterThan(0);
    const sel = ".co7-int.hot .seg i.on";
    const [bar, rose, danger, jade] = await Promise.all([rgb(p, sel, "backgroundColor"), tokenRgb(p, "--rose"), tokenRgb(p, "--danger"), tokenRgb(p, "--jade-3")]);
    expect(bar).toBe(jade);
    expect([rose, danger]).not.toContain(bar);
    await p.close();
  });

  it("the company record shows each fact's status as an icon and a word, with the source type in words", async () => {
    const p = await open("/review");
    await p.locator('.rv2-head a[href^="/accounts/"]').first().click();
    await p.waitForURL(/\/accounts\/[^/?]+$/);
    await p.locator(".rc-ev .rc-q").first().waitFor();
    const marks = p.locator(".rc-ev .ev-st");
    expect(await marks.count()).toBeGreaterThan(0);
    for (const t of await marks.allInnerTexts()) expect(t).toMatch(/^(Confirmed|Unconfirmed|Disputed|Out of date)$/);
    expect(await rgb(p, ".rc-ev .ev-st", "backgroundColor")).toBe("rgba(0, 0, 0, 0)");
    expect(await marks.first().locator("svg").count()).toBe(1);
    // v7: quote cards are flat sections (no shadow, no fill), divided by hairlines.
    expect(await p.locator(".rc-ev").first().evaluate((e: HTMLElement) => getComputedStyle(e).boxShadow)).toBe("none");
    await p.goto(p.url() + "?tab=research", { waitUntil: "networkidle" });
    const research = await p.locator("main").innerText();
    expect(research).not.toMatch(/average confidence|confidence \d|\bOfficial\b/);
    await p.close();
  });

  it("Approvals shows no raw confidence numbers", async () => {
    const p = await open("/review?type=draft_approval");
    await p.locator(".rv2-evidence").waitFor();
    expect(await p.locator(".rv2-evidence").innerText()).not.toMatch(/confidence \d/i);
    expect(await p.locator(".rv2-evidence .ev-st").count()).toBeGreaterThan(0);
    await p.close();
  });
});

describe("21. Vega says plainly when it can't answer", () => {
  // The test server has no AI key, so Vega can't answer questions here: exactly the case to check.
  it("the panel says AI isn't set up, closes the question box, and This week still answers", async () => {
    const p = await open("/accounts");
    await p.locator(".ab-sb .ab-vega").click();
    const panel = p.locator(".jo-panel");
    await panel.locator(".jv-off").waitFor();
    expect(await panel.locator(".jv-off").innerText()).toMatch(/AI isn't set up, so Vega can't answer questions right now\.[\s\S]*This week still works/);
    expect(await panel.locator(".jv-starter").count(), "no example questions that would fail").toBe(0);
    expect(await panel.locator(".jv-input textarea").isDisabled()).toBe(true);
    expect(await panel.locator(".jv-card").count(), "no box inside the panel").toBe(0);
    expect(await panel.locator(".jv-chat h2").count(), "the header isn't repeated").toBe(0);
    expect(await panel.locator(".jv-foot").innerText()).toBe("Vega looks things up. Changes need your Confirm.");
    await panel.locator(".jo-tools .jv-week").click();
    await expect.poll(() => panel.locator(".jv-a-title").first().innerText().catch(() => ""), { timeout: 20_000 }).toMatch(/^This week/);
    await p.close();
  });

  it("the Vega page switches client on choosing, with no Switch button and no line above the title", async () => {
    const p = await open("/vega");
    await p.locator(".jv-off").waitFor();
    expect(await p.locator("main").getByRole("button", { name: "Switch", exact: true }).count()).toBe(0);
    expect(await p.locator(".jv-head .page-eyebrow").count()).toBe(0);
    expect(await p.locator("#jv-c").count()).toBe(1);
    await p.close();
  });
});

describe("22. One list of company stages", () => {
  const NAMES = ["New", "Qualified", "Researched", "Ready to contact", "Contacted", "Engaged", "Sales-ready", "Opportunity", "Customer", "Paused", "Watching", "Ruled out"];

  it("the Companies stage filter lists exactly the nine stages and three side states", async () => {
    const p = await open("/accounts?owner=any");
    const opts = await p.locator('select[aria-label="Status"] option').allInnerTexts();
    expect(opts[0]).toBe("All statuses");
    expect(opts.slice(1).map((o: string) => o.replace(/ \(\d+\)$/, ""))).toEqual(NAMES);
    await p.close();
  });

  it("a company shows the same stage word on Companies, its record and its preview, and the filter finds it", async () => {
    const p = await open("/accounts?owner=any");
    const row = p.locator("table tbody tr[data-row-select]").first();
    const word = (await row.locator(".co7-stage").first().innerText()).trim();
    expect(NAMES).toContain(word);
    const peek = (await row.getAttribute("data-row-select"))!;
    const id = /peek=a_([^&]+)/.exec(peek)![1];

    const rec = await open(`/accounts/${id}`);
    expect((await rec.locator(".pf-rh-chips .badge:has(.dot)").first().innerText()).trim()).toBe(word);
    const step = (await rec.locator(".rc7-steps li.now span, .rc7-steps li.stop span").first().innerText()).trim();
    if (!["Paused", "Watching", "Ruled out"].includes(word)) expect(step).toBe(word);
    expect(await rec.locator(".rc7-steps li").count()).toBe(9);
    await rec.close();

    const pk = await open(peek);
    const now = (await pk.locator(".peek-drawer .flow-stepper li.now .lbl, .peek-drawer .flow-stepper li.stopped .lbl").first().innerText()).trim();
    if (!["Paused", "Watching", "Ruled out"].includes(word)) expect(now).toBe(word);
    await pk.close();

    const label = (await p.locator('select[aria-label="Status"] option').allInnerTexts()).find((o: string) => o.replace(/ \(\d+\)$/, "") === word)!;
    await p.locator('select[aria-label="Status"]').selectOption({ label });
    await p.waitForURL(/[?&]stage=/);
    await p.waitForLoadState("networkidle");
    const shown = await p.locator("table tbody tr[data-row-select] .co7-stage").allInnerTexts();
    expect(shown.length).toBeGreaterThan(0);
    expect(new Set(shown.map((s: string) => s.trim()))).toEqual(new Set([word]));
    await p.close();
  });

  it("the People board has five columns", async () => {
    const p = await open("/people?view=board");
    const labels = await p.locator(".jb > [aria-label]").evaluateAll((els: Element[]) => els.map((e) => (e.getAttribute("aria-label") ?? "").split(":")[0]));
    expect(labels).toEqual(["To contact", "Invited", "Talking", "Meeting", "Closed"]);
    await p.close();
  });
});

describe("22. A new release: count down, keep what was typed, reload, put it back", () => {
  it("shows the countdown, reloads the same page and fills the typed text back in", async () => {
    const p = await ctx.newPage();
    p.on("pageerror", (e: Error) => errors.push(`updates: ${e.message}`));
    await p.clock.install();
    // A newer release is live on the server.
    await p.route("**/api/release", (r: any) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ release: "a-newer-release", maintenance: false }) }));
    await p.goto(BASE + "/crm/tasks", { waitUntil: "networkidle" });
    await p.locator("button.btn-brand", { hasText: "New task" }).click();
    await p.locator("#tt").fill("Call Kaveri about the renewal");
    await p.locator("#tb").fill("Ask about the March order.");

    // Within the next check, the countdown starts, and the app still works while it runs.
    await p.clock.runFor(31_000);
    const bar = p.locator(".up-bar");
    await bar.waitFor();
    expect(await bar.innerText()).toMatch(/Updating in 0:(29|30)/);
    expect(await p.locator("#tt").isEditable()).toBe(true);

    // At zero: the "All done" screen, then the same page loads again.
    await p.clock.runFor(30_000);
    await p.locator(".up-over .up-card h1").waitFor();
    expect(await p.locator(".up-over .up-card h1").innerText()).toBe("All done");
    expect(await p.locator(".up-over .up-sub").innerText()).toMatch(/Taking you back to Tasks/);
    await Promise.all([p.waitForEvent("load"), p.clock.runFor(2_000)]);
    expect(new URL(p.url()).pathname).toBe("/crm/tasks");

    // The window was closed by the reload; opening it again brings the text back.
    await p.locator("button.btn-brand", { hasText: "New task" }).click();
    await p.waitForFunction(() => (document.querySelector("#tt") as HTMLInputElement | null)?.value === "Call Kaveri about the renewal");
    expect(await p.locator("#tb").inputValue()).toBe("Ask about the March order.");
    expect(await p.locator(".up-toast").innerText()).toMatch(/put back what you'd typed/i);
    // Used once: another reload doesn't fill it in again.
    expect(await p.evaluate(() => sessionStorage.getItem("abm:drafts"))).toBeNull();
    await p.close();
  });
});

describe("22. Get started", () => {
  // A context signed in as someone, looking at one account. `narrow`: the 88px menu; `phone`: 390px wide.
  async function as(token: string, client: string, mode: "super" | "user" = "super", view: "wide" | "narrow" | "phone" = "wide"): Promise<{ c: BrowserContext; go: (path: string) => Promise<Page> }> {
    const c = await browser.newContext({ viewport: view === "phone" ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
    if (view === "wide") await wide(c);
    else await c.addInitScript(() => { try { localStorage.setItem("abm-nav", "mini"); } catch {} });
    await c.addCookies([{ name: "abm_session", value: token, url: BASE }, { name: "abm_mode", value: mode, url: BASE }, { name: "abm_client", value: client, url: BASE }]);
    const go = async (path: string) => {
      const p = await c.newPage();
      p.on("pageerror", (e: Error) => errors.push(`${path}: ${e.message}`));
      const res = await p.goto(BASE + path, { waitUntil: "networkidle" });
      expect(res?.status(), `${path} loads`).toBeLessThan(400);
      return p;
    };
    return { c, go };
  }
  const step = (p: Page, key: string) => p.locator(`.gs7-steps li[data-step='${key}']`);
  const pop = (p: Page) => p.locator("dialog.tour-pop[open]");
  // What glows in the menu (checked while no pop-up is open), and the tag beside it.
  const glowing = (p: Page) => p.locator(".tour-glow:visible");
  const tag = (p: Page) => p.locator(".tour-tag");
  // Follow one step's route: click what glows in the menu, then what glows in the module's pop-up (if any), and land on its page.
  async function follow(p: Page, menu: string, inPop: string | null, path: string, title: string) {
    await expect.poll(async () => (await glowing(p).first().innerText()).trim(), { timeout: 10_000 }).toContain(menu);
    await glowing(p).first().click();
    if (inPop) {
      const item = p.locator("dialog[open] .v7-link.tour-glow");
      await item.waitFor();
      expect(await item.innerText()).toContain(inPop);
      expect(await item.innerText()).toContain("Open this");
      await item.click();
    }
    await p.waitForURL((u: URL) => u.pathname === path);
    await pop(p).waitFor();
    expect(await pop(p).locator("h2").innerText()).toBe(title);
  }

  it("a new account: the welcome, then each step's route in the menu glows and its page explains it, to the end", async () => {
    const { c, go } = await as(session.roles.founder, "e2e-fresh", "user");
    const p = await go("/");
    // 1. The welcome: the four steps, the first one and where it is in the menu.
    const w = p.locator("dialog.tour-welcome[open]");
    await w.waitFor();
    expect(await w.locator("h2").innerText()).toBe("Welcome to ABM Intelligence");
    expect(await w.innerText()).toContain("First, the Account Brain: it tells the app what Fresh account sells and who it targets.");
    expect(await w.locator(".tour-crumb").allInnerTexts()).toEqual(["Admin", "Account Brain"]);
    expect(await w.locator(".tour-steps li").count()).toBe(4);
    await w.getByRole("button", { name: "Show me" }).click();
    await expect.poll(async () => w.count()).toBe(0);

    // 2–4. Admin glows with its tag, then Account Brain inside Admin, then the Account Brain explains itself.
    await expect.poll(async () => (await tag(p).textContent()) ?? "", { timeout: 10_000 }).toContain("The Account Brain is in here");
    await follow(p, "Admin", "Account Brain", "/brain", "This is the Account Brain");
    expect(await pop(p).textContent()).toContain("Step 1 of 4");
    expect(await pop(p).innerText()).toContain("Fill or Suggest drafts a section");
    // Work on it: the pop-up closes and a bar keeps the way on.
    await pop(p).getByRole("button", { name: "Start filling it in" }).click();
    const bar = p.locator(".tour-bar");
    await bar.waitFor();
    expect(await bar.innerText()).toContain("Step 1 of 4 · Account Brain");

    // 5. On to the next steps, the same way.
    await bar.getByRole("button", { name: /Next: Companies/ }).click();
    await expect.poll(async () => (await tag(p).textContent()) ?? "").toContain("Add companies from here");
    await follow(p, "Prospecting", "All ways in", "/import", "This is where companies come in");
    await pop(p).getByRole("button", { name: /Next: Research/ }).click();
    await follow(p, "Companies", null, "/accounts", "This is where research shows up");
    await pop(p).getByRole("button", { name: /Next: First email/ }).click();
    await follow(p, "Approvals", null, "/review", "This is Approvals");
    await pop(p).getByRole("button", { name: "Finish" }).click();
    await expect.poll(async () => (await pop(p).locator("h2").textContent()) ?? "").toBe("That's everything");
    await pop(p).getByRole("link", { name: "Back to Get started" }).click();
    await p.waitForURL((u: URL) => u.pathname === "/");
    await p.locator(".gs7").waitFor();
    expect(await p.locator(".tour-glow, .tour-bar, .tour-tag").count(), "the walkthrough is over").toBe(0);

    // The welcome opens once: not again.
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    await p.waitForTimeout(500);
    expect(await p.locator("dialog.tour-welcome[open]").count()).toBe(0);

    // Help me navigate starts from that step; Escape stops it.
    await step(p, "companies").getByRole("button", { name: "Help me navigate" }).click();
    await expect.poll(async () => (await glowing(p).first().innerText()).trim()).toContain("Prospecting");
    await p.keyboard.press("Escape");
    await expect.poll(async () => p.locator(".tour-glow").count()).toBe(0);
    await c.close();
  });

  it("a new account: add a company and the step ticks; skip, ignore and reopen the card", async () => {
    const { c, go } = await as(session.token, "e2e-fresh");
    const p = await go("/");
    const card = p.locator(".gs7");
    await card.waitFor();
    expect(await card.locator("h2").innerText()).toBe("Set up Fresh account");
    expect(await card.locator(".gs7-steps li.done").count()).toBe(0);
    expect(await step(p, "brain").innerText()).toMatch(/Research waits until this is complete\. Still needed:/);
    expect(await step(p, "companies").locator(".gs7-pill").allInnerTexts()).toEqual(["Upload a list", "Describe companies", "Add one company"]);

    await step(p, "companies").getByRole("link", { name: "Add one company" }).click();
    await p.waitForURL(/\/accounts\?gs=add/);
    expect(await p.locator(".gs7-guide").innerText()).toContain("Add company at the top right");
    await p.getByRole("button", { name: "Add company" }).first().click();
    const dlg = p.locator("dialog[open]");
    await dlg.locator("input[name='name']").fill("Fresh Start Analytics");
    await dlg.locator("input[name='domain']").fill("fresh-start-analytics.example");
    await dlg.getByRole("button", { name: "Add company" }).click();
    await expect.poll(async () => (await fetch(`${BASE}/`, { headers: { cookie: `abm_session=${session.token}; abm_mode=super; abm_client=e2e-fresh` } }).then((r) => r.text())).includes("1 company has been added"), { timeout: 20_000 }).toBe(true);
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    expect(await step(p, "companies").getAttribute("class")).toBe("done");
    expect(await step(p, "companies").innerText()).toContain("Done. 1 company has been added. You can also add more companies this way:");

    await step(p, "email").getByRole("button", { name: "Skip this" }).click();
    await expect.poll(async () => step(p, "email").getAttribute("class"), { timeout: 10_000 }).toBe("skipped");

    await p.getByRole("button", { name: "Ignore all of this" }).click();
    await expect.poll(async () => p.locator(".gs7").count(), { timeout: 10_000 }).toBe(0);
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    expect(await p.locator(".gs7").count()).toBe(0);
    await p.locator("button.rl-me").first().click();
    await p.getByRole("link", { name: "Get started" }).click();
    await p.waitForURL(/gs=open/);
    await p.locator(".gs7").waitFor();
    await c.close();
  });

  it("a new person in a set-up account: the welcome says what is there; the same walkthrough, worded for it", async () => {
    const { c, go } = await as(session.roles.newcomer, session.client, "user");
    const p = await go("/");
    const w = p.locator("dialog.tour-welcome[open]");
    await w.waitFor();
    expect(await w.locator("h2").innerText()).toMatch(/^Welcome to /);
    expect(await w.innerText()).toMatch(/Everything is already set up: the Account Brain is filled in, \d+ companies are added/);
    expect(await w.locator(".tour-steps li.done").count()).toBe(4);
    await w.getByRole("button", { name: "Show me" }).click();
    await follow(p, "Admin", "Account Brain", "/brain", "This is the Account Brain");
    expect(await pop(p).innerText()).toContain("It's already filled in. Change any section here and save.");
    // Done: the way on comes first.
    expect(await pop(p).locator(".tour-acts .btn").first().innerText()).toContain("Next: Companies");
    // Closing the pop-up ends the walkthrough.
    await p.keyboard.press("Escape");
    await expect.poll(async () => pop(p).count()).toBe(0);
    expect(await p.locator(".tour-glow, .tour-bar").count()).toBe(0);

    // The card: the same steps, ticked, saying what is there and how to change it.
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    expect(await p.locator("dialog.tour-welcome[open]").count(), "the welcome opens once").toBe(0);
    const card = p.locator(".gs7");
    await card.waitFor();
    expect(await card.locator("h2").innerText()).toMatch(/^Welcome to /);
    expect(await card.locator(".gs7-steps li.done").count()).toBe(4);
    expect(await step(p, "brain").innerText()).toContain("The Account Brain is filled in and your data is up to date for now. If you want to change anything, update the Brain here.");
    expect(await step(p, "companies").innerText()).toMatch(/Done\. \d+ companies have been added\. You can also add more companies this way:/);
    expect(await step(p, "companies").locator(".gs7-pill").allInnerTexts()).toEqual(["Upload a list", "Describe companies", "Add one company"]);
    expect(await card.locator(".gs7-skip").count(), "nothing to skip when it's done").toBe(0);
    expect(await card.locator(".gs7-notice").count(), "admin settings are not their job here").toBe(0);

    await step(p, "research").getByRole("link", { name: "Open the top company" }).click();
    await p.waitForURL(/\/accounts\/[^/?]+$/);
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    await p.getByRole("link", { name: "See your dashboard" }).click();
    await expect.poll(async () => (await fetch(`${BASE}/`, { headers: { cookie: `abm_session=${session.roles.newcomer}; abm_mode=user; abm_client=${session.client}` } }).then((r) => r.text())).includes("gs7-steps"), { timeout: 10_000 }).toBe(false);
    await c.close();
  });

  it("the narrow menu: Approvals is under Engage, so Engage glows first", async () => {
    const { c, go } = await as(session.roles.newcomer, session.client, "user", "narrow");
    const p = await go("/?gs=open#get-started");
    await step(p, "email").getByRole("button", { name: "Help me navigate" }).click();
    await expect.poll(async () => (await tag(p).textContent()) ?? "", { timeout: 10_000 }).toContain("Approvals is in here");
    await follow(p, "Engage", "Approvals", "/review", "This is Approvals");
    await c.close();
  });

  it("on a phone: the menu button glows first, then Admin in the menu, then Account Brain", async () => {
    const { c, go } = await as(session.token, "e2e-fresh", "super", "phone");
    const p = await go("/?gs=open#get-started");
    await step(p, "brain").getByRole("button", { name: "Help me navigate" }).click();
    const menuBtn = p.locator("button.ab-mbtn.tour-glow");
    await menuBtn.waitFor();
    await expect.poll(async () => (await tag(p).textContent()) ?? "").toContain("Open the menu");
    await menuBtn.click();
    await expect.poll(async () => (await tag(p).textContent()) ?? "").toContain("The Account Brain is in here");
    await follow(p, "Admin", "Account Brain", "/brain", "This is the Account Brain");
    await c.close();
  });

  it("someone who used the app before gets the welcome once too, with the intro video; no card once the account is set up", async () => {
    const { c, go } = await as(session.roles.returning, session.client, "user");
    const p = await go("/");
    const w = p.locator("dialog.tour-welcome[open]");
    await w.waitFor();
    expect(await p.locator(".gs7").count(), "the card stays away in a set-up account").toBe(0);
    const video = w.locator(".tour-video");
    expect(await video.innerText()).toContain("New here? Watch the intro");
    const link = video.getByRole("link", { name: /Watch/ });
    expect(await link.getAttribute("href")).toMatch(/^https:\/\/drive\.google\.com\/file\/d\//);
    expect(await link.getAttribute("target")).toBe("_blank");
    await video.getByRole("button", { name: "Skip" }).click();
    expect(await w.locator(".tour-video").count()).toBe(0);
    await w.getByRole("button", { name: "Not now" }).click();
    await expect.poll(async () => w.count()).toBe(0);
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    await p.waitForTimeout(500);
    expect(await p.locator("dialog.tour-welcome[open]").count(), "once").toBe(0);
    await c.close();
    // Someone who has seen it: Home as before.
    const q = await open("/");
    await q.waitForTimeout(500);
    expect(await q.locator(".gs7").count()).toBe(0);
    expect(await q.locator("dialog.tour-welcome[open]").count()).toBe(0);
    await q.close();
  });
});
