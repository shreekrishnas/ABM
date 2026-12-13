# Insights: Home (review), Program overview, Weekly report, What's working, Behind the scenes

Tags: **[V]** visual, **[S]** structural, **[F]** functional UX. See [README](./README.md).

**Your guidance applied.** Home and Program overview serve different jobs, so some repetition between them is acceptable.
- **Home:** "what do I do now?"
- **Program overview:** "how is the program performing, and where is it stuck?"

The test I used is not "does this number appear elsewhere". It is: **does this element help this page's job?**

---

## 1. Home (`/`) — review of the version shipped in 56269c7

### Purpose
The first screen after login: what needs me, what changed, and where to go.

### Today's layout (about 2,300px)
1. Greeting
2. 4 tiles with sparklines (Waiting for you, Qualified, Research complete, Open deals)
3. "Start here" (3 sentences)
4. Pipeline: company flow bars, plus a "Waiting for you" list
5. Activity: last 30 days chart, companies by stage
6. Needs attention, research by week
7. Recently updated companies table
8. Get companies in

### Problems
1. **"Waiting for you" appears 3 times:** tile, Start here, and a list (X1).
2. Below the first screen, Home becomes a second Program overview: flow, stage mix, 30-day chart, research by week. These are analysis, not "what now".
3. **The same for every role.** A rep sees program-wide numbers rather than their own work.

### Proposed
```
┌ Good evening, Asha · Sunday 13 Dec                                 ┐
│ 31 things waiting for you · 2 replies need an answer · 1 hand-off  │
├────────────────────────────────────────┬───────────────────────────┤
│ START HERE (ranked, max 5, inline)     │ YOUR NUMBERS (role-aware) │
│ 1 Reply from Priya (Kaveri) · 2h  [▸]  │ Rep: my accounts, replies,│
│ 2 23 drafts to approve        [Review] │ meetings this week        │
│ 3 Hand-off Coastal · 3h left  [Open]   │ Manager: waiting, qualif.,│
│ …                                      │ research, open deals      │
├────────────────────────────────────────┴───────────────────────────┤
│ COMPANY FLOW (compact, one row)  Imported 51 → … → Opportunity 2   │
│                                       Full picture in Program overview ▸ │
├─────────────────────────────────────────────────────────────────────┤
│ RECENTLY UPDATED COMPANIES (Mine | All, 7 rows)                     │
└─────────────────────────────────────────────────────────────────────┘
```
- **Make "waiting" one thing:** a sentence in the header, plus the ranked "Start here" list with inline actions. The duplicate "Waiting" list and the tile go. **[S]**
- **Role-aware numbers:**
  - Reps see their own work.
  - Managers see the program.
  
  This uses existing role checks and owner data. **[F]**
- **Company flow stays, in compact form** (one row), as a pointer into Program overview. The 30-day chart, stage mix and research-by-week **stay on Program overview only**. **[S]**
- "Get companies in" goes into Start here when nothing is imported recently. Otherwise it's removed.

### Acceptance
- [ ] Home fits in about 1.5 screens at 1440×900.
- [ ] The top 3 actions can be done or opened from the first screen.
- [ ] A rep's numbers count only their accounts.

---

## 2. Program overview (`/overview`)

### Purpose
The full picture of program performance. Users:
- **Managers and Owners** (weekly reviews, client conversations)
- **Super Admin** (across clients)

This page **should stay comprehensive.**

### Today's layout (about 1,900px)
1. Header: Run scheduler, Process new companies
2. 6 tiles: Target companies, Sales ready, Pipeline influenced, Reply rate, Needs a person, Spend to date
3. Buying-stage funnel, plus active companies by priority (donut)
4. Engagement points over 30 days, plus where companies stopped
5. Hottest accounts table, plus "Waiting on a person"
6. Recent pipeline decisions

### Problems
1. **There's no narrative.** The order is "charts as they fit", not a story. Reading it as a manager means: are we reaching enough? are they engaging? where are they stuck? what's it producing? at what cost?
2. **"Waiting on a person" is a work queue, not a performance view.** It's also already on Home and Approvals.
3. **The header has operational buttons** (Run scheduler, Process new companies) on an analysis page. Managers can press them by accident.
4. **There's no period control.** Every widget uses its own window (30 days, all time).
5. The donut for priority holds 3 values; a bar is easier to read.

### Proposed layout: a story in four chapters, with one period selector
```
┌ INSIGHTS · Program overview          Period [Last 30 days ▾]  ⋯ (Run…) ┐
│ 49 target companies · 2 sales ready · $42k influenced · $20.93 spent    │
├ 1 REACH ───────────────────────────────────────────────────────────────┤
│ Target companies 49 │ Contactable 38 │ Needs a person 31 ▸             │
│ Buying-stage funnel (bars)               │ Priority mix (stacked bar)  │
├ 2 ENGAGEMENT ──────────────────────────────────────────────────────────┤
│ Reply rate 40% │ Engagement points 30d chart │ Hottest accounts (5)    │
├ 3 WHERE IT STOPS ──────────────────────────────────────────────────────┤
│ Where companies stopped (bars, click → filtered Companies)            │
│ Recent pipeline decisions (8)                         All decisions ▸ │
├ 4 RESULTS & COST ──────────────────────────────────────────────────────┤
│ Sales ready 2 │ Pipeline influenced $42k │ Spend $20.93 · $0.43/company │
└────────────────────────────────────────────────────────────────────────┘
```
- **Four chapters** (Reach, Engagement, Where it stops, Results & cost). Each has its own tiles and the charts that explain them. In total that's **6 or more tiles, placed where they mean something**, not one row. **[S]**
- **One period selector** for every widget that supports it. Widgets that can't follow it say so ("all time"). **[F]**
- **"Waiting on a person" becomes a count with a link** ("Needs a person 31 ▸") in Reach. **[S]**
- **Run scheduler and Process new companies move into ⋯** (same permissions). **[S]**
- **Every chart is clickable** through to the filtered list (Companies, filtered by stage or by stop reason). **[F]**
- Priority donut becomes a stacked bar. **[V]**

### Alternatives
| Option | Verdict |
| --- | --- |
| A. Keep the dashboard grid, tidy it up | Easy, but still no reading order. |
| B. Tabs per chapter | Hides the overview; the manager wants it all on one page. |
| C. One page in chapters + period | **Chosen.** |

### Acceptance
- [ ] Every number and chart from today is kept.
- [ ] Changing the period updates every widget that supports one.
- [ ] Each chart bar opens the matching filtered list.

---

## 3. Weekly report (`/overview/weekly`)

### Purpose
This week on one page, to print or share with the client. Users: **Manager**, and the **client** as reader.

### Today's layout (about 3,300px)
1. 6 tiles
2. "Top accounts to work on": 10 long entries, each with Why now / Who to contact / Next step
3. "What research found this week" (a long bullet list)
4. Companies on the website
5. Drafts waiting

### Problems
1. **Ten entries of dense text, each about 180px**, take up most of the report. The reader can't skim them.
2. **"What research found" is a raw dump** of every company's facts.
3. There's no **summary paragraph or "what changed vs last week"**, which a client report needs most.
4. Print layout follows the screen, so it breaks across pages.

### Proposed
```
┌ This week: 6 – 13 Dec 2026                    [Print / PDF] [Copy link] ┐
│ SUMMARY  51 added (+12 vs last week) · 33 researched · 15 sent · 6 replies│
│ "Three accounts moved to Engaged; Coastal Cement is ready for a call."   │ ← built from data, no AI
├──────────────────────────────────────────────────────────────────────────┤
│ TOP ACCOUNTS (table, 10)  Company · Why now (1 line) · Contact · Next ▸  │
│   ▸ expands to the full Why now / Who / Next                             │
├──────────────────────────────────────────────────────────────────────────┤
│ RESEARCH HIGHLIGHTS  grouped by company, top 3 facts each, "+12 more"    │
│ ON THE WEBSITE  ·  DRAFTS WAITING                                        │
└──────────────────────────────────────────────────────────────────────────┘
```
- **Summary line with week-on-week change.** It's a templated sentence from existing counts; no AI (AI stays off). **[F]**
- **Top accounts become a compact table** that expands per row. In print, every row is expanded. **[S]**
- **Research highlights are capped** at 3 facts per company, with "show all". **[S]**
- **A print stylesheet:**
  - page breaks between sections
  - no app chrome
  - A4 and Letter **[V]**

### Acceptance
- [ ] Prints cleanly on A4 within about 4 pages, for the sample data.
- [ ] All of today's content is still reachable (expand or show all).

---

## 4. What's working (`/analytics`)

### Purpose
The learning loop: what the team approves, what gets replies, where companies stop, and what it costs. Users: **Owner and Manager**, tuning the Brain and the sending strategy.

### Today's layout (about 2,700px)
The page has about 14 widgets:
- 4 tiles (approval rate, approved without edits, cost per email, time to decide)
- from company to approved email (funnel)
- why companies stop
- use cases the team approves
- emails the team approves
- why emails are rejected
- website visitors
- 4 spend tiles
- emails & replies chart
- reply types donut
- reply rate by angle
- LinkedIn conversations
- results by tier
- spend by stage

### Problems
1. **Widgets mix three questions** with no grouping:
   - "Is the AI drafting well?"
   - "Is outreach working?"
   - "What does it cost?"
2. **"Why companies stop" and "website visitors" duplicate** Program overview and Prospecting.
3. **No guidance on what to change.** The page shows numbers but doesn't link them to the Brain setting that moves them (angles, use cases).

### Proposed
- **Three sections, as page tabs:**
  - **Drafting quality:** approval rate, edits, rejection reasons, use cases, email shapes.
  - **Outreach results:** emails & replies, reply types, reply rate by angle, LinkedIn, results by tier.
  - **Cost:** spend tiles, spend by stage, cost per approved email.
  
  Each tab has its own tile row (4–5 tiles, as many as needed). **[S]**
- **Each table row that maps to a Brain setting gets an "Adjust in Account Brain ▸" link** (for example, the angle row links to the angle in the Brain). **[F]**
- **"Why companies stop" stays on Program overview** and links from here. Website visitors move to the Prospecting › Website visitors header. **[S]**
- The period selector is shared with Program overview. **[F]**

### Acceptance
- [ ] Every metric from today is kept and lives in exactly one tab (or is linked).
- [ ] Angle and use-case rows link to the matching Brain section.

---

## 5. Behind the scenes (`/pipeline`) (extra page)

### Purpose
Check that the research engine is healthy. Users:
- **Owner and Super Admin:** quality and debugging.
- Sceptical **Managers:** "why was this company ruled out?"

### Today's layout (about 2,100px)
1. 12 research-quality tiles
2. The thirteen steps (a grid of 13 cards)
3. Step detail (the selected step's control rule, stops and recent blocks)
4. Readiness outcomes table
5. Field status legend

### Problems
1. **12 tiles at equal weight.** Several show "—" or 0 with "Too little data". A health check needs **pass/fail against targets**, not raw numbers.
2. The 13-step grid plus a separate detail panel below means **select, then scroll**.
3. Field status is a glossary placed as content.

### Proposed
```
┌ INSIGHTS · Behind the scenes          [Run scheduler] [Process new] ┐
│ Research health: 9 of 12 checks on target · 3 need data             │
│ ✓ Source-to-claim accuracy  ✓ Facts with an event date  ✕ Links…    │ ← checks list, target shown
├──────────────────────────┬──────────────────────────────────────────┤
│ STEPS (vertical, 13)     │ STEP 10 · Ready to email?                │
│ 1 Import        51       │ Control rule · Pass/Block/Stop counts    │
│ …                        │ Recent blocks (with links)               │
│ 10 Ready to email 24 ●   │ Readiness outcomes (this step only)      │
└──────────────────────────┴──────────────────────────────────────────┘
Field status legend → ⓘ popover
```
- **Health checks as a pass/fail list** against the existing targets ("Target …" text is already in each tile). **[S]**
- **Steps as a vertical list with a detail pane alongside.** Selecting a step needs no scrolling. **[S]**
- The glossary becomes a popover. **[S]**
- On this page the operational buttons stay in the header: it's the right place for them (Owner and Super Admin only, as today).

### Acceptance
- [ ] Every tile value, step, block and outcome is kept.
- [ ] Choosing a step updates the detail pane without the page scrolling.
