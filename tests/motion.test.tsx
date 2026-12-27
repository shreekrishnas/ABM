// The small motions. Rows that leave a list close up in place; a segmented control's highlight
// moves on the click, before the page does; menus grow from the button that opened them; all of
// it short, and none of it with reduced motion. The rules, the markup and the CSS are checked
// here without a database; the motion itself is checked in a real browser (tests/e2e, "14. Motion").
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { lazy, type ReactElement } from "react";
import { MAX_LEAVING, boxWithin, cssTimeMs, glideStep, glideTarget, isPlainClick, keyedRows, settleRows, type GlideState, type RowEntry } from "@/lib/motion";
import { Collapse } from "@/components/kit/collapse";
import { Glide } from "@/components/kit/glide";
import { Seg, ViewTabs } from "@/components/layout/frame";
import { TabLinks } from "@/components/ui";

const rows = (...keys: string[]): RowEntry<string>[] => keys.map((key) => ({ key, item: key }));
const counter = () => { let n = 0; return () => ++n; };
/** "a b… c": the rows in order, a leaving row marked with "…". */
const show = (list: RowEntry<string>[]) => list.map((r) => (r.leaving == null ? r.key : `${r.key}…`)).join(" ");

describe("rows that leave a list close up in place", () => {
  it("keeps a row that left just above the row it used to sit above, marked as leaving", () => {
    expect(show(settleRows(rows("a", "b", "c", "d"), rows("a", "c", "d"), counter()))).toBe("a b… c d");
  });

  it("keeps the last row at the end, and a run of rows in their order", () => {
    expect(show(settleRows(rows("a", "b", "c"), rows("a", "b"), counter()))).toBe("a b c…");
    expect(show(settleRows(rows("a", "b", "c", "d", "e"), rows("a", "e"), counter()))).toBe("a b… c… d… e");
  });

  it("shows new rows as normal rows", () => {
    expect(show(settleRows(rows("a", "b"), rows("a", "b", "c"), counter()))).toBe("a b c");
    expect(show(settleRows(rows("a", "b"), rows("x", "a"), counter()))).toBe("x a b…");
  });

  it("gives each leaving row one id, kept while it closes up", () => {
    const id = counter();
    const once = settleRows(rows("a", "b", "c"), rows("a", "c"), id);
    const again = settleRows(once, rows("a", "c"), id);
    expect(once.find((r) => r.key === "b")?.leaving).toBe(1);
    expect(again.find((r) => r.key === "b")?.leaving).toBe(1);
    expect(show(again)).toBe("a b… c");
  });

  it("shows a row that comes back (Undo) as a normal row again", () => {
    const leaving = settleRows(rows("a", "b", "c"), rows("a", "c"), counter());
    const back = settleRows(leaving, rows("a", "b", "c"), counter());
    expect(show(back)).toBe("a b c");
    expect(back.every((r) => r.leaving == null)).toBe(true);
  });

  it(`closes up at most ${MAX_LEAVING} rows at once; a bigger change swaps straight away`, () => {
    const many = rows(...Array.from({ length: MAX_LEAVING + 2 }, (_, i) => `r${i}`));
    expect(show(settleRows(many, rows("r0"), counter()))).toBe("r0");
    const some = rows(...Array.from({ length: MAX_LEAVING + 1 }, (_, i) => `r${i}`));
    expect(settleRows(some, rows("r0"), counter()).filter((r) => r.leaving != null)).toHaveLength(MAX_LEAVING);
  });

  it("changes nothing when no row left", () => {
    expect(show(settleRows(rows("a", "b"), rows("a", "b"), counter()))).toBe("a b");
  });

  it("knows each row by its own key, also a row that reached the page in a later chunk", () => {
    // Such a row arrives wrapped (lazy). Read by place instead, one row leaving would make every
    // row below it look new, and they would all close up and come back.
    const later = (key: string) => {
      const wrapped = lazy(async () => ({ default: () => null }));
      const el = <li key={key}>{key}</li>;
      return Object.assign(Object.create(Object.getPrototypeOf(wrapped)), wrapped, { _payload: el, _init: (x: ReactElement) => x });
    };
    const list = keyedRows([<li key="a">a</li>, later("b"), later("c")]);
    expect(list.map((r) => r.key)).toEqual(["a", "b", "c"]);
    expect(show(settleRows(list.map((r) => ({ key: r.key, item: r.key })), keyedRows([later("b"), later("c")]).map((r) => ({ key: r.key, item: r.key })), counter()))).toBe("a… b c");
  });

  it("names a row without a key by its place", () => {
    expect(keyedRows([<li key="a">a</li>, <li>b</li>, "text", null]).map((r) => r.key)).toEqual(["a", "#1"]);
  });
});

describe("a segmented control's highlight", () => {
  const at = (current: number): GlideState => ({ current, picked: null });

  it("moves to the clicked item at once, before the page changes", () => {
    expect(glideTarget(glideStep(at(0), { type: "click", index: 2 }))).toBe(2);
  });

  it("stays put when the current item is clicked", () => {
    expect(glideStep(at(1), { type: "click", index: 1 })).toEqual(at(1));
  });

  it("keeps the click while the page catches up, then follows the page", () => {
    const clicked = glideStep(at(0), { type: "click", index: 2 });
    expect(glideStep(clicked, { type: "current", index: 0 })).toBe(clicked); // something else changed
    expect(glideStep(clicked, { type: "current", index: 2 })).toEqual(at(2));
  });

  it("lets go of a click that never changed the page", () => {
    const clicked = glideStep(at(0), { type: "click", index: 2 });
    expect(glideTarget(glideStep(clicked, { type: "expire" }))).toBe(0);
  });

  it("has nothing to sit on when no item is current", () => {
    expect(glideTarget(at(-1))).toBe(-1);
  });

  it("covers its item exactly: fractions kept, measured from inside the bar's border", () => {
    // Layout positions come in 1/64 px steps; whole pixels would leave a sliver at the edge.
    const bar = { left: 100, top: 50, width: 402.40625, height: 36 };
    const item = { left: 104.5, top: 54, width: 81.359375, height: 28.75 };
    expect(boxWithin(bar, item, 402, { left: 1, top: 1 })).toEqual({ x: 3.5, y: 3, w: 81.359375, h: 28.75 });
  });

  it("measures the same box the same way every time, so a slide isn't restarted", () => {
    const bar = { left: 0.1, top: 0.2, width: 300, height: 30 };
    const exact = boxWithin(bar, { left: 20.1, top: 3.2, width: 80.25, height: 28 }, 300, { left: 0, top: 0 });
    const noisy = boxWithin(bar, { left: 20.1 + 1e-9, top: 3.2 - 1e-9, width: 80.25000000000001, height: 28 }, 300, { left: 0, top: 0 });
    expect(noisy).toEqual(exact);
    expect(exact).toEqual({ x: 20, y: 3, w: 80.25, h: 28 });
  });

  it("undoes a scaled ancestor, such as a panel growing in", () => {
    const bar = { left: 0, top: 0, width: 190, height: 19 };
    const item = { left: 47.5, top: 2.85, width: 76, height: 13.3 };
    expect(boxWithin(bar, item, 200, { left: 0, top: 0 })).toEqual({ x: 50, y: 3, w: 80, h: 14 });
  });

  it("ignores clicks that open a new tab or window", () => {
    const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    expect(isPlainClick(click)).toBe(true);
    for (const k of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) expect(isPlainClick({ ...click, [k]: true })).toBe(false);
    expect(isPlainClick({ ...click, button: 1 })).toBe(false);
  });
});

describe("the markup", () => {
  it("Collapse adds nothing to a list: the rows render exactly as they are", () => {
    const html = renderToStaticMarkup(<ul><Collapse group="g">{["a", "b"].map((k) => <li key={k}>{k}</li>)}</Collapse></ul>);
    expect(html).toBe("<ul><li>a</li><li>b</li></ul>");
  });

  it("the highlight is one hidden element, last in each bar", () => {
    const mark = '<span class="glide" aria-hidden="true"></span>';
    expect(renderToStaticMarkup(<Glide />)).toBe(mark);
    const seg = renderToStaticMarkup(<Seg label="Whose" items={[{ key: "all", label: "Everyone", href: "/t", on: true }, { key: "me", label: "Mine", href: "/t?who=me" }]} />);
    const views = renderToStaticMarkup(<ViewTabs items={[{ key: "a", label: "All", href: "/x", on: true }, { key: "b", label: "Mine", href: "/x?v=b" }]} />);
    const tabs = renderToStaticMarkup(<TabLinks base="/accounts/1" active="overview" tabs={[{ id: "overview", label: "Overview" }, { id: "people", label: "People" }]} />);
    for (const html of [seg, views, tabs]) expect(html).toContain(`</a>${mark}</nav>`);
  });
});

// ── The CSS: load order as in src/app/layout.tsx; rules inside @media and @keyframes left out. ──
const sources = ["globals.css", "design.css", "ab.css"].map((f) => readFileSync(new URL(`../src/app/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""));
const all = sources.join("\n");

function topLevelRules(src: string) {
  const out: { selectors: string[]; body: string }[] = [];
  for (let i = 0; i < src.length; ) {
    const open = src.indexOf("{", i);
    if (open < 0) break;
    let depth = 1, j = open + 1;
    for (; j < src.length && depth; j++) depth += src[j] === "{" ? 1 : src[j] === "}" ? -1 : 0;
    const head = src.slice(i, open);
    const sel = head.slice(head.lastIndexOf(";") + 1).trim();
    if (!sel.startsWith("@")) out.push({ selectors: splitTop(sel), body: src.slice(open + 1, j - 1) });
    i = j;
  }
  return out;
}
function splitTop(list: string) {
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
  }
  return [...parts, cur].map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean);
}
const declared = new Map<string, Record<string, string>>();
for (const r of sources.flatMap(topLevelRules)) {
  for (const s of r.selectors) {
    const d = declared.get(s) ?? {};
    for (const part of r.body.split(";")) { const k = part.indexOf(":"); if (k > 0) d[part.slice(0, k).trim()] = part.slice(k + 1).trim(); }
    declared.set(s, d);
  }
}
const style = (...selectors: string[]) => Object.assign({}, ...selectors.map((s) => declared.get(s) ?? {})) as Record<string, string>;
const set = (v?: string) => v != null && v !== "auto";

describe("menus grow out of the button that opened them", () => {
  // Each menu (and each variant that hangs from another corner), with the rule it builds on.
  const menus: [string, ...string[]][] = [
    [".ab-pop"], [".ab-pop.up", ".ab-pop"], [".sv-menu"], [".tab-more-menu"], [".pp-menu-pop"],
    [".pf-menu"], [".pf-more.left .pf-menu", ".pf-menu"], [".pf-menu.up", ".pf-menu"],
  ];

  it.each(menus)("%s grows from the corner it hangs from", (variant, ...base) => {
    const d = style(...base, variant);
    const across = set(d.left) ? "left" : set(d.right) ? "right" : "";
    const down = set(d.top) ? "top" : set(d.bottom) ? "bottom" : "";
    expect(`${down} ${across}`, `${variant} is placed by its top/bottom and left/right`).toMatch(/^(top|bottom) (left|right)$/);
    expect(d["transform-origin"]).toBe(`${down} ${across}`);
    expect(d.animation).toMatch(/^menu-in var\(--dur-fast\)/);
  });

  it("starts a little smaller and see-through", () => {
    const from = all.match(/@keyframes menu-in\s*\{\s*from\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(from).toMatch(/opacity:\s*0\b/);
    expect(Number(from.match(/scale\(([\d.]+)\)/)?.[1])).toBeGreaterThanOrEqual(0.9);
  });
});

describe("motion stays short and stops with reduced motion", () => {
  it("the motion tokens are between 150 and 300 ms", () => {
    for (const t of ["--dur-fast", "--dur-base"]) {
      const ms = Number(all.match(new RegExp(`${t}:\\s*(\\d+)ms`))?.[1]);
      expect(ms, t).toBeGreaterThanOrEqual(150);
      expect(ms, t).toBeLessThanOrEqual(300);
    }
  });

  it("a row closes up on a curve that starts at once and is spread out, so the rows below are seen to move", () => {
    // --ease-spatial (menus, highlights) covers 80% of the way in a fifth of the time: too quick to see a list close up.
    expect(all).toMatch(/--ease-fold:\s*cubic-bezier\(0, 0, 0\.58, 1\)/);
    expect(readFileSync(new URL("../src/components/kit/collapse.tsx", import.meta.url), "utf8")).toContain('getPropertyValue("--ease-fold")');
  });

  it("reads a time as the built stylesheet writes it", () => {
    // The built CSS writes 200ms as .2s: read as 0.2 ms, a row would vanish instead of closing up.
    expect([".2s", "200ms", "0.15s", " 150ms ", "1.5s"].map(cssTimeMs)).toEqual([200, 200, 150, 150, 1500]);
    expect(["", "fast", "200", "-1s"].map(cssTimeMs)).toEqual([null, null, null, null]);
  });

  it("the highlight slides at that pace", () => {
    const t = style("[data-glide] > .glide").transition;
    for (const prop of ["left", "top", "width", "height"]) expect(t, prop).toContain(`${prop} var(--dur-base) var(--ease-spatial)`);
    expect(t, "placed as a box, not moved by transform").not.toContain("transform");
  });

  it("reduced motion turns every transition and animation off", () => {
    expect(all).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\*, \*::before, \*::after\s*\{\s*animation: none !important; transition: none !important;/);
  });
});
