# ABM Intelligence — UI Patterns (v7)

How screens are put together. Read with `DESIGN_SYSTEM.md` (look) and `COMPONENTS.md` (parts).

## 1. Start from the page's job

Before laying out a page, write down: who uses it, the one question it answers, the data it shows,
and the actions it allows. Layout follows that. Pages should not all share one template.

| Page type | Shape |
|---|---|
| Work queue (Today, Approvals, Tasks, Hand-offs) | Short header → numbers strip (filters) → list with one action per row → detail on the side or below |
| Directory (Companies, People, Signals, Coverage) | Header with main action → underlined views → filter bar → banded table (or board) |
| Record (Company, Person) | Identity header with stage stepper → next step → tabs → two columns (story left, facts right) |
| Report (Overview, Weekly, What's working, Behind the scenes) | Headline sentence → ruled numbers → charts with plain-word labels |
| Settings / admin | Left list of sections → one form at a time → save bar |
| Start flows (Upload, Describe, Lookalikes) | Steps across the top → one big input area → preview |

## 2. Page header

Eyebrow (section name, copper caps) → serif title → one-line summary in `--muted` with the key
numbers in bold → actions on the right: at most **one** dark main button, the rest sand pills or an
overflow "⋯" menu. Breadcrumbs sit above in the top strip.

## 3. Sections, not cards

- Content groups are **flat sections** separated by a hairline (`--border`) and ~24 px space.
- Use a filled box only when it carries meaning: a callout (next step, warning), a selected item,
  or a draft being edited (`--sand` / `--jade-wash` / `--rose-soft`).
- Never nest boxes inside boxes.

## 4. Numbers strip

Headline numbers sit in a row divided by thin vertical rules, no tile borders. Label (small,
`--muted`, optional coloured dot) → number (large, tabular) → note (one line). A number that filters
the list below is a link; hover turns it copper.

## 5. Views, filters, tables

- **Views** (All / Top priority / …) are underlined text tabs with a count; the current one is copper.
- **Filter bar**: sand pill fields ("Owner: Anyone ▾"), search field with icon, count on the right.
- **Tables**: sand header band with rounded ends, rows with 15 px padding and hairlines, hover fill
  `--hover`, numbers right-aligned and tabular. Row click opens the record or the side peek.
- **Boards**: columns with a count, cards in `--surface-2` with a single next action.

## 6. Colour meanings (fixed)

| Meaning | Colour |
|---|---|
| Good, done, ready, hot intent, act | Jade |
| Current / selected / chosen | Copper |
| Warm intent, waiting, caution | Olive |
| Problem, error, blocked, overdue | Rose |
| Needs a person (category) | Clay |
| Neutral / quiet | Sage dot, `--muted` text |

## 7. Actions

- One main action per view (dark ink). Secondary actions are sand pills. Tertiary are copper text links ("Open ›").
- Destructive actions ask first or offer undo (`kit/undo`).
- Every list row has exactly one primary action, worded as a verb.

## 8. States

Every data area has loading (skeleton shaped like the content), empty (one sentence + the action
that fills it) and error (`section-error`) states. No fake or sample data in production.

## 9. Responsive

- ≥1110 px: two-column layouts.
- 850–1110 px: side columns drop below.
- <850 px: single column; tables scroll horizontally inside their section; rail becomes a top bar + drawer.
- Touch targets ≥ 36 px.

## 10. Never ship

Prototype controls ("Compare original", snapshot navigation, "Demo data", "Preview only",
screen numbers like "12 / 36", jump shortcuts), simulated responses, placeholder actions or
hard-coded metrics. `tests/no-prototype-text.test.ts` checks for the common ones.
