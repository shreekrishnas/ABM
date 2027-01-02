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

## 9a. Batch 1 page patterns

- **Welcome band (Home).** Full-width band in `--welcome` with the ribbon art, date eyebrow, serif
  greeting with the name in italics, one sentence on what waits, one main button. Then four ruled
  numbers (`.h7-metric`), each a link to its list.
- **Paired sections.** A wide section beside a narrow aside (`.h7-split`): flow curve + needs
  attention, waiting + start here, activity + stages donut.
- **List page head (Companies).** Serif title, search field in the middle, Export / Import / main
  button on the right (`.co7-head`); underlined saved views with counts; pill quick filters
  (Owner, Status, Priority), Filters, Reset, count; Table / Map / Columns on the right. Rows are
  plain (no zebra): name + small line, score + tier word, status dot + word, five intent bars,
  owner, people, short date, chevron.
- **Record page (Company record).** "← Companies" link centred above; logo tile, serif name,
  facts joined by middle dots, chips (stage, tier, relationship, "Owner **name**"); Add task
  (secondary) beside the one main button and the ⋯ menu. A ruled outreach line with a clock icon
  says whether outreach can go now and why. The journey as checked steps joined by lines.
  Overview: recommended next step (eyebrow, copper left rule, serif title, link), "Why this
  account fits" with the fit pill and "Why now", then evidence, score breakdown, timeline and
  activity. Right column: account scores as bars (priority copper, others jade), how to read
  them, buying group as plain rows, then details and settings.
- **Rail extras.** "Pages" opens every screen by module (beside the narrow rail, folded in the
  wide one). "Saved" lists the last three records opened in this browser, as initials tiles.

## 9b. Search row (Batches 2–4)

Lists and queues carry one search row under their views: `div.pf-bar2` with `SearchField`
(placeholder names what it searches, e.g. "Search the approval queue"), then on the right
"N shown" and a Reset link while a search is on. The search is a `q` address parameter read on
the server, so it survives reloads and shared links, and it narrows every view on the page alike
(on Approvals, group actions still cover exactly the items listed). Empty results say
"Nothing matches" / "No … match", not the first-run empty state.

## 9c. On this page (section links)

Long pages (reports, settings, editors) show a copper row of section links under the header:
`<PageHead index … />`. `SectionIndex` reads the page's own visible `h2`/`h3` headings after it
renders, so the links follow tabs and empty sections with no second list to maintain. Pass a
selector to narrow it (`index="h2.ig2-h"` on Integrations lists groups, not every service). It
shows from three headings up, scrolls smoothly (instantly under reduced motion) and is hidden in print.

## 9d. Menu and pop-ups (v7)

The rail and every pop-up follow the reference's single `<dialog>` pattern.

- **Rail**: Pages, Search; Home and the four records; one button per module (Discover, Engage,
  Insights, Admin) that opens the module's pages in a pop-up and is lit (`.rl-way.current`)
  while you're on one of them; Approvals, Tasks and Ask Vega with counts in the wide menu only;
  Saved; the account button. Pages opens "All screens" (wide pop-up, searchable, three columns).
- **Pop-up** (`V7Dialog`): centred, 500 px, radius 26, serif title, round ✕, warm blurred
  backdrop, eases in over 0.22 s (none with reduced motion). Closes on ✕, Escape or a click
  outside. `variant="wide"` for the screen map, `variant="peek"` for side sheets (446 px, full
  height, slides in): notifications, background jobs.
- **Action menus** (`Sheet`): any ⋯ button, row actions, bulk "More", tab "More" and pick
  filters open a pop-up titled with the thing they act on; picking an item closes it.
- **Forms in pop-ups**: label above the field, sand fields radius 15, selects as pills, one dark
  pill submit (`v7-submit`). Add company, New task, New deal and Edit fact all use this.
- **Confirm** (`askConfirm`): a destructive step asks in a small pop-up ("Are you sure?", the
  message, a dark confirm pill and Cancel). Never the browser's grey `confirm()`.
- **Toast**: a dark pill at the bottom centre with an icon and a dismiss ✕.
- **Record preview**: the peek drawer is a 446 px rounded sheet on the right that slides in.
- **Toolbar filters**: native selects styled as sand pills reading "All owners", "All statuses".

## 9e. Polish rules (alignment, fields, tables)

- **Dropdowns:** every `<select>` in the app and in pop-ups uses one look: sand pill, no border, the same small chevron 14–19px from the right edge, `appearance: none`. Never the browser's own arrow, never a second style.
- **Search bars** in a list toolbar (`.pf-bar2 .pf-search`) are at least 270px wide so the hint text fits; on phones they take the full row.
- **Serif is for headings only.** A chip, caption or byline inside a serif heading (for example "Needs attention", a quote's byline) is set in the sans font.
- **Stat tiles** sit at the top of their cell (`justify-content: flex-start`); wrapping labels get a two-line minimum so values in one row line up. Tiles that wrap onto a second row have no separator indent.
- **Side-by-side sections** (two charts, a list and a side column) always have a visible gap (32–48px); a box with a border always has inner padding.
- **Tables on phones** scroll sideways. Cells keep a minimum width (96px, first column 168px) so text never breaks one letter per line.
- **Menus** never use an anchored drop-down that can run off the screen: use `Sheet`/`V7Dialog` (Views, row actions, more menus).
- **Rail:** when the Saved list runs past the bottom, it fades out instead of cutting an item in half.

## 9f. Sign-in page

- Two columns on the bare page, no cards: the **Rewrite story** on the left (one outreach line rewritten in three steps: kicker in mono caps, two-line serif title with the copper italic phrase and an underline that draws in, a caption), Google sign-in on the right (large serif "Sign in", dark 54px button with the Google mark and an arrow).
- The story plays once (5 seconds a step) and rests on the last step. Step bars, Pause and Replay are always there; with reduced motion it shows still and the step bars switch steps.
- Header holds the logo; a thin mono footer carries the trust line. On phones the story sits above sign-in and both fit on one screen.

## 9g. Interaction rules (click and hover audit)

- Save and other main buttons inside pop-ups use the dark-brown button (`--ink-btn`, hover `--ink-btn-h`), never the green pill.
- Pop-up rows with an icon keep icon and label together on the left. A row with a description puts it in a `<small>` under the label: plain 12px muted text that wraps, not the mono section-heading style.
- Anything pinned while scrolling (e.g. the company record's tab bar) has the page colour behind it, so content never shows through.
- Expanded rows in a column list (Signals) sit on the same columns as the header: points under Points, person under Status/Owner, time under When.
- Below 1180px the filter panel is a drawer: it always starts closed, has a dimmed backdrop matching the dialogs, and closes on a tap outside, Escape or ×. Only the wide-screen side-column choice is remembered.
- Lists that stack into cards on narrow screens (Signals, weekly report) are never given a fixed table width.
- On a phone the Vega panel header wraps: name and status first, week picker and tools on the second line.

## 9h. Vega (page and side panel)

- Page header: copper mono kicker "Assistant", serif title, then one status line with a dot (jade when Vega is on, olive when standing by) using the same words as the Home core.
- Conversation controls are sand pills in the "Ask Vega" row: This week · Earlier · N (a v7 pop-up listing conversations, newest first) · + New. No rows of outlined chips.
- Empty state: the intro line and three starter questions as sand pills. When AI is off no starters are shown (they would fail); the notice (`.jv-off`) sits in their place as one quiet, unboxed line, and moves under the composer once there are messages.
- Composer: a sand rounded bar with no resize handle, growing with the text, and a round dark-brown send button.
- Emails to review are plain rows with hairlines and a copper "Review" link; no boxed cards, no empty leading gap.
- Side panel: orb, serif "Vega" and status line; a second row of pills (This week, Earlier) with "Full workspace" on the right; sections headed by copper mono labels ("Recently", "Emails to review, best first"); recent work as a small timeline with dots.

## 9i. Get started (Home card and the walkthrough)

- One card on Home, the same for everyone in the account (no role versions). Copper mono kicker ("Get started · N of 4 done"), serif title: "Set up *Account*" while steps are open, "Welcome to *Account*" once they are done. "Ignore all of this" top right.
- Four ruled steps, always in this order: Account Brain, Companies, Research, First email. Each step: number (jade tick when done), title with a Done/Skipped tag, one plain sentence, then its real actions as sand pills (the first one dark brown while the step is open), "Help me navigate" (copper link) and "Skip this".
- A done step says what is already there and how to change or add to it ("Done. 87 companies have been added. You can also add more companies this way:"). Someone joining a set-up account sees these ticked steps and never repeats the setup.
- Admin settings that stop research (spending limit, live research, connections) are one notice above the steps with a copper left rule, listing only what is missing. They are never steps.
- "Help me navigate" starts the walkthrough at that step. Only "Add one company" still opens a page with a sand guide box (Companies, `?gs=add`).
- The walkthrough shows the way through the real menu, one step at a time. What to click glows: a copper ring that pulses (still under reduced motion), with a dark ink tag beside it saying what is there ("The Account Brain is in here"; its × ends the walkthrough). A page in a module glows inside the module's pop-up with a copper "Open this" pill. On phones the menu button glows first ("Open the menu"); in the narrow menu Approvals is reached through Engage.
- On the step's page a v7 pop-up explains it: serif title ("This is the Account Brain"), copper mono kicker "Get started · Step n of 4", what the page is, then what to do or, once done, what is there. Two buttons: stay on the page (dark while the step is open) and "Next: Companies" (dark once it is done). Staying leaves a dark ink bar at the bottom centre ("Get started · Step 1 of 4 · Account Brain", copper "Next: Companies", "End tour"), and the page scrolls clear of it. After step 4, "That's everything" offers "Back to Get started".
- Welcome pop-up, once per person ever (seen in one account, never again in any), for everyone (new or not: it shows even when the Home card is away). It opens with the intro video row (copper play disc, "New here? Watch the intro", length line, Watch opens the video in a new tab, Skip hides the row): the four steps (ticked when done), the first one, and "Where it is" drawn with the menu's own icons (Admin › Account Brain). "Show me" (focused) starts the walkthrough; "Not now" closes it. Someone joining a set-up account is told what is already there and gets the same walkthrough, worded for it ("It's already filled in").
- Escape, ×, "Not now" or "End tour" stop it, and closing a page pop-up ends it. It follows the account in view and lives in the browser; only the welcome mark is saved (in the person's prefs).
- Shows until the account's steps are done (as the old checklist did) or the person hides it; a person new to the account sees it even when everything is done, until they press "See your dashboard" or hide it. Reopened from the account menu ("Get started").

## 10. Never ship

Prototype controls ("Compare original", snapshot navigation, "Demo data", "Preview only",
screen numbers like "12 / 36", jump shortcuts), simulated responses, placeholder actions or
hard-coded metrics. `tests/no-prototype-text.test.ts` checks for the common ones.
