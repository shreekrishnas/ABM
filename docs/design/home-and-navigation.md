# Home and navigation redesign

Status: built, December 2026. This file is the single reference for how the app's frame (the left menu) and the Home page look and behave, and for maintenance mode.

| Piece | Where it lives |
| --- | --- |
| Left menu (every page) | `src/components/shell/Shell.tsx` |
| Home page | `src/app/page.tsx` |
| Home charts (sparkline, company flow, 30-day activity) | `src/components/home/hm3.tsx` |
| Styles for both | `src/app/ab.css` (classes `ab-*` and `hm3-*`) |
| Colour and size tokens | `src/app/design.css`, block "Redesign 2026-12" (`--ab-*`) |
| Maintenance mode | `src/lib/maintenance.ts`, `src/proxy.ts`, `src/app/layout.tsx`, `src/app/maintenance/page.tsx` |

---

## 1. Design principles

1. **Quiet frame, colour for meaning.** The menu and cards are white and warm off-white with hairline borders. Colour is used only for data and status.
2. **Separate things look separate.** Each key number is its own card with space around it. Sections are introduced by a small heading and a thin rule. Nothing is boxed inside another box without a reason.
3. **Lead with what to do.** Under the key numbers, "Start here" lists at most three actions, each with a link that does the thing.
4. **Only real numbers.** Every figure is counted from recorded states and events. There are no targets, estimates or placeholder values. When there is nothing to show, the card says so in one line.
5. **Plain words.** Labels say what happened ("Held at readiness", "Research stopped on an error"). They never show internal names, codes or environment variables.
6. **Not generic.** A serif greeting (Instrument Serif) over a clean sans (Geist); one continuous funnel instead of disconnected bars; ranked bars instead of a donut.

### Colour

| Token | Light | Use |
| --- | --- | --- |
| `--ab-bg` | `#F6F6F2` | Page background |
| `--ab-surface` | `#FFFFFF` | Cards, menu popovers |
| `--ab-sb` | `#FBFBF9` | Left menu |
| `--ab-ink` / `-2` / `-3` | `#1D2420` / `#5B6560` / `#8F978F` | Text: primary, secondary, muted |
| `--ab-jade` / `-2` / `-soft` | `#129C77` / `#0E8463` / `#E3F4EC` | Primary data colour, links, "good" change |
| `--ab-mint`, `--ab-sage`, `--ab-sage-2` | `#7FD1B0`, `#CBEBDC`, `#A7DEC6` | Earlier funnel steps and stages |
| `--ab-lilac` / `-soft` / `-ink` | `#8E7BEF` / `#EFEBFD` / `#5F4BC9` | Second series (emails), decisions, Super Admin |
| `--ab-rose` / `-soft` / `-ink` | `#E36B93` / `#FCEAF0` / `#B9365F` | Problems: biggest drop, overdue, "bad" change |

Rules: no orange, no blue, no dark fills in the light theme. Dark theme still works when a person switches it on; every `--ab-*` token has a dark value.

### Type

- Greeting: Instrument Serif, 44px (34px on phones).
- Everything else: Geist. Card titles are 15px semibold, body text 13 to 14.5px, labels 12 to 12.5px.
- Key numbers: 36px, tabular figures.
- Font sizes come from `--ab-fs-*` tokens. The token check (`scripts/check-tokens.mjs`) fails the build on raw hex colours or px font sizes outside the token block.

### Shape and spacing

- Cards: 16px radius, 1px `--ab-line` border, very soft shadow. Hovering a clickable card lifts its border and shadow slightly.
- Page padding 36px (16px on phones); grid gap 20px; 12 columns.
- Chips: 22px tall, 7px radius, soft background with a darker text of the same hue.

---

## 2. Left menu (every page)

The menu is modelled on Attio: a quiet, flat list with small grey section headings, compact 30px rows and counts on the right.

From top to bottom:

1. **Client switcher.** The client's logo or initial, the client's name, and "Client workspace", "All my clients" or "Super Admin" beneath it. Clicking it opens a list of every client the person may open (with a tick on the current one), then "All together" (more than one client) and "All clients". This uses the existing switch-client action.
2. **Search** (`⌘K`) opens the command palette. The **+** button beside it opens the quick "New task" window.
3. **Home.**
4. **Engage:** Today, Approvals (count of what's waiting, as a green badge), Emails, Hand-offs (count), Deals, Tasks (count).
5. **Accounts:** Companies, People, Coverage\*, Signals\*.
6. **Prospecting:** All ways in, Upload CSV, Describe companies, Lookalikes\*, Website visitors, Market signals\*.
7. **Insights:** Program overview, Weekly report, What's working, Behind the scenes\*.
8. **Admin:** Overview, Integrations†, Account Brain, Settings, Team & Access†.
9. **Clients:** All clients (shown to people with more than one client, and to Super Admins).
10. **Super Admin strip** (Super Admin mode only): a "Super Admin mode" label and **Ask Vega** (`⌘J`).
11. **Footer:** the person's initials, first name and role. Clicking opens the account menu: name, email and clients; the Super Admin mode switch (for people allowed to use it); My settings; Integrations; Team & Access (Super Admin); Sign out. The panel button beside it folds the menu.

\* Extra pages: listed only when a Super Admin has switched extras on for the client (unchanged rule from `src/lib/nav.ts`).
† Super Admin pages: listed only in Super Admin mode and marked with a small shield.

Behaviour:

- The page you are on is highlighted (light grey row, jade icon). The top bar's trail still reads "Module › Page".
- **Folded menu:** icons only, 60px wide; module headings become thin dividers. The choice is remembered per browser (`abm-nav` in local storage, applied before paint).
- **Phones (≤ 860px):** a slim bar at the top with a menu button and the client name; the menu slides in from the left over a light scrim and closes on Escape, on the scrim, or on navigation.
- Because the menu lists every page, the old row of page tabs under the top bar was removed. The top bar keeps the trail, theme, background jobs and notifications.

---

## 3. Home

Order, top to bottom. Every card links to the records behind it.

### 3.1 Top bar and greeting

- Trail: `Client / Home`; on the right, background jobs, theme and notifications.
- Greeting in serif ("Good morning, Priya"), then one line: "Monday 14 December. **14 things are** waiting for you." with a live dot and "checked just now".
- Right side: Vega's core (Super Admins only) and **Export view** (the company flow as CSV).
- The first-time "Get started" checklist appears under the greeting until it is finished or dismissed.

### 3.2 Today: key numbers

Four separate cards, each with a label, the number, a 14-day trend line (hover shows the day's value) and one change badge against the 14 days before.

| Card | Number | Trend line counts | Change badge | Opens |
| --- | --- | --- | --- | --- |
| Waiting for you | Open approvals and decisions | Decisions opened per day | Rose when up (more waiting is worse) | `/review` |
| Qualified accounts | Companies that passed fit | Fit passes per day | Jade when up | `/accounts?flow=qualified` |
| Research complete | Companies with a research brief | Briefs written per day | Jade when up | `/accounts?flow=researched` |
| Open deals | Opportunities not won or lost | Opportunities created per day | Jade when up | Deals |

When the 14 days before had nothing, the badge says "New". When there is no change, it says "Same".

### 3.3 Start here

At most three rows, each a sentence with a coloured bar and a link:

1. **Rose: the biggest drop.** "23 engaged companies have stopped before the next step, handed to sales. This is where most companies stop." Opens those companies.
2. **Lilac: decisions getting old.** "3 decisions have waited more than 3 days." Opens Approvals. If none are old but some are waiting, it shows the waiting count instead.
3. **Jade: something going well, or new.** Research up X% in 14 days. If research is not up, today's recommendations; if there are none, companies imported this week.

If none apply, the card says "Nothing needs you right now."

### 3.4 Pipeline

**Company flow** (8 columns wide). One continuous funnel, with soft ribbons between the steps: Imported → Qualified → Researched → Contactable → Contacted → Engaged → Handed to sales → Opportunity.

- Bars deepen from sage to jade as companies move along. The step with the biggest drop is rose.
- On the right of each step: "−N stopped here" and "X% moved on". The biggest drop also says "biggest drop".
- Click a step to select it. Underneath, a panel shows "N stuck · *Step*, not yet *next step*", "See all N", and the first three companies with the reason each stopped ("Paused", "Stopped on an error", "Blocked at a check", "Not reached yet", and so on). These reasons come from `companyFlow()` in `src/lib/command-center.ts`. Clicking a company opens it in the side panel.

**Waiting for you** (4 columns).

- Total count chip.
- A 3-part bar showing ages: today (jade), 1 to 3 days (lilac), older (rose).
- The five oldest items: kind, title, description and age (older than 3 days in rose). Each opens in the side panel.
- Footer: "Oldest first" and "Open approvals".

### 3.5 Activity

**Last 30 days** (8 columns).

- Two large numbers above the chart, "Companies added" and "Emails sent", each with its change against the 30 days before. Click either number to show or hide its series. At least one series stays on.
- Chart: companies added as jade bars per day; emails sent as a lilac 7-day trend line with a soft fill; a dashed line for the daily email average, with a label.
- Hovering shows the day with both values. Every label is HTML, so nothing stretches at any width.

**Companies by stage** (4 columns).

- One stacked bar for the whole.
- A ranked list underneath: a dot, the stage name, a bar proportional to the largest stage, the count and the share.
- Stages: Not contacted, Aware, Engaged, Ready for sales, Opportunity, Customer, Watching, Recycled, Ruled out. Only stages that have companies are shown.
- Each row opens the companies list filtered to that stage.

**Needs attention** (6 columns). The five most urgent items from the command centre: hand-off overdue, needs a fresh version, research keeps failing, reply needs a person, sending stopped (bounces), possible blocker, rule out, outreach paused, research stopped on an error, task overdue.

- A left bar and a chip show the tone: rose for risk, lilac for warning, jade for information.
- Each row shows the detail and how long ago it happened.

**Research finished by week** (6 columns).

- Headline: this week's count, the 6-week average and the total.
- Six horizontal bars, with the current week in jade and a dashed marker at the average.

### 3.6 Companies

**Recently updated companies** (full width).

- Filters: Today / 7 days / All time, and All / Stopped. Both are kept in the address.
- Columns: Company (initials, name, domain), Tier, Status chip (Researching, Awaiting approval, Draft ready, Researched, New), Journey (8 small segments: passed, current, not yet), Last event (rose when stopped), Owner, Updated.
- Click a row to preview the company in the side panel; open it fully from there. The keyboard list controls still work.

**Get companies in.** Four tiles: Upload a CSV, Describe companies, Find lookalikes (only when extras are on) and Website visitors, plus "All ways in".

### 3.7 Responsive

| Width | Layout |
| --- | --- |
| ≥ 1281px | 4 key-number cards in a row; Pipeline and Activity in two columns (8 + 4, 6 + 6) |
| 1181–1280px | Key numbers 2 × 2 |
| ≤ 1180px | Every card full width; ways in 2 × 2 |
| ≤ 860px (phones) | Slide-in menu, no top bar on Home, smaller greeting and numbers, short funnel labels ("−12"), the table keeps Company / Status / Updated, ways in stacked |

Motion is limited to hover states, the live dot and the menu sliding in. All of it is turned off under "reduce motion".

---

## 4. Maintenance mode ("Updates are being done")

Use it while changes are being deployed, so people know something is going on and don't think the app is broken.

**Switch on:** set `MAINTENANCE_MODE=true` in the deployment's environment variables, then redeploy (on Vercel: Project → Settings → Environment Variables).
**Switch off:** remove the variable or set it to anything else, then redeploy.
**Optional:** `MAINTENANCE_MESSAGE` replaces the main sentence on the screen.

While it is on:

| Who | What they see |
| --- | --- |
| Signed-out visitors | The sign-in page, with the note: "Updates are being done right now. The app will open again as soon as they're finished." |
| Signed-in people who are not Super Admins | Every page sends them to `/maintenance`, a calm card: "Updates are being done", the message, "You don't need to do anything…", and Sign out. The card checks every minute and opens the app by itself once the mode is off. Their actions, other writes and app API calls get a 503 "maintenance" reply, so nothing changes underneath the update. |
| Super Admins (the people making the updates) | The whole app as normal, with a lilac banner at the top of every page: "Maintenance mode is on. Only Super Admins can open the app; everyone else sees 'Updates are being done'." |
| Public API (`/api/v1`) and scheduled jobs | Unchanged. They don't use sign-in sessions. |

Where it is enforced:

- **`src/proxy.ts`** checks before any page or action runs: it looks up whether the signed-in person can be a Super Admin, and redirects or refuses everyone else.
- **`src/app/layout.tsx`** loads no private data for people who are held, and draws the updates screen.
- **`src/app/maintenance/page.tsx`** sends people back to Home once the mode is off.

---

## 5. Checks

- `npx tsc --noEmit`: types.
- `node scripts/gate.mjs`: the token check plus the rule tests. The build runs this.
- `npx vitest run`: the database tests.
- `npm run test:e2e`: browser journeys. Their selectors follow the new menu (`.ab-sb`, `.ab-ni.on`, `.ab-grp .ab-h`) and the new Home (`.hm3-kpi`, `.hm3-tbl`, `.hm3-q`).
