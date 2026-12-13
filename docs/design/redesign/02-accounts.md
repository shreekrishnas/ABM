# Accounts: Companies, Company record, People, Person record, Coverage, Signals

Tags: **[V]** visual, **[S]** structural, **[F]** functional UX. See [README](./README.md).

---

## 1. Companies (`/accounts`)

### Purpose and users
Find, segment and act on target companies. In ABM this is the core working list. Users:
- **Manager**: segmenting, assigning owners, setting priority, re-researching in bulk.
- **Rep**: "my accounts, hottest first".
- **Viewer**: browsing.

Decisions made here: who to work, who owns what, which priority, what to research again, which list to export.

### Today's layout
```
┌──────────┬──────────────────────────────────────────────────────────┐
│ FILTERS  │ [⌕ search] [Views▾] 51 companies [Import][+Add][⤓][↻]   │
│ Industry │ [All 51][Unaware 23][Aware 15][Engaged 2][Opp 2]…        │ status chips
│ [▾]      │ ☐ Company        Industry Employees Technology Intent Source Contacts Last │
│ Technol. │ ☐ ▣ Sahyadri…   beverages 32500   SAP ECC +1  44    q4-…   6   13 Dec │
│ [▾]      │ …                                                        │
│ … 11     │ (bulk row appears inside the table when ticked)          │
│ selects  │                                                          │
│ + range  │                                        1–50 of 51 [Next] │
└──────────┴──────────────────────────────────────────────────────────┘
```
There is no page title, just a hidden heading.

### Problems
1. **No header or context.** The page opens straight into controls; there's no title, no sense of the segment you're in, and the main action ("Add company") is one of six small buttons.
2. **The filter sidebar is useful but crude:** 12 ungrouped drop-downs of the same weight. Priority and Status (the most used) sit 8th and 9th. There's no way to fold it away.
3. **The table leads with firmographics** (industry, employees, technology, source) and leaves out the ABM state: priority tier, buying stage, owner. The two things a seller sorts by (priority, intent) are a narrow number column or absent.
4. **Saved views hide in a drop-down**, while built-in views ("Top priority", "Hot intent", "No people yet", "Customers") are the natural tabs.
5. **The bulk bar has eight actions in one row** and appears inside the table, so it pushes rows down.
6. No "Mine" (X10).

### Proposed layout
```
┌ ACCOUNTS · Companies                          [Import] [+ Add company] ⋯ ┐
│ Every target company, where it stands and who owns it.                   │
├──────────────────────────────────────────────────────────────────────────┤
│ All 51 │ Top priority 32 │ Hot intent 17 │ No people yet 4 │ + saved…    │ views
│ [≡ Filters 2] ⌕ Search   Owner [Mine▾] Priority [Any▾] Stage [Any▾]   ⚙ │ quick filters
│ Industry: Cement ✕  Intent ≥ 60 ✕  Clear all                             │ chips
├──────────────┬───────────────────────────────────────────────────────────┤
│ FILTERS   ⟨  │ ☐ Company         Priority  Stage     Intent  Owner  Updated │
│ ▾ Fit        │ ☐ ▣ Sahyadri Bev.  Top · 90  ▰▰▰▱▱▱▱▱  Hot 95  Maya   2h     │
│  Industry    │      sahyadribev.in · beverages · 32.5k                     │
│  Size        │ ☐ ▣ Coastal Cement Top · 88  ▰▰▱▱▱▱▱▱  Warm 61 Arjun  1d     │
│  Location    │ …                                                          │
│  Technology  │                                                            │
│ ▾ Program    │                                                            │
│  Status      │                                                            │
│  Campaign    │                                                            │
│ ▸ Source     │                                                            │
│ ▸ Signals    │                         ┌ 3 selected · Owner▾ Priority▾ Re-research · More ▾ · ✕ ┐
└──────────────┴───────────────────────────────────────────────────────────┘
```
- **Header with a title, one line and the two primary actions.** Export, Refresh and "Show columns" go into ⋯. **[S]**
- **Views as tabs:** All, plus the built-in views, plus saved views (with counts). "Save view" sits at the end of the row. **[S][F]**
- **Quick filters in the toolbar** for the three most used: Owner (Mine / anyone / none), Priority, Stage. They apply instantly. **[S][F]**
- **A collapsible advanced-filter sidebar** (your preference) with every existing filter grouped:
  - **Fit:** industry, size, location, technology
  - **Program:** status, priority, owner, campaign
  - **Source:** source, import list
  - **Signals:** minimum intent, progress
  
  Each option shows its count. Groups fold. The sidebar opens with "≡ Filters" (badge = active count) and remembers open or closed per person. Default: open at ≥1440px, closed below. **[S][F]**
- **Columns lead with ABM state:** Company (name, with domain, industry and size as its second line), Priority (tier and score), Stage (the journey bar), Intent (word and score, colour for hot), Owner, Updated. Technology, source and contacts are available from ⚙ Columns. **[S]**
- **Bulk bar floats at the bottom** with the main actions (Owner, Priority, Re-research); the rest sits under "More". **[S]**
- The map view stays as a second view (Table / Map), via ⚙.

### Alternatives considered
| Option | Verdict |
| --- | --- |
| A. Popover only (my earlier proposal) | Rejected, as you said: advanced filtering takes too many clicks. |
| B. Permanent sidebar as today | It works, but costs about 230px on every visit even when not filtering. |
| C. Quick filters + collapsible grouped sidebar | **Chosen:** common filters take one click, advanced ones stay one click away, and you get the space back when not filtering. |
| D. Query-builder ("Industry is … AND …") | Powerful, but too heavy for the current filter set; reconsider if filters exceed about 20. |

### Component changes
| Component | Change |
| --- | --- |
| Hidden h1 | Real header **[S]** |
| FilterPanel (12 selects) | Grouped, collapsible sidebar with counts; Owner, Priority and Stage also in the toolbar **[S][F]** |
| Status chips | Status stays as a filter; the view tabs become built-in and saved views **[S]** |
| SavedViews drop-down | View tabs with "Save view" **[S]** |
| Table columns | Reordered around ABM state; column picker **[S][F]** |
| Bulk row | Floating bulk bar **[S]** |

### Workflow gains
- "My hot accounts" takes 2 clicks (Mine, Hot intent), down from 4 or more drop-downs.
- The table answers "who should I work" at a glance.

### Responsive
- ≥1440px: sidebar open by default.
- 1181–1439px: sidebar closed by default, opens over the table.
- Phone: the sidebar is a full-screen sheet; rows become cards (name, stage bar, intent, owner); the bulk bar sits fixed at the bottom.

### Acceptance criteria
- [ ] Every existing filter, sort, view, bulk action and export still works; the address still carries all state (shareable).
- [ ] Owner, Priority and Stage can be changed without opening the sidebar.
- [ ] The sidebar's open state persists per person; when it is closed the table uses the full width.
- [ ] Phone: no horizontal page scroll; the filters sheet opens and applies.

---

## 2. Company record (`/accounts/[id]`)

### Purpose and users
Everything about one target account: should we pursue it, why now, who to contact, what's next, and the evidence. Users:
- **Rep**: prepare outreach or a call; act on the next step.
- **Manager**: check quality, decide on rule-outs, assign.
- **Viewer**: understand the account.

### Today's layout (Overview tab, ~4,500px at 1440 wide)
```
Header: name, stage, tier, facts, origin  [Run pipeline][Re-research][Hand off][Add task]
Tabs: Overview · Buying group 17 · Drafts 1 · Activity & notes 1 · More▾
[At a glance: Worth pursuing? | Why now | Who to contact | Next step]       ← 1
[Priority][Fit][Intent][Engagement][Evidence][Progress][Outreach]  7 cells   ← 2
Why now (bullets + sources) │ Next best action (again), tech stack, tags     ← 3
Signal timeline (chart)                                                      ← 4
Company profile: revenue table, competitors table, funding, tech, board      ← 5
What we know (sourced facts, ~15 cards) │ Account summary, Why fit 93,       ← 6
                                         Negative news, Research plan        
Inferences                                                                   ← 7
```
Buying group tab (~4,400px): 3 tiles + roles donut, network map, stakeholders list, buying-group plan, people table. The same people appear **five ways**.

"Account settings" (owner, tier and other edits) sits in **More › Deals & tasks**.

### Problems
1. **Repetition (X5, X9).** "Why now" appears in the glance, in the Why now block and in the summary. "Next step" appears in the glance and again as "Next best action". Fit appears in the score strip and in the Why fit card.
2. **Length.** Seven stacked blocks; the sourced facts (the evidence a careful rep needs) start around 2,300px down.
3. **Scores are a flat strip of 7 equal cells.** Priority, fit, intent, engagement and evidence are kept separate on purpose, which is right, but none of them is linked to what it means for action.
4. **Account settings are hard to find** (under More › Deals & tasks).
5. **Buying group shows the same people 5 ways** and takes about 4,400px.
6. **The header has 4 equal buttons.** "Run pipeline" and "Re-research" are operational; "Hand off" is a serious, rare action, yet it sits beside them at equal weight.
7. A blocker or a stopped state shows as a banner, but the next step for a healthy account is in a glance cell, so the "what's next" signal moves around.

### Proposed layout
```
┌ Companies › Kaveri Foods ───────────────────────────────────────────────┐
│ ▣ Kaveri Foods                                      [Add task] [▶ Next step] ⋯ │
│   kaverifoods.com ↗ · fmcg · Mumbai · 21,000 people · LinkedIn ↗          │
│   Aware · Top priority · Owner Arjun Rao · Outreach paused until 11 Feb   │
│   Added ▰ Researched ▰ Drafted ▰ Emailing ▰ Engaged ▱ Hand-off ▱         │
├───────────────────────────────────────────────────────────────────────────┤
│ ╔ NEXT STEP ════════════════════════════════════════════════════════════╗ │
│ ║ Daniel DSouza agreed to a call on LinkedIn: continue that thread.     ║ │
│ ║ Why: … (sources ↗)                         [Open conversation ▸]      ║ │
│ ╚═══════════════════════════════════════════════════════════════════════╝ │
├ Overview │ Buying group 17 │ Research │ Outreach 1 │ Activity 14 │ Deals & tasks │ More ▾ ┤
├──────────────────────────────────────────────┬────────────────────────────┤
│ WORTH PURSUING?  Strong fit                   │ SCORES                     │
│ Fit 93/100: industry ✓ size ✓ trigger ✓ …     │ Priority 86  ● I93 F93 V57 │
│                                               │ Fit 93 · Intent 93 hot     │
│ WHY NOW (sourced)                             │ Engagement 2/70            │
│ • Daniel DSouza agreed to a call … ↗ confirmed│ Evidence 5 ✓ · 4 ? · 0 ✕   │
│ • Selected an SAP S/4HANA partner … ↗ 18 Nov  │                            │
│                                               │ WHO TO CONTACT             │
│ SIGNAL TIMELINE  (90d)  ▁▃▅▇                  │ Arjun Malhotra · COO · DM  │
│                                               │ 17 people · 8 groups ▸     │
│ LATEST ACTIVITY (5)            All activity ▸ │                            │
│ • Reply → Disqualified · Priya · 12d          │ DETAILS                    │
│ …                                             │ Tech: SAP ECC, S/4HANA …   │
│                                               │ Negative news: none found ✓│
│                                               │ Added via CSV · 13 Dec     │
│                                               │ Owner Arjun ✎ · Tier ✎     │
└──────────────────────────────────────────────┴────────────────────────────┘
```
- **Header:** the journey bar under the facts. Status chips: stage, tier, owner and outreach eligibility (the "Outreach" cell today). Primary button: **"Next step"**, which does whatever the next step is (decide a blocker, continue, review drafts, research again). Run pipeline, Re-research and Hand off go into ⋯ (Hand off keeps its confirmation). **[S][F]**
- **One "Next step" card** under the header on every tab. It merges the blocker banner, the stopped banner, the glance's "Next step" and "Next best action", in that priority order. Rose when blocked, olive when stopped, jade otherwise. **[S]**
- **Overview, main column:**
  - Worth pursuing? (verdict, with fit reasons folded in)
  - Why now (with sources)
  - Signal timeline
  - Latest activity (5 items)
  
  These are the decision content, in reading order. **[S]**
- **Overview, right rail:**
  - Scores as a compact list (separate, with tooltips explaining each)
  - Who to contact (top person, plus a link to the buying group)
  - Details (tech, keywords, negative news, origin)
  - Owner and tier, editable inline, which moves the existing "Account settings" fields here **[S][F]**
- **Tabs:**
  - **Research:** "What we know" (sourced facts, with their flag and correct tools), Company profile (financials, competitors, funding, board), Inferences, Research plan, and "How it was researched". Everything evidence-related in one place. **[S]**
  - **Outreach:** drafts and sent emails, formerly "Drafts". **[S]**
  - **Activity:** signals, notes and the timeline in full.
  - **Deals & tasks:** deals and tasks; account settings move to the rail and the ⋯ menu.
  - **More:** Imported data, Audit trail.

**Buying group tab, redesigned**
```
┌ 17 people · 8 of 9 groups covered · Missing: Risk ⚠   [Find missing ▸] ┐
│ View: [Map] [Table]                  Role ▾  Status ▾                   │
├──────────────────────────────────────────────┬──────────────────────────┤
│ MAP by function (network today)              │ OUTREACH PLAN            │
│ Board 2   ● Meera Iyer  ● Anil Kapoor        │ Paused until 11 Feb …    │
│ IT 1      ● Priya Raman  DM                  │ Next: Vikram Nair (DM)   │
│ Finance 2 ● Vikram Reddy ● Vikram Nair       │ 1 Priya Raman  engaged   │
│ …  (click a person → side panel)             │ 2 Vikram Nair  planned   │
│                                              │ 3 Arjun Malh.  planned   │
└──────────────────────────────────────────────┴──────────────────────────┘
```
- **One primary view (Map by function)** with a switch to Table (the field-status table, unchanged). The roles donut becomes the one-line summary at the top. The stakeholders list folds into the map: missing groups are shown as empty rows, "Find missing groups" is a button. The plan becomes the right rail. **[S]**
- Nothing is lost: every person, status, role and plan step remains.

### Alternatives considered
| Option | Verdict |
| --- | --- |
| A. One long page with a sticky section index | Keeps everything visible, but stays 4,500px long and still repeats. |
| B. A dossier layout: left index, center content, right facts | Good for research-heavy readers, too heavy for reps. |
| C. Summary Overview + evidence in Research | **Chosen:** the Overview answers "should I and what next" in one screen; evidence is one tab away and complete. |

### Workflow gains
- Next step and its action are above the fold on every tab.
- Overview drops from about 4,500px to about 1,400px.
- Owner and tier are editable in place.
- Buying group drops from about 4,400px to about 1,200px, with no data removed.

### Responsive
- Desktop: 8 + 4 columns.
- ≤1180px: rail under the main column; Next step stays at the top.
- Phone: header compressed (name, stage, chips, journey bar); Next step card; tabs scroll horizontally; the map becomes a grouped list.

### Acceptance criteria
- [ ] At 1440×900 the Next step card and its action are visible without scrolling, on every tab.
- [ ] Every fact, score, card and action on today's page is reachable (checked against a list of today's components).
- [ ] Flagging, correcting and restoring facts work as today (Research tab).
- [ ] Owner and tier edits from the rail use the existing account update action and permissions.
- [ ] Buying group: every person appears in Map and Table, with the same statuses as today.

---

## 3. People (`/people`)

### Purpose and users
Where every prospect stands in their LinkedIn and email journey; bulk-log LinkedIn steps. Users:
- **Rep**: who to nudge.
- **Manager**: the journey funnel.

### Today's layout
4 tiles (People, Connected, Replied, Meetings). **Board view** with 8 lanes (Not contacted … Parked) that runs off the right edge. **List view** adds a stage bar with chips, a filter form (search, campaign, sender, stage, call) with a **"Filter" submit button**, and an 11-column table with Edit, Delete and Call icons per row. Bulk update works only when one campaign and one sender are chosen.

### Problems
1. **The board's 8 lanes overflow** at 1440px; Meeting, Opportunity and Parked are off-screen.
2. **The filter form needs a submit press**, unlike every other list.
3. **11 columns**, with email and phone in small monospace; the "Next suggested action" column (the most useful one) is squeezed.
4. **The bulk update constraint is hidden** in a grey line ("Filter by one campaign and one sender…").
5. Tiles and the stage bar both show the funnel.

### Proposed layout
```
┌ ACCOUNTS · People                                  [Import] [Export] ⋯ ┐
│ 475 people · 134 connected (28%) · 105 replied · 30 meetings           │ status line replaces 4 tiles
│ Board │ List      Campaign [All▾] Sender [All▾] Stage [Any▾]  [Mine▾] ⌕ │
├────────────────────────────────────────────────────────────────────────┤
│ BOARD: lanes fit the width, ← → to scroll lanes; collapsed lanes for   │
│ empty / Parked: "Parked 12 ▸"                                          │
│ LIST: ☐ Person · Company │ Stage (badge) │ Last engagement │ Next action │ Call │
└────────────────────────────────────────────────────────────────────────┘
  Ticked + one campaign + one sender → bulk bar: "Mark as… [Connection sent ▾] date [✓]"
  Ticked without them → bulk bar explains: "Pick a campaign and sender to log steps"
```
- The tiles become a **status line** (the same four numbers). The stage bar in List view becomes the Stage filter. **[S]**
- **Filters apply instantly**; the submit button is removed. **[F]**
- **Board:** lanes sized to fit, empty and Parked lanes collapsed, lane headers sticky. **[S][V]**
- **List: 5 core columns**:
  - Person (name, title, company)
  - Stage
  - Last engagement
  - Next action
  - Call
  
  Email and phone show on hover or in the side panel. Row actions (Edit, Call, Delete) go into ⋯ per row. **[S]**
- The bulk bar states the campaign and sender rule **at the moment it applies**. **[F]**

### Acceptance criteria
- [ ] All 8 lanes are reachable without the page scrolling sideways; lane totals are visible.
- [ ] Filters apply without a submit button; the address keeps them.
- [ ] Bulk update behaves exactly as today (same rule, same action).

---

## 4. Person record (`/people/[id]`)

### Purpose and users
One prospect's whole story and the next step with them. Primary user: **Rep**.

### Today's layout and assessment
A header (name, role, company, tags, contact links, then Add task, Edit, Delete), 4 tiles (Journey stage, Messages sent, Replies, Last touch), tabs (Activity, Research & drafting log, LinkedIn), an About rail and a Website visits card. This is **already a good record layout**.

### Problems
1. **The LinkedIn tab hides the most frequent rep action** ("Log activity", "Set stage") inside a tab, under a 4-cell grid.
2. The four tiles are partly redundant: stage and last touch are header facts; messages and replies could be one line.
3. There's **no "Next step" equivalent** (the next suggested action exists in data).

### Proposed changes
- Header gains a **Next step** line, using the existing `nextAction` (for example "Send first follow-up · due today"), and a **"Log LinkedIn step"** button that opens the existing form in a panel. **[S][F]**
- Tiles become a header fact row: Stage, Messages, Replies, Last touch. **[S]**
- Tabs and rail stay. The LinkedIn tab keeps the journey detail and history.
- Phone: the header and Next step are pinned; the tabs follow.

### Acceptance criteria
- [ ] Logging a LinkedIn step takes 2 clicks from landing (button, then save).
- [ ] Every current field, action and tab is still present.

---

## 5. Coverage (`/accounts/coverage`) (extra page)

### Purpose and users
Find buying-group gaps across accounts. Primary user: **Manager**.

### Today's layout
Filter buttons (All, Missing a key role, tiers), a legend, and a table of companies × role columns (Decision maker, Champion, Influencer, Budget owner), each cell holding a status label and first names. About 3,700px long.

### Problems
1. Cells hold text ("Planned", "Engaged", then names), so the matrix is hard to scan; the gap pattern doesn't stand out.
2. Long; companies with no gaps take as much room as those with gaps.
3. The filter buttons look like primary actions (filled jade).

### Proposed layout
```
┌ ACCOUNTS · Coverage    32 of 51 missing a key role                     ┐
│ Missing a key role 32 │ All 51        Priority [Any▾] Sort: biggest gap▾ │
├────────────────────────────────────────────────────────────────────────┤
│ Company            Groups  DM   Champ  Infl  Budget   Next gap to fill  │
│ SwiftMove (Top)    9/9     ●●   ●      ●●●   ○        Budget owner ▸    │
│ Peak Mobility      8/9     ●    ○      ●●    ○        Champion ▸        │
└────────────────────────────────────────────────────────────────────────┘
● engaged  ● contacted  ● found/planned  ○ none found   (colour = status; hover = names)
```
- **Dot matrix:** one dot per person, coloured by status; hover shows names. Rows are compact (about 36px). **[V][S]**
- **Default view: "Missing a key role"**, sorted by biggest gap. A **"Next gap to fill"** column links to the company's Buying group, filtered to that role. **[S][F]**
- The filters become toolbar views and quick filters. **[S]**

### Acceptance criteria
- [ ] 25 or more companies are visible per screen at 1440×900.
- [ ] Every status and every name is still available (hover or side panel).

---

## 6. Signals (`/signals`) (extra page)

### Purpose and users
See buying activity across accounts and act on it. Users:
- **Rep**: who is active now.
- **Manager**: are the signals coming in.

### Today's layout
3 tiles (Signals 30d, Intent surging, Pricing visits). A feed card (2/3 width) with By company / All signals, expandable rows of signal chips and points. A right column with "Record a signal" (a manual form) and "Intent surging" (a list).

### Problems
1. **"Record a signal", a manual fallback, takes the prime right column** (X7).
2. "Intent surging" is a separate list, though it's really a filter of the same accounts.
3. The feed's rows show kinds as chips but not **why it matters** (stage, owner, next step).

### Proposed layout
```
┌ ACCOUNTS · Signals          46 in 30 days · 21 anonymous     [+ Record] ⋯ ┐
│ By company 18 │ All signals 46 │ Intent surging 8    Type ▾ Owner ▾ ⌕      │
├────────────────────────────────────────────────────────────────────────────┤
│ Company          What happened                        Points  Stage  Owner  When │
│ Sahyadri Bev.    Email reply · Email click · Pricing   +95    Aware  Maya   23m │
│   ▸ expands: each signal with person, detail, source; [Add task] [Open]     │
└────────────────────────────────────────────────────────────────────────────┘
```
- The tiles become a header line (they're context, not filters). **[S]**
- "Intent surging" becomes a **view** of the feed. **[S]**
- "Record a signal" becomes a **header button and panel**. **[S]**
- The feed is full width and gains Stage and Owner columns. **[S]**

### Acceptance criteria
- [ ] Recording a signal works from the header panel with the same fields and points.
- [ ] Intent surging lists the same accounts as today (`intentScore ≥ surgeThreshold`).
