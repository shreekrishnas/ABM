# Engage: Today, Approvals, Emails, Hand-offs, Deals, Tasks

Tags: **[V]** visual, **[S]** structural, **[F]** functional UX. See [README](./README.md) for the method and the shared design language.

---

## 1. Today (`/work/today`)

### Purpose and users
The seller's worklist for the day: *what needs me now, in what order*. Primary user: **Rep**. Secondary: Manager covering the queue. Decisions made here: which item to do next. Frequent actions: answer a reply, approve an email, do a due follow-up, finish a task, look at a hot company.

### Today's layout
```
┌ Today · Sun 13 Dec ──────────────── [Process new companies] [Import] ┐
│ 31 waiting for you (29 checks · 2 sign-offs …)                       │
├──────────┬──────────┬──────────┬──────────┐                          │
│Waiting 31│Emails 15 │Convers.45│Hot 17    │  ← 4 tiles               │
├──────────┴──────────┴──────────┴─────┬────┴─────────────────────────┤
│ Waiting 31│Replies 30│Emails 1│Follow-ups 45│Tasks 15│Hot 17 (tabs) │ Who to work first │
│ [All 31][Checks 29][Sign-offs 2]  (2nd filter row)                   │ (ranked companies, │
│ ▲ Asha Mehta · Sahyadri · Is this the right person?   Review →     │  each with one     │
│ ▲ Lena Fischer · …                                     Review →     │  action button)    │
│ … 6 rows, then "All 31 waiting →" (goes to Approvals)               │                    │
└──────────────────────────────────────┴──────────────────────────────┘
```

### Problems
1. **It duplicates Approvals (X1).** The first and default tab is the decision queue; every row says "Review →" and leaves for Approvals. The page's main job is done elsewhere.
2. **Two rows of tabs before any work** (six tabs, then All/Checks/Sign-offs), plus four tiles that repeat the tab counts.
3. **"Process new companies" and "Import" are manager or ops actions** in the header of a seller's page.
4. **Not personal (X10).** Decisions and replies are the whole team's; only tasks use "me".
5. **The order isn't a plan.** Six tabs mean the seller decides where to start. Nothing says "do these 5 first".
6. Follow-ups (45) are the biggest pile but are third from last.

### Proposed layout (one prioritised plan, then piles)
```
┌ ENGAGE · Today, Sun 13 Dec                     [Mine ▾ Everyone]  ⋯ ┐
│ Good afternoon, Priya. 12 things for you today, 3 are overdue.        │
├─────────────────────────────────────────────┬───────────────────────┤
│ DO NEXT (ranked across every pile)          │ HOT COMPANIES (ranked) │
│ ● Reply · Daniel DSouza, Kaveri Foods       │ Sahyadri Bev.  Hot 90  │
│   "Yes, can we set up a call?"   [Answer ▸] │  Why now: …  [Open ▸]  │
│ ● Approve email · Nisha Malhotra (Summit)   │ Coastal Cement Hot 88  │
│   Step 1 draft · 22m          [Review ▸]    │ Kaveri Foods   Hot 86  │
│ ● Follow-up due · Asha Mehta (Tapi)         │ …                      │
│   2nd follow-up on LinkedIn    [Mark done]  │                        │
│ ● Task overdue · Send Mosaic security q.    │ YOUR NUMBERS THIS WEEK │
│   due 12 Dec                   [Done ✓]     │ Emails sent 15 · 7 rep.│
│ … up to 10, then "Show all 12"              │ Conversations 45       │
├─────────────────────────────────────────────┤ Hand-offs to accept 1  │
│ PILES  Replies 30 · Approvals 1 · Follow-   │                        │
│        ups 45 · Tasks 15 · Decisions 31     │                        │
│ (tabs; each opens its full list below)      │                        │
└─────────────────────────────────────────────┴───────────────────────┘
```
- **"Do next"** is one ranked list built from the existing piles. Order: overdue tasks, then replies waiting for a person, then hand-offs due, then emails to approve, then due follow-ups, then other decisions. Ties go oldest first. **[S][F]**
- Each row has its **one action inline** where the action is safe to do inline: mark follow-up done and complete task already exist as actions. "Answer" and "Review" open the person page or Approvals **at that item**. **[F]**
- **Piles** become tabs below the plan, for working one kind at a time. "Decisions" shows the count and the 3 oldest, then opens Approvals filtered to that kind (X1). **[S]**
- The four tiles go. The few numbers a seller wants ("your week") move into a small block in the right column. **[S]**
- **Mine / Everyone** (X10). Header actions for managers ("Process new companies", "Import") move into ⋯, and are shown only to people allowed to run them. **[F]**

### Alternatives considered
- **A: Keep tabs, just add "Mine".** Least change, but the seller still picks a pile and the decision duplication stays.
- **B: Inbox-style split (list left, item right) like Approvals.** Good for decisions, poor for mixed work (a task needs no detail pane), and it would make Today a second Approvals.
- **Chosen: a ranked plan plus piles.** It answers "what first" and keeps the per-kind lists.

### Why this is better
The page answers one question, "what do I do next", in the first screen, with the action on the row. Decisions get done in one place (Approvals) without being hidden.

### Component changes
| Component | Change |
| --- | --- |
| 4 KPI tiles | Removed; "Your week" mini-block in the right rail **[S]** |
| 6 tabs + decision chip row | Became "Piles" tabs below the plan; decision chips removed (Approvals has them) **[S]** |
| Decision list | Becomes the "Decisions" pile: 3 oldest and a link to Approvals at the item **[S]** |
| Who to work first | Kept, renamed "Hot companies", right rail **[V]** |
| New: Do next | Built from existing queries; no new data **[S][F]** |
| Process new companies / Import | Moved into ⋯ (permission-checked as now) **[S]** |

### Workflow gains
- First action reachable in 1 click from landing (today: tab choice, then the row, then another page).
- An overdue task can be closed from the plan without leaving.
- A seller sees only their work by default.

### Responsive
- Desktop: plan 8 columns, rail 4.
- ≤1180px: rail moves under the plan.
- Phone: the plan only; Hot companies and Your week become collapsible sections; row actions become full-width buttons.

### Acceptance criteria
- [ ] At 1440×900, the first 5 "Do next" rows and their actions are visible without scrolling.
- [ ] Every item in today's six tabs is still reachable (piles) and every action still works.
- [ ] A Rep sees "Mine" by default; switching to Everyone shows the team's (Viewer sees no actions).
- [ ] Clicking a decision opens Approvals with that item selected.
- [ ] Counts match the menu badge and Approvals (same source: `src/lib/decisions.ts`).

---

## 2. Approvals (`/review`)

### Purpose and users
The decision workbench: everything only a person may decide, with the evidence to decide well. Users: **Rep** (emails, people, replies), **Manager** (rule-outs, budgets). Decisions: approve or edit or reject an email; confirm a person or drop them; keep or rule out a company; resolve or dismiss other checks. This is the highest-stakes, highest-frequency page.

### Today's layout
```
┌ Approvals ──────────────────────────────────────────────────────────┐
│ [Right person? 8] [Rule out? 19] [Emails 1] [Everything else 3]     │ tiles
│ [Re-check waiting people] Free: uses what we already have…          │
│ [All 31|Checks 29|Sign-offs 2]          [Waiting 31|Recently 21]   │ row 1
│ [All·31][Rule out·19][Right person·8][Sources disagree·2]…[↗ x3]   │ row 2 (chips)
│ ▬▬▬▬▬▬▬▬▬▬▬▬ age bar                                               │ row 3
├──────────────┬──────────────────────────────────────────────────────┤
│ 1 of 31      │ Email to approve · Step 1 draft for Nisha Malhotra   │
│ ▌Email to… ◀ │ WHY THIS EMAIL (4 blocks of text)                    │
│ ▌Right pers. │ ─────────                                            │
│ ▌Rule out…   │ To … Subject [______]                                │
│ …            │ Body [ 25 lines            ]  │ Angle · Claims+src   │
│              │ Note [______]                                         │
│              │ [Approve] [Reject]   ← ~1,300px down the page         │
└──────────────┴──────────────────────────────────────────────────────┘
```

### Problems
1. **Approve and Reject are below the fold** on every email (the "Why this email" block, then the editor, then the buttons). This is the most frequent action in the app (X6).
2. **Three rows of filters plus four tiles** before the list. The tiles and the chip row are two ways of filtering by the same types.
3. **Claims sit beside the body, but "Why this email" sits above it**, so the reviewer scrolls between the reason and the text (X9).
4. **The A and R shortcuts exist but aren't switched on**; only J/K work.
5. **Work waiting elsewhere** (companies to approve, lookalikes, hand-offs) shows as chips mixed in with the filters.
6. "Re-check waiting people" is a bulk tool shown as a top-level banner.

### Proposed layout (three panes for emails, two for other decisions)
```
┌ ENGAGE · Approvals                       31 waiting · oldest 4d    ⋯ ┐
│ [Emails 1] [Right person? 8] [Rule out? 19] [Other 3]  ← tiles = filters
│ Waiting 31 │ Recently decided 21          Type ▾  Sort: oldest ▾     │ toolbar
├──────────────┬───────────────────────────────────────┬───────────────┤
│ QUEUE        │ EMAIL                                 │ EVIDENCE      │
│ ▬▬▬▬ ages    │ To Nisha Malhotra · CIO · Summit…     │ Why this      │
│ ▌Email  22m ◀│ Subject [Enterprise-wide AI …     ]   │ person: …     │
│ ▌Person  2d  │ ┌───────────────────────────────────┐ │ Why now: …    │
│ ▌Rule out 4d │ │ Hi Nisha,                          │ │ Claims:       │
│ …            │ │ Summit Cables launched … [¹]       │ │ ¹ "launched…" │
│              │ │ …                                  │ │  ✓ checked ↗  │
│ Also waiting │ └───────────────────────────────────┘ │ ² …           │
│ elsewhere:   │ 65 words · limit 120                  │ Earlier ver.▸ │
│ Companies 3↗ │ Note (optional) [______]              │               │
├──────────────┴───────────────────────────────────────┴───────────────┤
│ sticky:  [✓ Approve  A]  [✕ Reject  R]   J next · K previous         │
└──────────────────────────────────────────────────────────────────────┘
```
- **Sticky action bar** at the bottom of the decision pane for every decision type: Approve/Reject, Keep/Research again/Approve rejection, Confirm/Drop, Resolve/Dismiss. **[S][F]**
- **Email decisions use three panes**: the queue, the email (editable), and the evidence. Claims are footnoted in the body ([¹]) and listed with their sources in the evidence pane, so the reviewer checks a claim without scrolling. "Why this email" moves into the evidence pane, collapsed to its key lines. **[S]**
- **Other decision types use two panes** (queue and detail) with their existing content: reports with sources, identity fields, the reply text.
- **Tiles act as the type filter.** The chip row is replaced by a "Type ▾" menu for the finer types. "All / Checks / Sign-offs" becomes the grouping in that menu. **[S]**
- **"Also waiting elsewhere"** links sit at the foot of the queue. "Re-check waiting people" moves to ⋯ (shown when identity checks are waiting). **[S]**
- **Switch on A and R** (the existing `ApprovalKeys` component) alongside J and K. Show the keys on the buttons. **[F]**
- After a decision the next item opens, as it does today.

### Alternatives considered
- **A: Keep two panes and only make the buttons sticky.** Cheaper and fixes the worst problem, but claims and reasons still sit far from the text.
- **B: A full-screen email review mode (focus mode).** Good for bulk approval days; could be added later as a toggle on top of the chosen layout.
- **Chosen: three panes for emails, two for other decisions,** with sticky actions everywhere.

### Why this is better
The reviewer reads the email and its proof side by side and decides without scrolling or leaving the keyboard. Filters drop from three rows to one.

### Component changes
| Component | Change |
| --- | --- |
| 4 tiles | Kept; they become the type filter, with a selected state **[S]** |
| Kind segment, status segment, chip row | Merged into the toolbar: views (Waiting / Recently decided) and "Type ▾" **[S]** |
| Age bar | Kept, moved to the top of the queue **[S]** |
| Why this email | Moved into the evidence pane, collapsed summary **[S]** |
| Claims and sources | Evidence pane, footnotes linked to the body **[S][F]** |
| Decision buttons | Sticky bar, keyboard hints **[S][F]** |
| ApprovalKeys (A/R) | Switched on **[F]** |
| Re-check waiting people | Moved to ⋯ **[S]** |
| Out-of-page counts | "Also waiting elsewhere" footer **[S]** |

### Workflow gains
- Approve or reject with no scrolling and no mouse (A, R, J, K).
- Claim checking happens side by side.
- The page opens straight into the queue, with one toolbar row instead of three.

### Responsive
- ≥1440px: three panes.
- 1181–1439px: evidence becomes a collapsible drawer on the right of the email pane.
- ≤1180px: queue above, decision below; the action bar stays sticky.
- Phone: the queue list; an item opens full-screen with the sticky action bar; evidence is a sheet ("Show sources").

### Acceptance criteria
- [ ] At 1440×900, Approve and Reject are visible for every decision type without scrolling.
- [ ] A, R, J and K work. They never fire while typing in a field.
- [ ] Every current filter (kind, type, status) is reachable in at most 2 clicks.
- [ ] Each claim in the email links to its source in the evidence pane.
- [ ] Edits to subject and body, the word limit and the unsubscribe rule still apply as now; the existing e2e approval journey passes.
- [ ] Viewer sees the evidence but no decision buttons (as now, server-checked).

---

## 3. Emails (`/outreach`)

### Purpose and users
Two jobs on one page today:
- **(a) Conversations:** read each person's thread and see where it stands. For **Reps**.
- **(b) Sending and sequences:** check that sending is healthy (caps, bounces, sequences, the approved-but-unsent backlog). For **Managers** and Owners.

### Today's layout
- **Conversations view:** 4 tiles, then a full-width "Sent and replies" 14-day bar chart (~350px, often only a couple of days with data), then a thread list on the left and the thread on the right.
- **Sending view:** 5 tiles, then Sequences (2/3) and Mailboxes (1/3), then Sends and Replies tabs with tables, and a "Log a reply" form beside Replies.

### Problems
1. In Conversations the **chart sits between the user and the threads**, which are the reason for the page.
2. The two views serve different people but sit under one menu item with a small switch. Managers look for sending health under "Emails" and don't find it until they switch.
3. **"Send approved (2)" and "Advance sequences" are operational buttons** that look like everyday actions.
4. The **bounce breaker ("OK / TRIPPED")** is a tile among others, though it is the one number that can stop all sending.
5. "Log a reply" (a manual fallback) takes a third of the Replies view (X7).

### Proposed layout
**Conversations (default):**
```
┌ ENGAGE · Emails                 15 sent · 7 replies · 40% this week ⋯ ┐
│ Conversations 20 │ Sending health ●OK                  [Mine▾] ⌕     │
├──────────────────────┬──────────────────────────────────────────────┤
│ Threads (filter: All │ Ishita Bose · CIO · Northstar Insurance      │
│  · Replied · Waiting │ [Full journey] [Open company]                │
│  · Bounced)          │ ── Sent 13 Dec · Step 1 ───────────────────  │
│ ▌Ishita Bose  35m  ◀ │ Add 4,000 distributors and retailers …       │
│ ▌Asha Mehta   35m    │ ── Reply 13 Dec ───────────────────────────  │
│ …                    │ "Please unsubscribe me."  · unsubscribe ✓   │
│                      │ What happens next: suppressed, sequence ends │
└──────────────────────┴──────────────────────────────────────────────┘
```
- The chart is removed from Conversations. Its numbers become **one summary line in the header**; the chart moves to Sending health. **[S]**
- Thread filters (All, Replied, Waiting on them, Bounced) sit at the top of the list. **[F]**
- The thread pane says **what happens next** (for example "suppressed, sequence ends" or "handed to owner"), using the existing reply classification and route. **[S]**

**Sending health (second view):**
```
┌ Sending health ─────────────────────────────────────────────────────┐
│ ⚠ Bounce breaker: OK · 0 hard bounces / 15 sends (7d) · trips >2%   │ banner, rose if tripped
│ [Approved, unsent 2 → Send now] [Pending approval 1 →] [Active 105] │ 3 tiles
├──────────────────────────────┬──────────────────────────────────────┤
│ Sent and replies (14 days)   │ Mailboxes  8/40 · 7/40 (caps, warm)  │
├──────────────────────────────┴──────────────────────────────────────┤
│ Sequences by tier (3 cards, steps listed)                            │
│ Sends │ Replies (tables)                     ⋯ Log a reply manually  │
└─────────────────────────────────────────────────────────────────────┘
```
- The breaker becomes a **status banner**: quiet when OK, prominent when tripped. **[S][V]**
- "Send approved" sits on the "Approved, unsent" tile. "Advance sequences" moves to ⋯. Both are permission-checked as now. **[S]**
- "Log a reply" moves into ⋯ and opens a panel. **[S]**

### Alternatives considered
- **Split into two menu items** (Emails, and Sending under Admin). Clean, but sellers and managers both start at "Emails"; tabs with clear names are enough.
- **Keep the chart, collapsed.** Rejected: the header numbers carry the same message.

### Component changes
| Component | Change |
| --- | --- |
| Chart in Conversations | Moved to Sending health **[S]** |
| Conversations tiles | Became one header line **[S]** |
| Bounce breaker tile | Became a banner **[S][V]** |
| Send approved, Advance sequences | Moved onto a tile and into ⋯ **[S]** |
| Log a reply | Moved into ⋯, opens a panel **[S]** |
| Thread filters, "what happens next" | New presentation of existing data **[F]** |

### Workflow gains
Threads are visible on arrival. Sending problems can't be missed. Operational buttons are no longer pressed by accident.

### Responsive
- Desktop: thread list and thread side by side.
- Tablet: the list narrows to names only.
- Phone: the list, then the thread full-screen. The Sending health sections stack, with the banner first.

### Acceptance criteria
- [ ] At 1440×900, the thread list and an open thread are visible with no scrolling.
- [ ] A tripped breaker shows a rose banner on Sending health and a dot on the "Sending health" tab.
- [ ] Every current table, action and form is reachable; permissions unchanged.

---

## 4. Hand-offs (`/handoffs`)

### Purpose and users
Accept a ready company (and its packet) or send it back to nurture with a reason, within the response time. Primary user: **Rep / account owner**. Secondary: **Manager**, who watches for overdue and sent-back hand-offs.

### Today's layout
Four tiles (Waiting, Overdue, Accepted, Sent back; often 0 or 1). Then one large card per hand-off with three columns (Why now + facts, Who engaged, Conversation + suggested first call) and actions (Accept: I'll take it, Add task, Send back to nurture).

### Problems
1. **Four tiles for numbers that are usually 0 or 1** (X2).
2. **The response timer ("Respond within 23h") is a small chip** in the card's corner, though it is the reason the page exists.
3. Accepted and sent-back hand-offs are mixed with waiting ones as you scroll.
4. The packet is good, but at 3 columns of small text the call opener (the most useful part) is easy to miss.

### Proposed layout
```
┌ ENGAGE · Hand-offs           1 waiting · 0 overdue · respond in 24h   ┐
│ Waiting 1 │ Accepted 0 │ Sent back 0          [Mine ▾]               │
├──────────────────────────────────────────────────────────────────────┤
│ Sahyadri Beverages · Opportunity · Engagement 70 · To Maya Chen     │
│ ⏱ 23h left to respond ▓▓▓▓▓▓▓▓▓▓▓░  (rose under 4h)                │
│ ┌ OPEN THE CALL WITH ────────────────────────────────────────────┐   │
│ │ "Daniel replied 'Hi, nice to connect' …continue that thread"  │   │
│ └────────────────────────────────────────────────────────────────┘   │
│ Why now (with sources) │ Who engaged │ Last conversation             │
│ [✓ Accept: I'll take it]  [Add task]  [Send back to nurture ▾]       │
└──────────────────────────────────────────────────────────────────────┘
```
- The tiles become a status line plus view tabs (Waiting, Accepted, Sent back). **[S]**
- The timer becomes a **bar with hours left**, rose when under 4h. **[V][S]**
- "Suggested first call" moves to the top as "Open the call with". **[S]**
- When more than 3 are waiting, they become a compact list with the packet in the side panel. **[S]**

### Alternatives considered
- A queue split like Approvals. It suits many items, but hand-offs are few and each deserves its whole packet. The compact list is used only past 3.

### Acceptance criteria
- [ ] The time left is visible for every waiting hand-off without opening it.
- [ ] Accept, Add task and Send back (with a reason) work as now.
- [ ] Managers can still see overdue and sent-back hand-offs (views and status line).

---

## 5. Deals (`/crm/opportunities`)

### Purpose and users
See open deals by stage and move them; know what needs attention. Users: **Rep** (my deals), **Manager / Owner** (the pipeline value and ABM-sourced share).

### Today's layout
4 tiles (Open pipeline, ABM-sourced, Won, Win rate). Owner segments. A 6-column board (Discovery … Lost). Each card has value, owner and close date, plus an **inline date field and "Set close date" button** when there is no close date, plus a "Next stage" button and a "Move…" select.

### Problems
1. **Cards grow into small forms** (date input, two buttons, a select), so the board is hard to scan.
2. Empty early columns take as much width as busy ones.
3. "Needs attention" is a small amber line, not something you can filter by.
4. No list view for sorting by value or close date.

### Proposed layout
```
┌ ENGAGE · Deals                                      [+ New deal]  ⋯ ┐
│ [Open $127k · weighted $74k] [ABM-sourced $42k] [Won $36k] [Win 50%] │ 4 tiles (all decision-relevant)
│ Board │ List      Owner: [Mine▾]  [⚠ Needs attention 1]  ⌕           │
├──────────┬──────────┬──────────┬──────────┬──────────┬──────────────┤
│Discovery │Qualif.   │Proposal  │Negotiat. │Won       │Lost          │
│ $0 · 0   │ $0 · 0   │ $85k · 1 │ $42k · 1 │ $36k · 1 │ $60k · 1     │
│ (narrow  │          │┌────────┐│          │          │              │
│  when    │          ││Mosaic  ││          │          │              │
│  empty)  │          ││$85k ⚠  ││          │          │              │
│          │          ││no close││          │          │              │
│          │          ││date  ⋯ ││          │          │              │
└──────────┴──────────┴──────────┴──────────┴──────────┴──────────────┘
```
- Cards show only company, deal, value, owner, close date (or "⚠ no close date"). **[S]**
- Setting a close date, the next stage and "Move to…" go into the card's ⋯ menu, using the existing actions. **[S][F]**
- Empty columns narrow, with the count still shown. **[V]**
- "Needs attention" becomes a filter. **[F]**
- A **List view** (sortable table) is added beside Board. **[F]**

The 4 tiles stay: each answers a manager question.

### Acceptance criteria
- [ ] Every card fits in about 120px height; all the old actions are reachable from the card in 2 clicks.
- [ ] "Needs attention" filters to exactly the deals `attention()` flags.
- [ ] List view sorts by value, close date, stage and owner.

---

## 6. Tasks (`/crm/tasks`)

### Purpose and users
Do and complete tasks (LinkedIn and call steps, referral asks, manual tasks). Primary user: **Rep**.

### Today's layout and assessment
This is already close to right: When tabs (All open, Overdue, Today, This week, Later, Done), Whose (Everyone, Mine, Unassigned), a grouped list (Overdue, Today, This week) with select-all and "Mark ticked done", and a "Start" action per row.

### Problems
1. Defaults to **Everyone**; a rep wants Mine (X10).
2. Repetitive generated titles ("Add the colleague … referred us to") make rows hard to tell apart. The useful difference (company, person) sits in grey under the title.
3. "Start" only marks the task in progress (`setTaskStatusAction … "in_progress"`). It doesn't take you to the person or channel, which is the next thing a rep does.

### Proposed changes (light touch)
- Default **Mine** for Reps. **[F]**
- Row: **person and company first** in bold, the task text second. **[V][S]**
- Each row gets an **"Open" link to the person or company** it is about, beside "Start". "Start" is renamed "Mark in progress" so its effect is clear. Completion stays one click. **[F]**
- Bulk "Mark done" uses the shared bulk bar. **[S]**
- The tile-less layout stays; no tiles are needed here.

### Acceptance criteria
- [ ] Rows can be told apart without reading the grey line.
- [ ] Tick several rows, then Mark done, works as now.
- [ ] Mine is the default for Reps only.
