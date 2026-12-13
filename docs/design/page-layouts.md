# Page layouts: every page in the new design

Status: **draft for approval**, December 2026. Nothing in this file is built yet.

This extends [`home-and-navigation.md`](./home-and-navigation.md). That file sets the look (colours, type, cards, buttons, tables), the left menu and Home. This file sets the **layout** of every other page, so the whole app reads like Home: one clear header, a short summary, one toolbar, then the work.

Data, actions, permissions and links stay exactly as they are. Only how each page is arranged and presented changes.

---

## 1. Why the pages still look old

The first pass re-skinned the pages: new colours, fonts, cards and tables. It kept each page's old arrangement. What makes them feel old is the arrangement, not the colours:

| Problem today | Example |
| --- | --- |
| Filters stacked in several rows of chips, on top of number tiles, on top of tabs | Approvals: 4 tiles, then a button, then 2 rows of filter chips, then an age bar, then the list |
| A permanent filter column that takes space from the table | Companies: 11 filter fields always open on the left |
| Up to six number tiles that don't link to anything | Program overview, Emails |
| Big charts with little data, at full width | Emails: a 14-day chart with two bars |
| Every page invents its own header, toolbar and tabs | Today, Vega and Team each have their own |
| Long single pages with ten or more stacked cards | Settings, Seller profile, the company page, Team & Access |

---

## 2. The page frame (every page)

Every page has the same five parts, in this order. A part is left out when there is nothing to put in it.

```
┌───────────────────────────────────────────────────────────────┐
│ Trail: Module › Page                     jobs · theme · bell │  top bar (exists)
├───────────────────────────────────────────────────────────────┤
│ EYEBROW                                                      │
│ Serif page title                     [Secondary] [Primary ▸] │  1. Header
│ One line saying what this page is for.                       │
├───────────────────────────────────────────────────────────────┤
│ [ tile ] [ tile ] [ tile ] [ tile ]                           │  2. Summary (≤ 4)
├───────────────────────────────────────────────────────────────┤
│ View A  View B  View C     ⌕ Search  ⊕ Filter  ↕ Sort  ⋯    │  3. Toolbar (1 row)
│ [Industry: Cement ×] [Owner: Me ×]  Clear                    │     active filters
├───────────────────────────────────────────────────────────────┤
│                                                              │  4. Content
│                                                              │
└───────────────────────────────────────────────────────────────┘
                                        ┌──────────────────────┐
                                        │ Side panel (peek)    │  5. Side panel
                                        └──────────────────────┘
```

### 2.1 Header

- Eyebrow (the menu group, e.g. "Accounts"), serif title, one line of description at most (two lines today on several pages; it gets cut down).
- At most **one primary button** (jade) and **one secondary button** on the right. Everything else goes in a `⋯` menu (export, re-run, settings).
- The header is no longer a different component per page. `PageHeader` becomes the only one.

### 2.2 Summary tiles

- At most **four** tiles, the Home tile: label, number, a 14-day trend line where we have daily data, a change badge, and one line under the number.
- **Every tile is clickable.** On list and queue pages a tile is also a filter: clicking "Emails to approve 1" filters the list to those, and the tile shows as selected. That replaces the separate rows of filter chips.
- No tile shows a number we don't count from records (same rule as Home).

### 2.3 Toolbar

One row, always in this order:

- **Left: views**, as underline tabs (Attio style), with a count after each. These are the saved views that already exist plus each page's built-in views.
- **Right:** search box, **Filter** (opens a popover to add a filter), **Sort**, and `⋯` (columns shown, export, density).
- Active filters show **under** the toolbar as removable chips with "Clear". Nothing else is a filter row.
- The toolbar sticks under the top bar while the list scrolls.

### 2.4 Content

The content area is one of the five page types in section 3.

### 2.5 Side panel (peek)

- Clicking a row in any list or queue opens the record in the right-hand side panel (the one Home already uses), 480px wide. **Open** in the panel goes to the full page.
- ↑/↓ or J/K move through rows with the panel open; Esc closes it.
- Phones: the panel opens full-screen with a back button.

### 2.6 Shared rules

- Content width: lists, queues and boards use the full width. Forms and settings stop at 760px; record pages at 1280px.
- Spacing: 24px between the parts above, 16px between cards in a grid.
- Empty states: one card with one sentence and, if there is one, the button that fixes it ("Upload a CSV"). No illustrations.
- Loading: grey placeholder blocks with the same shape as the content, never a spinner in the middle of the page.
- Bulk actions: selecting rows shows a floating bar at the bottom ("3 selected · Assign · Export · Remove"), not extra buttons in the toolbar.

---

## 3. The five page types

### Type A: List

For pages whose job is "find records and open one".

```
Header ─ Summary (optional) ─ Toolbar (views · search · filter · sort)
┌──────────────────────────────────────────────────────────────┐
│ ☐ Company          Tier   Stage      Score  Owner   Updated  │  sticky header
│ ☐ ▣ Sahyadri Bev…  Top    ▰▰▰▱▱▱▱▱   92     Maya    2h       │
│ ☐ ▣ Coastal Cem…   Mid    ▰▰▱▱▱▱▱▱   78     Arjun   1d       │
└──────────────────────────────────────────────────────────────┘
                          ← 1–50 of 312 →
```

- **Full-width table.** The permanent filter column on Companies is removed; the same filters move into the Filter popover, so no filter is lost.
- Columns: identity first (avatar or initials, name, one grey detail line), then 4 to 6 columns. Extra columns are switched on from `⋯ › Columns`.
- Stage shown as the 8-segment journey bar from Home, not a coloured word.
- Numbers right-aligned, tabular. Dates as "2h", "3d" with the full date on hover.
- Row click opens the side panel; the checkbox selects.
- Phones: rows become cards (name, stage bar, one key number).

**Pages:** Companies, People, Signals, Coverage, Hand-offs, Tasks, Clients, Market signals.

### Type B: Record

For one company, one person, one client.

```
Trail: Companies › Sahyadri Beverages
┌──────────────────────────────────────────────────────────────┐
│ ▣  Sahyadri Beverages            [Next step ▸] [⋯]          │  identity header
│    sahyadribev.in · Beverages · 32,500 people                │
│    Top priority · Engaged · Maya Chen                        │  chips
│    ▰▰▰▰▰▱▱▱  Imported → … → Engaged → Handed to sales       │  journey (from Home)
├──────────────────────────────────────────────────────────────┤
│ Overview  Buying group 6  Drafts 2  Activity 14  More ▾     │  tabs
├────────────────────────────────────────┬─────────────────────┤
│ Main column (8)                        │ Right rail (4)      │
│  What's next (one card, one action)    │  Fit score + why    │
│  Summary                               │  Key facts          │
│  Timeline                              │  Owner, stage, tier │
│                                        │  Added by / when    │
└────────────────────────────────────────┴─────────────────────┘
```

- **Identity header** replaces the current title block: logo or initials, name, one grey line of facts, chips for tier, stage and owner, and the 8-step journey bar so you can see where the company is at a glance.
- One **"What's next"** card at the top of Overview with the single next action (approve the draft, pick up the hand-off, continue from the next stage). It replaces the several notice cards stacked at the top today.
- **Right rail** holds facts that never need much room: fit score and the reasons, key facts, owner, stage, tier, who added it and when, merge and duplicate notices. Today these are full-width cards in the main column.
- Tabs stay as they are (Overview, Buying group, Drafts, Activity & notes, and under More: Deals & tasks, How it was researched, Imported data, Audit trail).
- Phones: one column; the right rail moves under "What's next".

**Pages:** Company, Person, Client settings, Account Brain (company in focus).

### Type C: Queue

For pages whose job is "work through items one by one".

```
Header ─ Summary tiles = filters ─ Toolbar (views · search · ⋯)
┌──────────────────────┬───────────────────────────────────────┐
│ List (5)             │ Detail (7)                            │
│ ▌Email to approve    │ Step 1 draft for Nisha Malhotra       │
│  Nisha Malhotra · 22m│ Summit Cables · Top priority · 22m    │
│ ▌Is this the right…  │                                       │
│  Asha Mehta · 2d     │ Why this email   Why now   Sources    │
│ ▌Rule out a company? │ …                                     │
│  Meridian · 4d       │                       [Reject] [Approve]│
└──────────────────────┴───────────────────────────────────────┘
          1 of 31 · J next · K previous
```

- **List and detail side by side**, the list on the left (5 columns), the selected item on the right (7 columns). On phones the list shows first and an item opens full-screen.
- Each list row: a coloured left bar for the kind (rose = problem, lilac = needs a decision, jade = ready to send), a title, one grey line, and the age (rose after 3 days, as on Home).
- **The summary tiles are the filters.** The rows of filter chips go. One small age bar (today / 1–3 days / older) sits above the list, the same one as Home's "Waiting for you".
- The decision buttons sit at the bottom right of the detail, always in the same place.
- "Recently decided" becomes a view tab, not a separate control.

**Pages:** Today, Approvals, Emails (Conversations), Hand-offs (detail view).

### Type D: Report

For pages that answer "how is it going".

```
Header (date range on the right) ─ Summary tiles with trend lines
┌──────────────────────────────┬───────────────────────────────┐
│ Chart card (8)               │ Chart card (4)                │
│ Title · one-line sub         │                               │
│ Headline number  +12%        │                               │
│ ▁▃▅▇▅▃  chart                │                               │
│ Footer link ›                │                               │
├──────────────┬───────────────┴───────────────┬───────────────┤
│ Card (6)     │                               │ Card (6)      │
└──────────────┴───────────────────────────────┴───────────────┘
```

- A 12-column grid of chart cards, like Home. Every card: title, one-line sub, **one headline number with its change**, the chart, and a footer link to the records behind it.
- Charts reuse Home's: the funnel with ribbons, the jade bar + lilac trend chart, the ranked bar list, the weekly bars with an average line. No donuts, no empty full-width charts: a chart with fewer than 5 data points shows as a small list instead.
- One date range control in the header (7 / 30 / 90 days) for the whole page, kept in the address.
- Program overview loses the cards that Home already shows (the funnel and "Waiting for you" link to Home instead) and focuses on what only it shows: stages by priority, where companies stopped, spend, and pipeline decisions.

**Pages:** Program overview, Weekly report, What's working, Behind the scenes, Admin overview, Deals (board).

**Deals** uses the report header and tiles, then the existing board: one column per stage, each column a light grey track with white deal cards (company, deal name, value, owner, close date). The owner filter moves into the toolbar.

### Type E: Setup

For settings, imports and forms.

```
Header
┌───────────────┬──────────────────────────────────────────────┐
│ Section index │ Section title                                │
│  Campaigns    │ One line about it.                           │
│  Senders      │ ┌──────────────────────────────────────────┐ │
│  Connections  │ │ Label            [ field             ]   │ │
│  Visitors     │ │ Label            [ field             ]   │ │
│  Approval     │ └──────────────────────────────────────────┘ │
│  …            │                           [Cancel] [Save]   │
└───────────────┴──────────────────────────────────────────────┘
```

- **Settings pages:** a sticky section index on the left (exists on Settings today; added to Seller profile, Client settings and My settings), and one column of sections up to 760px. Each section: a title and one line on the left half, the fields on the right half (on phones, stacked). Saving is per section. "Danger zone" is always last, with a rose border.
- **Import flows** (Upload CSV, Describe companies, Lookalikes, Website visitors): a numbered step header (1 Choose · 2 Check · 3 Review · 4 Import), one centred column for the current step, and the history table under it as a Type A list.
- **All ways in:** four large choice cards in a 2 × 2 grid (icon, name, one line, what it needs), with "Waiting for you" and "Recent imports" under them as compact lists.

**Pages:** Settings, Seller profile (and edit), Knowledge base, Integrations, My settings, Client settings, All ways in, Upload CSV, Describe companies, Lookalikes, Website visitors.

### Pages with their own layout

| Page | Layout |
| --- | --- |
| **Team & Access** (Super Admin) | Type D header and four tiles (clients, people, AI spend this month, open alerts). Its sections become view tabs: People, Clients, Needs attention, AI spending, System (database, queue, run history, errors), Security, Audit. One tab at a time instead of one very long page. |
| **Vega** (assistant) | A chat layout: conversations list on the left (3 columns), the conversation in the middle (6), and "Company in focus" with its facts on the right (3). "What Vega did" and "Pipeline activity" become tabs on the right. |
| **Account Brain** | Type B: the client as the record. Files as a Type A list in a tab. |
| Sign-in, Maintenance, Home | Already built (see the main spec). |
| Component kit | Internal page; updated to show the new templates. |
| `/companies`, `/crm`, `/crm/contacts`, `/work` | Redirects only. No layout. |

---

## 4. Page by page

| Menu | Page | Route | Type | Main changes |
| --- | --- | --- | --- | --- |
| Engage | Today | `/work/today` | C | 4 tiles become the filters; the tab row and the inner chip row merge into one toolbar; "Who to work first" becomes the right column of the queue |
| Engage | Approvals | `/review` | C | 4 tiles become the filters; the 2 chip rows, the re-check button and the age bar fold into toolbar + one age bar; "Recently decided" becomes a view |
| Engage | Emails | `/outreach` | C (Conversations) / D (Sending & sequences) | The large chart moves to the Sending view and becomes a compact card; Conversations opens straight into the queue |
| Engage | Hand-offs | `/handoffs` | A | Table with stage, owner, due date (rose when overdue); row opens the side panel |
| Engage | Deals | `/crm/opportunities` | D (board) | Owner filter moves into the toolbar; 4 tiles with trend lines; columns as grey tracks |
| Engage | Tasks | `/crm/tasks` | A | Views: Due, Upcoming, Done; check off from the row |
| Accounts | Companies | `/accounts` | A | Filter column removed (filters move into the popover); stage as the journey bar; saved views as tabs |
| Accounts | Company | `/accounts/[id]` | B | Identity header with journey bar; "What's next" card; right rail for fit, facts, owner, origin |
| Accounts | People | `/people` | A | Stage tiles become the filters; journey board stays as a second view |
| Accounts | Person | `/people/[id]` | B | Identity header with the company; right rail "About"; tabs Activity, Research & drafting log, LinkedIn |
| Accounts | Coverage | `/accounts/coverage` | A | Groups covered shown as a row of small filled / empty dots per company |
| Accounts | Signals | `/signals` | A | "Record a signal" moves into a button + panel; "Intent surging" becomes a view tab |
| Prospecting | All ways in | `/import` | E | 2 × 2 choice cards; waiting and recent as compact lists |
| Prospecting | Upload CSV | `/import/upload` | E | Step header; history as a list |
| Prospecting | Describe companies | `/import/describe` | E | Step header; recent searches as a list |
| Prospecting | Lookalikes | `/import/lookalikes` | E | Step header; "Start from your customers" as choice cards |
| Prospecting | Website visitors | `/import/apollo` | E + A | Setup state as Type E; visitors as a Type A list |
| Prospecting | Market signals | `/discover` | A | Feed as a list with source and confidence; "Previously ignored" becomes a view |
| Insights | Program overview | `/overview` | D | No duplicates of Home; 4 tiles; stopped-where and decisions as chart cards |
| Insights | Weekly report | `/overview/weekly` | D | Week picker in the header; sections as cards in a 6 + 6 grid |
| Insights | What's working | `/analytics` | D | Reply rate by angle and by tier as ranked bar lists; spend by stage as a card |
| Insights | Behind the scenes | `/pipeline` | D | The 13 steps as a funnel card; research quality and field status as cards |
| Admin | Overview | `/admin` | D | Status tiles; each check as a row with a coloured left bar |
| Admin | Integrations | `/admin/integrations` | E | Each integration as a row: name, what it does, on/off, last used |
| Admin | Account Brain | `/brain` | B | See above |
| Admin | Settings | `/settings` | E | Already closest; sections get the two-half layout |
| Admin | Seller profile | `/settings/seller` (+ `/edit`) | E | Section index; 10 cards become sections |
| Admin | Knowledge base | `/settings/knowledge` | E + A | "Add knowledge" as a panel; entries as a list; "Try it" as a side card |
| Admin | Team & Access | `/team` | Own | Tabs instead of one long page |
| Admin | Client settings | `/team/client/[id]` | E | Section index; Danger zone last |
| Clients | All clients | `/clients` | A | Table with status, people, last activity |
| Footer | My settings | `/me` | E | Section index |
| Super Admin | Vega | `/vega` | Own | Three-column chat layout |

---

## 5. How it will be built

1. **Templates, one per type**, in `src/components/layout/`: `PageFrame` (header, summary, toolbar, content, panel), `ListPage`, `RecordPage`, `QueuePage`, `ReportGrid`, `SetupPage`, plus `Toolbar`, `FilterPopover`, `FilterChips`, `SummaryTile` (Home's tile, made reusable) and `BulkBar`.
2. **Pages are rebuilt onto the templates.** Each page keeps its data loading and actions; only the markup changes. When a page moves onto a template, its old page-specific styles are deleted in the same change, so old and new layouts are never both present.
3. **Batches**, the most-used pages first:
   - Batch 1: Today, Approvals, Companies, Company, People, Person, Signals, Deals.
   - Batch 2: Emails, Hand-offs, Tasks, Coverage, Program overview, Weekly report, What's working, Behind the scenes.
   - Batch 3: Prospecting pages, Settings pages, Admin pages, Team & Access, Vega, Clients, My settings.
4. **After each batch:** before-and-after screenshots at desktop, phone and dark, the full unit tests, the build and the end-to-end journeys. The end-to-end selectors are updated with the markup.
5. **Going live:** with maintenance mode on, so you review the live app first (Option A from before).

## 6. Decisions for you

1. Companies: remove the always-open filter column and move every filter into the Filter popover (recommended), or keep the column, folded by default?
2. Program overview: drop the parts Home already shows (recommended), or keep it as a full stand-alone report?
3. Team & Access: split into tabs (recommended), or keep one long page with a section index?
4. Rollout: ship after batch 1 (recommended, so the most-used pages change together), or wait until all three batches are done?
