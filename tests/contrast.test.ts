// Small grey text, the success badge and the primary button must pass WCAG AA (4.5:1). Reads the
// light theme straight from design.css, so a colour change that breaks a pair fails here and in
// every build. Also keeps the faint grey off text: only icons, decorative marks and disabled
// buttons may use it. No database.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = (file: string) => readFileSync(new URL(`../src/app/${file}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every innermost rule of a stylesheet: its selector and its declarations (property → value). */
function rules(source: string) {
  return [...source.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].trim().replace(/\s+/g, " "),
    decls: m[2].split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
      const i = d.indexOf(":");
      return [d.slice(0, i).trim(), d.slice(i + 1).trim()] as const;
    }),
  }));
}

/** The light theme's variables: the plain :root block(s) of design.css (dark is :root[data-theme="dark"]). */
const light = Object.fromEntries(rules(css("design.css")).filter((r) => r.selector === ":root").flatMap((r) => r.decls));

/** A colour value in the light theme, following var(--x) links down to its #rrggbb. */
function resolve(value: string): string {
  for (let v = value, hops = 0; hops < 10; hops++) {
    const link = v.match(/^var\((--[a-z0-9-]+)\)$/);
    if (!link) return v;
    v = light[link[1]];
    if (v === undefined) throw new Error(`${link[1]} is not defined in the light theme`);
  }
  throw new Error(`${value} does not resolve to a colour`);
}

const channel = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The WCAG contrast ratio of two colours, from 1 (same) to 21 (black on white). */
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The declared value of one property in one rule of design.css. */
function declared(selector: string, property: string) {
  const rule = rules(css("design.css")).find((r) => r.selector === selector);
  const value = rule?.decls.find(([p]) => p === property)?.[1];
  if (!value) throw new Error(`design.css has no ${property} in ${selector}`);
  return value;
}

describe("text contrast (WCAG AA, 4.5:1)", () => {
  it("measures contrast the WCAG way", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrast("#FFFFFF", "#FFFFFF")).toBe(1);
    expect(contrast("#767676", "#FFFFFF")).toBeCloseTo(4.54, 2); // the classic lightest grey that passes on white
  });

  it("reads the light theme from design.css", () => {
    expect(luminance(resolve("var(--canvas)"))).toBeGreaterThan(0.8);
    expect(luminance(resolve("var(--text)"))).toBeLessThan(0.05);
  });

  it.each([
    ["muted", "canvas"],
    ["muted", "surface"],
    ["text-2", "canvas"],
    ["jade-3", "jade-soft"],
    ["white", "jade-2"],
  ])("%s on %s passes", (text, background) => {
    expect(contrast(resolve(`var(--${text})`), resolve(`var(--${background})`))).toBeGreaterThanOrEqual(4.5);
  });

  it("the success badge and the primary button use colours that pass", () => {
    const badge = [declared(".k-badge.success", "color"), declared(".k-badge.success", "background")];
    expect(badge.map(resolve)).toEqual([resolve("var(--jade-3)"), resolve("var(--jade-soft)")]);
    const button = [declared(".btn-primary, .btn-brand", "color"), declared(".btn-primary, .btn-brand", "background")];
    expect(contrast(resolve(button[0]), resolve(button[1]))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the faint grey", () => {
  /** The only rules allowed to colour with it: icons, decorative marks and disabled buttons. */
  const ALLOWED = [
    '.btn:disabled, .btn[aria-disabled="true"]',
    ".ab-ws-i", ".ab-ic", ".ab-fold", ".ab-pi svg", ".hm3-ways .go", ".pf-search", ".pf-search button",
    ".pf-chips button svg", ".pf-side-x", ".help-tip",
    ".pf-rh-facts > * + *::before", ".pf-side-g > summary::after",
  ];

  it("is used only for icons, decorative marks and disabled buttons, never for text", () => {
    const faint = ["globals.css", "design.css", "ab.css"].flatMap((file) =>
      rules(css(file))
        .filter((r) => r.decls.some(([p, v]) => p === "color" && /^var\(--faint\)(\s*!important)?$/.test(v)))
        .map((r) => r.selector),
    );
    expect([...faint].sort()).toEqual([...ALLOWED].sort());
  });
});
