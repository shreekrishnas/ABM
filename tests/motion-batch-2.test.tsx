// Second motion batch: loading screens shaped like their page, a check that draws when a task is
// marked done, and entrances kept short (150 to 300 ms). Checked here without a database; the
// motion itself is checked in a real browser (tests/e2e, "17. Loading screens and the done check").
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

let pathname = "/accounts";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ refresh() {}, push() {} }) }));

const { DONE_DRAW_MS, DoneButton } = await import("@/components/client");
const RootLoading = (await import("@/app/loading")).default;
const ReviewLoading = (await import("@/app/review/loading")).default;
const { default: CompaniesLoading, accountsShape } = await import("@/app/accounts/loading");
const RecordLoading = (await import("@/app/accounts/[id]/loading")).default;

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = [read("src/app/globals.css"), read("src/app/design.css"), read("src/app/ab.css")].join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
/** The body of the first rule whose selector is exactly `selector`, searched inside `scope` if given. */
const rule = (selector: string, scope = css) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return scope.match(new RegExp(`(?:^|[}\\s])${esc}\\s*\\{([^{}]*)\\}`))?.[1] ?? "";
};
/** The CSS inside every `@media (prefers-reduced-motion: no-preference) { … }` block. */
const motionOk = [...css.matchAll(/@media \(prefers-reduced-motion: no-preference\) \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)].map((m) => m[1]).join("\n");
/** Everything outside those blocks. */
const motionAlways = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g, "");
const ms = (body: string) => [...body.matchAll(/(\d*\.?\d+)(ms|s)\b/g)].map((m) => Number(m[1]) * (m[2] === "s" ? 1000 : 1));

describe("loading screens are shaped like their page", () => {
  it("Approvals waits as its header, four tiles, tabs and the three-column workspace", () => {
    const html = renderToStaticMarkup(<ReviewLoading />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading Approvals"');
    expect(html.match(/class="sk-card sk-stack"><span class="sk-bone"/g)?.length).toBeGreaterThanOrEqual(4);
    expect(html).toContain('class="rv2-grid three"');
  });

  it("Companies waits as its header, tabs, filter row and a table; other pages under /accounts keep the general shape", () => {
    pathname = "/accounts";
    const companies = renderToStaticMarkup(<CompaniesLoading />);
    expect(companies).toContain('aria-label="Loading Companies"');
    expect(companies).toContain("sk-table");
    expect(companies.match(/class="sk-tr"/g)?.length).toBe(9);
    pathname = "/accounts/coverage";
    expect(renderToStaticMarkup(<CompaniesLoading />)).toBe(renderToStaticMarkup(<RootLoading />));
  });

  it("a company record caught on its way under /accounts already waits as a record, so the shape doesn't change twice", () => {
    expect(accountsShape("/accounts")).toBe("companies");
    expect(accountsShape("/accounts/cmy6ty7cb02bx7di5sqrcvicf")).toBe("record");
    expect(accountsShape("/accounts/coverage")).toBe("generic");
    expect(accountsShape("/accounts/export")).toBe("generic");
    expect(accountsShape("/accounts/abc/people")).toBe("generic");
    pathname = "/accounts/cmy6ty7cb02bx7di5sqrcvicf";
    expect(renderToStaticMarkup(<CompaniesLoading />)).toBe(renderToStaticMarkup(<RecordLoading />));
  });

  it("a company record waits as its name and facts, the next step, tabs, main column and rail", () => {
    const html = renderToStaticMarkup(<RecordLoading />);
    expect(html).toContain('aria-label="Loading company"');
    for (const c of ["pf-rh", "pf-rec", "pf-rec-main", "pf-rec-rail"]) expect(html).toContain(`class="${c}"`);
  });

  it("fades in after a short pause, so a quick navigation shows nothing, and is still with reduced motion", () => {
    const sk = rule(".sk", motionOk);
    expect(sk).toMatch(/animation: skIn/);
    const [dur, delay] = ms(sk);
    expect(dur).toBeGreaterThanOrEqual(150);
    expect(dur).toBeLessThanOrEqual(300);
    expect(delay).toBeGreaterThanOrEqual(100);
    expect(sk, "no held fill: nothing left behind once it plays").not.toMatch(/\b(both|forwards)\b/);
    expect(rule(".sk-bone", motionOk)).toMatch(/animation: skPulse/);
    // Outside the no-preference block neither animates.
    expect(rule(".sk", motionAlways)).not.toMatch(/animation/);
    expect(rule(".sk-bone", motionAlways)).not.toMatch(/animation/);
  });
});

describe("marking a task done draws a check", () => {
  it("shows the button's own icon until clicked", () => {
    const html = renderToStaticMarkup(<DoneButton action={async () => ({ ok: true, message: "Done" })}><i>icon</i></DoneButton>);
    expect(html).toContain("<i>icon</i>");
    expect(html).toContain('aria-label="Mark done"');
    expect(html).not.toContain("dn-check");
  });

  it("draws in about 250 ms, and its resting state is the finished check (so reduced motion just shows it)", () => {
    expect(DONE_DRAW_MS).toBe(250);
    expect(rule(".dn-check path")).toMatch(/stroke-dashoffset: 0;/);
    const draw = rule(".dn-check path", motionOk);
    expect(draw).toMatch(/animation: dnDraw/);
    expect(ms(draw)[0]).toBeLessThanOrEqual(300);
    expect(css).toMatch(/@keyframes dnDraw \{ from \{ stroke-dashoffset: 1; \} \}/);
    expect(ms(rule(".dn-check circle", motionOk))[0]).toBeLessThanOrEqual(300);
  });
});

describe("entrances stay short", () => {
  it("page sections, the ⌘K palette, dialogs and side panels all enter in 300 ms or less", () => {
    for (const [selector, scope] of [[".page-enter > *", motionOk], [".palette, .glass-modal", motionOk], [".peek-drawer", motionOk], [".page-enter", css], [".sh-body > *", css]] as const) {
      const body = rule(selector, scope);
      expect(body, selector).not.toBe("");
      const times = ms(body).filter((t) => t > 0);
      expect(Math.max(...times), selector).toBeLessThanOrEqual(300);
    }
  });

  it("staggers the page's sections by no more than 90 ms in all", () => {
    const delays = [...css.matchAll(/\.page-enter > :nth-child\(\d\) \{ animation-delay: (\d+)ms; \}/g)].map((m) => Number(m[1]));
    expect(delays.length).toBe(3);
    expect(Math.max(...delays)).toBeLessThanOrEqual(90);
  });
});
