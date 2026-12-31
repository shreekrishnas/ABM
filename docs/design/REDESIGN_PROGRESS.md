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
| Rail navigation (88 px / 225 px / phone drawer) | ☑ | Workspace menu holds client switch, Super Admin, appearance, settings, sign out. "Saved" records not built yet (no saved-records data exists) |

## Batches 1–9

| # | Pages | Status |
|---|---|---|
| 1 | Home, Companies, Company record | ☐ |
| 2 | People, Person record, Coverage, Signals | ☐ |
| 3 | All ways in, Upload CSV, Describe, Lookalikes, Website visitors, Market signals | ☐ |
| 4 | Today, Approvals, Emails, Hand-offs, Deals, Tasks | ☐ |
| 5 | Program overview, Weekly report, What's working, Behind the scenes | ☐ |
| 6 | Admin overview, Integrations, Account Brain, Settings, Knowledge | ☐ |
| 7 | Seller pack editor, Team & Access, Client settings, Clients | ☐ |
| 8 | Vega, My settings, Component kit, Login | ☐ |
| 9 | Other screens (update screen, not-found, error, print views, peeks, dialogs) | ☐ |

All pages already carry the v7 colours, type and section style from Batch 0; batches 1–9 give
each page its own v7 layout and check every feature, metric and action is still there.

## Decisions

- Colours: v7 palette with copper accents and dark-ink main button (approved).
- Reference: cleaned copy + screenshots in `design/reference/`, outside the build and outside git.
- Scoring, qualification rules, data and permissions: unchanged.
