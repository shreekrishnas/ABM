import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Page entrances leave nothing behind once they have played. A filled transform or opacity
// animation keeps its element in its own layer afterwards (as if will-change were set), and with
// every page section animated that broke two things: a menu opened under the section after it
// (Today's ⋯ under "Who to work first", Companies' ⋯ under the sticky toolbar, Approvals' Type
// filter under the evidence), and fixed bars were placed against their section instead of the
// screen (the bulk-action bar landed at the bottom of a long list, out of sight).

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = { globals: read("src/app/globals.css"), design: read("src/app/design.css"), ab: read("src/app/ab.css") };
const all = Object.values(css).join("\n").replace(/\/\*[\s\S]*?\*\//g, ""); // comments out, so selectors read clean

/** Every rule (selector and body) whose selector mentions `.page-enter`. */
const pageEnterRules = [...all.matchAll(/([^{}]*\.page-enter[^{}]*)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));

describe("page entrances leave no layer behind", () => {
  it("animates the page and its sections, filling backwards only", () => {
    const animated = pageEnterRules.filter((r) => /\banimation(-name)?:/.test(r.body));
    expect(animated.map((r) => r.selector)).toEqual(expect.arrayContaining([".page-enter", ".page-enter > *"]));
    for (const r of animated) expect(r.body, `${r.selector} would keep its element in a layer after it played`).toMatch(/\banimation:[^;]*\bbackwards;/);
    for (const r of pageEnterRules) {
      expect(r.body, r.selector).not.toMatch(/\banimation:[^;]*\b(both|forwards)\b/);
      expect(r.body, r.selector).not.toMatch(/animation-fill-mode:\s*(both|forwards)/);
    }
  });

  it("ends each entrance at the element's own look, so nothing changes when it lets go", () => {
    const names = new Set(pageEnterRules.flatMap((r) => [...r.body.matchAll(/\banimation:\s*([\w-]+)/g)].map((m) => m[1])));
    expect([...names].sort()).toEqual(["polishIn", "slideUp"]);
    for (const name of names) {
      const frames = all.match(new RegExp(`@keyframes ${name} \\{([^{}]*\\{[^{}]*\\})*[^{}]*\\}`))?.[0] ?? "";
      expect(frames, `${name} ends fully shown, unmoved`).toMatch(/to \{ opacity: 1; transform: none; \}/);
    }
  });

  it("menus open over a sticky toolbar now that they share the page's layer", () => {
    const sticky = Number(css.ab.match(/\.pf-bar\.sticky \{[^}]*z-index: (\d+);/)?.[1]);
    const dropdown = Number(css.design.match(/--z-dropdown: (\d+);/)?.[1]);
    expect(sticky).toBeGreaterThan(0);
    expect(dropdown, "the page header's ⋯ menu opens over the sticky toolbar below it").toBeGreaterThan(sticky);
  });
});
