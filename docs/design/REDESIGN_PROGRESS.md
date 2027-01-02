# v7 Redesign — Progress

Branch: `redesign/v7` (from production commit 056cc67). Nothing from this branch is deployed to
production without approval. Rollback: production stays on `claude/clever-noether-kff67l`; the
redesign merges as one reviewed merge commit, which can be reverted in one step.

Legend: ☐ not started · ◐ in progress · ☑ done (verified: unit tests, build, screenshots light/dark/phone)

## Batch 0 — design system and frame

| Item | Status | Notes |
|---|---|---|
| v7 tokens (light + dark) in `design.css` | ☑ | Palette approved ("Use v7 colours"). No blue; dark only on main button and avatars |
| Building blocks: buttons, fields, badges, tables, page header | ☑ | |
| Page layer `v7.css` (flat sections, ruled numbers, underlined views) | ☑ | Applies to all pages |
| Design docs + CLAUDE.md block + reference folder | ☑ | Reference assets kept out of git (public repo) |
| No-prototype-text test | ☑ | `tests/no-prototype-text.test.ts` |
| Rail navigation (88 px / 225 px / phone drawer) | ☑ | Workspace menu holds client switch, Super Admin, appearance, settings, sign out. "Pages" (all screens) and "Saved" (last three records opened in this browser) added in Batch 1 |

## Batches 1–9

| # | Pages | Status |
|---|---|---|
| 1 | Home, Companies, Company record; rail Pages + Saved; reference icons and logo | ☑ |
| 2 | People, Person record, Coverage, Signals | ☑ |
| 3 | All ways in, Upload CSV, Describe, Lookalikes, Website visitors, Market signals | ☑ |
| 4 | Today, Approvals, Emails, Hand-offs, Deals, Tasks | ☑ |
| 5 | Program overview, Weekly report, What's working, Behind the scenes | ☐☑ |
| 6 | Admin overview, Integrations, Account Brain, Settings, Knowledge | ☐☑ |
| 7 | Seller pack editor, Team & Access, Client settings, Clients | ☐☑ |
| 8 | Vega, My settings, Component kit, Login | ☐☑ |
| 9 | Other screens (update screen, not-found, error, print views, peeks, dialogs) | ☐☑ |

All pages already carry the v7 colours, type and section style from Batch 0; batches 1–9 give
each page its own v7 layout and check every feature, metric and action is still there.

## Decisions

- Colours: v7 palette with copper accents and dark-ink main button (approved).
- Reference: cleaned copy + screenshots in `design/reference/`, outside the build and outside git.
- Scoring, qualification rules, data and permissions: unchanged.
- Batches 5–9: layouts already matched after Batch 0. Added the reference's "on this page" section links (shared `SectionIndex`, via `PageHead index`), search rows on Admin overview, Integrations, Weekly report and Clients, and a full-width knowledge-base ask field. Login keeps Google sign-in (the reference's email form is a prototype preview). Vega, Team & Access, Integrations and Client settings were checked in Super Admin mode.
- Signal timeline hydration warning fixed: the server passes its clock in and month marks use UTC.
- Batches 2–4: People opens on Conversations (list and board kept); Person record, Coverage and Signals follow the reference. Batch 3 and 4 pages already matched after Batch 0; they gained the reference search rows (past imports, approval queue, conversations, hand-offs, tasks), the hub card icons and Today's spacing. The "Needs" strip stays Super Admin only.
- Batch 1 follows the reference HTML section by section ("keep everything same as the html"),
  fonts and icons included; only prototype-only parts are left out. The app-wide top strip
  (trail, jobs, notifications) stays for now.
- Known, not from this batch: the signal timeline chart logs a hydration warning in development.
- Menu and pop-ups corrected to the reference: the rail opens each module in a pop-up, the
  account button opens the workspace pop-up, and every dropdown, form window, notification
  panel, search, record preview, confirm and toast uses the v7 dialog look. Login card now
  matches the reference (icon tile, "Sign in", dark button) while keeping Google sign-in.
- 2026-12-31 polish pass: one dropdown style app-wide, wider search bars, serif kept to headings, stat tiles aligned, side columns spaced, phone tables scroll, Integrations grid aligned, Views menu moved into a v7 pop-up, rail Saved list fades (UI_PATTERNS 9e).
- 2026-12-31 sign-in page: the "Rewrite" timing study replaces the floating screens; Google sign-in unchanged (UI_PATTERNS 9f).
- 2026-12-31 click and hover audit, every page at desktop and phone: fixed Deals Save colour, Today pop-up row, Knowledge Type filter, Signals row columns, company record pinned tabs and action descriptions, phone filter drawer, Signals and weekly report width on phones, Vega header on phones (UI_PATTERNS 9g).
- 2027-01-01 Vega redesign: page header with status, pill conversation controls, starters kept when AI is off with a one-line notice, v7 composer, plain email rows; side panel header, pills row, copper section labels and timeline (UI_PATTERNS 9h).
- 2027-01-01 Browser tab icon and iPhone home-screen icon redrawn with the v7 mark (copper "A" on cream), replacing the old jade "ABM" tile.
- 2027-01-01 Sign-in header uses the sidebar lockup (copper "A" + "ABM Intelligence"), replacing the old "ABM" letters with the green bar.
- 2027-01-02 Get started: one four-step card on Home for every account (new accounts set up; people joining a set-up account see the steps ticked with what is there), Help me navigate guides on Account Brain, Add companies, Companies and Approvals, admin notice for research settings (UI_PATTERNS 9i).
- 2027-01-02 Get started walkthrough: a welcome pop-up for people new to an account, then each step's route through the real menu glows (module, then the page inside its pop-up; the menu button first on phones), a pop-up on each page says what it is and what to do, a bottom bar keeps the way on, and "That's everything" leads back to the card. Replaces the step guide boxes on Account Brain, Add companies, Companies and Approvals; "Add one company" keeps its box (UI_PATTERNS 9i). Also: the Account Brain notice no longer squeezes on phones.
- 2027-01-02 Welcome pop-up now opens once per account for everyone (not only people new there), with an intro video row (Watch opens the video in a new tab, Skip hides it).
- 2027-01-02 Welcome pop-up shows once per person, not once per account.
