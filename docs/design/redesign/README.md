# ABM platform redesign: page-by-page proposal

Status: **proposal for review. Nothing in this folder is built.** December 2026.

This replaces [`../page-layouts.md`](../page-layouts.md), which tried to fit every page into five templates. That approach is withdrawn. Here every page is designed from its own purpose, its users and the work they do on it. Pages share a **design language** (the same header, tiles, tables, filters, side panel and buttons look and behave the same everywhere), not a fixed **page structure**.

| File | Pages |
| --- | --- |
| [`01-engage.md`](./01-engage.md) | Today, Approvals, Emails, Hand-offs, Deals, Tasks |
| [`02-accounts.md`](./02-accounts.md) | Companies, Company record, People, Person record, Coverage, Signals |
| [`03-prospecting.md`](./03-prospecting.md) | All ways in, Upload CSV, Describe companies, Lookalikes, Website visitors, Market signals |
| [`04-insights.md`](./04-insights.md) | Home (review of what's built), Program overview, Weekly report, What's working, Behind the scenes |
| [`05-admin.md`](./05-admin.md) | Admin overview, Integrations, Account Brain + Seller profile, Settings, Knowledge base, Team & Access, Client settings, All clients, My settings, Vega |

---

## 1. How this was done

For each page I opened it in the running app (desktop, full length, with the sample client's data) and read its code: what it loads, what it shows, which actions it offers and who may use them. Each page section then gives:

1. **Purpose** and **who uses it** (and what they are trying to get done)
2. **Today's layout** (with a wireframe of the page as it is now)
3. **Problems** found (structure, usability, workflow)
4. **Proposed layout** (wireframe)
5. **Alternatives considered**
6. **Why this is better**
7. **Component changes**: kept, moved, merged, redesigned
8. **Workflow gains**
9. **Responsive behaviour**
10. **Acceptance criteria**

Every change is tagged:

- **[V] Visual**: how something looks (spacing, emphasis, colour of a state).
- **[S] Structural**: where things sit, what is grouped with what, what is shown first, what is folded away.
- **[F] Functional UX**: how a task is done (fewer clicks, keyboard, inline actions, sensible defaults). These change behaviour, never business rules, data or permissions.

Wireframes are schematic boxes, not pixel designs: they show arrangement and hierarchy.

## 2. Who uses the app

The roles come from `src/lib/roles.ts` (checked on the server for every action) and Super Admin mode.

| Person | Role in the app | Their day in the app |
| --- | --- | --- |
| **Seller / SDR** | Rep | Works the queue: approves emails, answers replies, logs LinkedIn steps, takes hand-offs, moves deals, does tasks. Wants "what do I do next" and to finish it fast. |
| **Marketing / program manager** | Manager | Imports and targets companies, approves companies and emails, watches coverage and results, tunes settings. Wants "is the program working, where is it stuck". |
| **Client owner** | Owner | Everything a manager does plus the Account Brain, settings and who has access. Visits less often; wants confidence and control. |
| **Viewer** (often the client's leadership) | Viewer | Reads only: reports, the weekly report, company records. Wants a clear story without needing to know the app. |
| **Agency operator** | Super Admin | Runs several clients: health, spend, errors, access, integrations, "behind the scenes". Wants problems surfaced across clients. |

## 3. What I found across the whole app

These issues repeat across pages, so they're fixed in the shared design language rather than page by page.

| # | Finding | Where | Fix (tag) |
| --- | --- | --- | --- |
| X1 | **The same decision appears in several places.** "Waiting for you" is on Home, Today (a tab), Approvals and the menu badge. Today's list only links out to Approvals, so the user lands on a second page to do the work. | Home, Today, Approvals | Today becomes the personal worklist; decisions are *done* in Approvals, and Today and Home open the exact item there. **[S][F]** |
| X2 | **Number tiles are added by habit, not need.** Hand-offs shows four tiles that are all 0 or 1; Emails shows five; Behind the scenes shows twelve. Tiles push the actual work below the fold. | Most pages | Tiles only where a number changes a decision; the count follows the page (0 to 6+). Zero-only tiles collapse into one status line. **[S]** |
| X3 | **Filters are built three different ways.** Companies has a permanent sidebar of 12 drop-downs, People has a row of drop-downs that needs a "Filter" button press, and Approvals has rows of chips. | Lists | One filter system: quick filters in the toolbar, a collapsible advanced-filter sidebar on data-heavy lists, and chips for what's on. They apply instantly. **[S][F]** |
| X4 | **Long pages with no way to navigate inside them.** The company record's Overview is about 4,500px long; Settings and Knowledge base are about 4,700 and 6,600px. | Company, Settings, Knowledge | Split by what people come for (tabs or sub-pages); a section index where a page must stay long. **[S]** |
| X5 | **The same data is shown in several shapes on one page.** The company's Buying group tab shows the same people as a donut, a network map, a stakeholder list, a plan and a table. | Company record | One primary view plus a switch to the others; nothing is lost. **[S]** |
| X6 | **Primary actions are hard to reach.** Approve and Reject sit at the bottom of a long draft. The "A approves / R rejects" shortcut exists in the code (`components/peek/approval-keys.tsx`) but is not switched on in Approvals. | Approvals, Hand-offs | A sticky action bar in decision panes, and keyboard shortcuts switched on. **[F]** |
| X7 | **Manual fallbacks take prime space.** "Record a signal" (for before the tracking script is live) takes the top of Signals' right column. "Log a reply" sits beside the replies table. | Signals, Emails | Move them into a header button that opens a panel. **[S]** |
| X8 | **Admin pages overlap.** Admin overview is six link tiles. Seller profile is a read-only copy of the Account Brain. Settings repeats a seller summary. | Admin | Consolidate: one place to read and edit the Brain; Admin overview becomes a real readiness and health page. **[S]** |
| X9 | **AI output is sometimes far from where it's used.** "Next best action" appears twice on the company page and away from the actions. "Why this email" sits above the email, so the reviewer scrolls between the claims and the text. | Company, Approvals | AI insight sits next to the thing it explains, with its sources, and is labelled as inference where it is one. **[S]** |
| X10 | **No "mine" view for reps.** Today's decisions and most lists show the whole team's work. Owner filters exist on Companies and Tasks but aren't the default for a rep. | Today, Companies, People, Deals | "Mine / Everyone" in the toolbar, defaulting to *Mine* for Reps and to *Everyone* for others; it uses the existing owner and assignee fields. **[F]** |

## 4. Shared design language (standardised)

These are standard because consistency helps here: a person learns each one once.

| Element | Rule |
| --- | --- |
| Page header | Eyebrow (menu group), serif title, one sentence on what the page is for. Primary action on the right; secondary actions in a ⋯ menu. No more than one filled (jade) button per page. |
| Number tiles | Same look as Home: label, number, optional 14-day trend, change badge, one line of meaning. Clickable when there is a list behind the number, and on list pages a tile can act as a filter. **Count set by the page, not a rule.** |
| Toolbar | Views (underline tabs with counts) on the left; search, quick filters, "Filter" (opens the sidebar), sort, display options on the right. Instant, no submit buttons. |
| Advanced filter sidebar | 280px, collapsible, filters grouped with counts, open or closed state remembered per person per page. Used on Companies, People, Signals and Website visitors. |
| Filter chips | What's applied, under the toolbar, each removable, "Clear all". |
| Side panel preview | Click a row to preview it on the right (exists today); J/K to move, Enter to open, Esc to close. |
| Bulk bar | Appears at the bottom when rows are ticked: count, actions, clear. |
| Sticky action bar | In any decision pane: the decision buttons always visible at the bottom of the pane. |
| Empty and zero states | One sentence and the action that fixes it. Zero-only metrics fold into a status line. |
| AI insight block | Labelled (what it is, when it was made), sources inline, "inferred" tag when not sourced. Sits next to what it explains. |

Page **structure** is not standardised. Each page below gets the layout its work needs.

## 5. Priorities and phasing

| Phase | Pages | Why first |
| --- | --- | --- |
| 1 | Approvals, Today, Company record, Companies | Used most; biggest friction (scrolling to decide, duplicated decisions, a 4,500px record, a cramped list). |
| 2 | People, Person, Emails, Hand-offs, Deals, Signals | Daily seller work. |
| 3 | Program overview, What's working, Weekly report, Coverage | Manager and leadership views. |
| 4 | Prospecting pages, Admin consolidation, Settings, Knowledge, Team, Vega | Less frequent; mostly structure and consolidation. |

Each phase ships behind maintenance mode, with before-and-after screenshots and the full test suite. A page is done only when its acceptance criteria are met.

## 6. Decisions I need from you

These are product decisions, not design details, so they're yours.

1. **X1:** Today stops listing decisions in full and instead shows a count and the three oldest, opening each in Approvals at that item. Is that OK, or do you want decisions decided inside Today too?
2. **X10:** Should "Mine" be the default for Reps on Today, Companies, People and Deals?
3. **X8:** May Seller profile (read-only) be folded into Account Brain as its read view, so there's one place for the Brain?
4. **Company record:** May "What we know" (sourced facts) and "Company profile" (financials, competitors) move from Overview to their own tabs (details in `02-accounts.md`)?
5. **Phasing:** do you agree with the order in §5?
