# ABM Intelligence — Design System (v7)

Source of truth for how the app looks. Approved direction: **ABM-v7-Full.html** (kept, cleaned, in
`design/reference/`). Tokens live in `src/app/design.css`; page-level rules in `src/app/v7.css`.
Older docs (`docs/DESIGN.md`, `docs/DESIGN-reference.md`) describe earlier versions and are superseded.

## 1. Character

Warm paper, ink and copper. Calm, editorial, data-first.

- **Paper** canvas, no white cards floating on grey. Sections sit directly on the page.
- **Serif headlines** (Instrument Serif) for page and section titles; **Geist** for everything you read or click.
- **Copper** marks what is current or chosen (active tab, eyebrow, active nav item).
- **Jade** means "good / done / act". **Dark ink** is reserved for the one main button per view.
- Rounded, soft shapes (pills and 16–21 px corners). No sharp edges, no heavy shadows, no gradients for decoration.

## 2. Colour tokens

Always use the token, never a hex value (`scripts/check-tokens.mjs` enforces this).

| Role | Token | Light | Use |
|---|---|---|---|
| Canvas / surface | `--canvas`, `--surface` | `#FCFAF5` | Page background, sections |
| Raised | `--raised` | `#FFFDF9` | Menus, popovers, focused fields |
| Soft fill | `--surface-2`, `--hover` | `#F4EEE4` | Hover rows, quiet fills |
| Selected | `--selected` | `#F3E4D6` | Selected row / item |
| Sand (fields) | `--sand` | `#F2ECE2` | Inputs, selects, quiet badges |
| Sand (buttons) | `--sand-2`, `--sand-3` hover | `#F0E9DD` | Secondary buttons, chips |
| Table band | `--band` | `#F1EBE1` | Table header strip |
| Welcome band | `--welcome` | `#F5EEE2` | Home greeting band |
| Lines | `--border`, `--border-soft`, `--border-2` | `#E6DCCF` … `#D6CABC` | Hairlines, dividers, stronger edges |
| Text | `--text`, `--text-2`, `--muted`, `--faint` | `#302320` … `#8A7B6E` | Body, secondary, notes, disabled only |
| Jade | `--jade`, `--jade-2`, `--jade-3`, `--jade-soft`, `--mint`, `--sage` | `#27867A` … | Good, done, act, progress |
| Copper | `--warm`, `--warm-2`, `--warm-soft`, `--warm-mark` | `#9E4528` … | Current/chosen, eyebrows, links-as-actions |
| Rose | `--rose`, `--rose-soft`, `--rose-ink` | `#C66F47` … | Problems, errors, blocked |
| Olive | `--olive`, `--olive-soft`, `--olive-ink` | `#A7813D` … | Warm intent, waiting, caution |
| Clay | `--lilac`, `--lilac-soft`, `--lilac-ink` | `#A66A47` … | "Needs a person" category marks |
| Main button | `--ink-btn`, `--ink-btn-h`, `--on-ink`, `--ink-btn-icon` | `#31211E` … | The one main action |
| Navigation | `--sidebar`, `--nav-ink`, `--nav-line`, `--nav-hover`, `--nav-cap` | `#F4F0E7` … | Rail menu |

Rules:
- **No blue** anywhere. Neutral status dots use `--sage`.
- **Dark only on the main button and avatars.** Never dark bands, dark cards or dark headers in the light theme.
- Colour carries meaning (see `UI_PATTERNS.md` §6); never use jade, rose or olive just to decorate.
- Text contrast: `--muted` and `--text-2` must reach 4.5:1 on canvas (`tests/contrast.test.ts`).

Dark theme (`:root[data-theme="dark"]`) is a warm brown-black set with the same token names; copper and jade lighten. Every rule must work in both themes, so never hard-code a colour.

## 3. Type

| Use | Style |
|---|---|
| Page title (h1) | Serif 400, `clamp(45px, 4.5vw, 70px)`, line-height 1.05, tracking -0.028em |
| Section title (h2, `.card-title`) | Serif 400, `clamp(27px, 2.45vw, 38px)`, line-height 1.12 |
| Eyebrow (`.page-eyebrow`) | Geist 600, `--fs-10-5`, uppercase, tracking .092em, copper |
| Body | Geist 400, `--fs-13`/`--fs-14`, line-height 1.5–1.65 |
| Notes / labels | Geist, `--fs-12`, `--muted` |
| Headline numbers | Geist 500, `clamp(28px, 2.8vw, 44px)`, tabular numbers |

Font sizes come from the `--fs-*` scale only. Body figures are tabular (`font-variant-numeric:
tabular-nums` on `body`), as in the reference.

**Icons.** Lucide (`lucide-react`) only, drawn at a 1.7 stroke: `design.css` turns every default
2-stroke Lucide icon to 1.7; an icon given its own `strokeWidth` keeps it. Sizes 15–18 px in
rows and buttons. Menu icons follow the reference: Pages layout-grid, Search search, Home house,
Companies building-2, People users, Coverage radar, Signals activity, Discover compass, Engage
inbox, Insights chart-no-axes-combined, Admin sliders-horizontal, Vega message-square-reply.
**Logo.** `LogoMark` is the reference's copper "A" drawn in three strokes, with no tile.

## 4. Shape, space, depth

- Radii: `--r-xs 8`, `--r-sm 11`, `--r-md 16`, `--r-lg 21`, `--r-3xl 26`, `--r-pill 28` (buttons), `--r-field 23` (inputs), `--r-full`.
- Spacing scale `--sp-*`; sections separated by ~24 px plus a hairline, not by boxes.
- Depth: cards have **no shadow**. Only floating layers (menus, dialogs, drawers) use `--shadow-pop` / `--shadow-xl`.
- Focus: `--ring` (copper, 3 px) on fields; 2 px jade outline on buttons and links.

## 5. Motion

Short and quiet: 150–300 ms, ease-out. Buttons lift 1 px on hover. Respect `prefers-reduced-motion`
(all motion is switched off by the existing reduced-motion rules).

## 6. Layout frame

- **Rail** on the left: 88 px compact (icon above label), 225 px wide mode, drawer on phones.
- **Content** in `.sh-body`, max width per page type (lists full width, records and forms narrower).
- Breakpoints used by page rules: 1110 px (two columns collapse) and 850 px (single column, phone).

## 7. Where things live

| File | Holds |
|---|---|
| `src/app/design.css` | Tokens (light + dark) and the building blocks: buttons, fields, badges, tables, page header, stat tiles |
| `src/app/ab.css` | Page structure (grids, page-specific parts) |
| `src/app/v7.css` | v7 page layer: flat sections, ruled number strips, underlined views; per-page v7 layouts |
| `src/components/kit/*` | Reusable React parts (see `COMPONENTS.md`) |
