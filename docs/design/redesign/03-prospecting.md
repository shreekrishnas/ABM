# Prospecting: All ways in, Upload CSV, Describe, Lookalikes, Website visitors, Market signals

Tags: **[V]** visual, **[S]** structural, **[F]** functional UX. See [README](./README.md).

**Who uses these pages:** mostly **Managers and Owners**. Reps rarely do. The job is to bring the right companies in, without duplicates or wasted research spend.

**The shared problem: the four ways in feel like four separate tools.** Each has its own way of showing "waiting for approval" and "history", and none of them shows **what an import will cost or trigger** (research, people lookup) before you commit.

---

## 1. All ways in (`/import`)

### Purpose
Choose how to bring companies in, and see what happened to recent imports.

### Today's layout
- Header.
- 4 cards in a row: Upload CSV, Describe, Lookalikes, Website visitors.
- Below them, two half-width cards:
  - Recent imports (3 rows)
  - Waiting for you (usually "Nothing waiting")
- About 60% of the screen is empty.

### Problems
1. The cards give no hint of **when to use which** way in, beyond a one-line blurb.
2. "Waiting for you" is empty most of the time, yet takes half the width.
3. Recent imports shows only a count. It doesn't say **what happened next**: researched, people found, stopped.

### Proposed layout
```
┌ PROSPECTING · Bring companies in                                    ┐
│ 51 companies added in 30 days · 4 waiting for approval ▸            │
├─────────────────────────────────────────────────────────────────────┤
│ ▣ Upload a list        You have names or domains         [Upload ▸] │
│ ▣ Describe companies   You know the profile, not names   [Describe ▸]│
│ ▣ Find lookalikes      You have a best customer          [Find ▸]   │
│ ▣ Website visitors     Companies already looking at you  [Fetch ▸]  │
├─────────────────────────────────────────────────────────────────────┤
│ RECENT IMPORTS                                                       │
│ File / source        Added  Skipped  Researched  People  Stopped  When│
│ q4-target-accts.csv   184     1       17/184      0/3     …       2d │
└─────────────────────────────────────────────────────────────────────┘
```
- **The ways in become a "choose by situation" list.** The first column says *when* to use each one. **[S]**
- **"Waiting" becomes a header link that only appears when something is waiting.** **[S]**
- **Recent imports show outcome columns.** The data already exists in import history (companies new/updated/same, people). **[S][F]**

### Alternatives
- Keep the card grid with richer text. Rejected: cards waste the width.
- Fold this page into Upload. Rejected: the hub is the menu's entry point and tells newcomers what's possible.

### Acceptance
- [ ] Every way in is one click from here.
- [ ] Every recent import shows its downstream result.

---

## 2. Upload CSV (`/import/upload`)

### Purpose
Turn a file into companies and people, correctly mapped and without duplicates.

### Today's layout
- A 5-step stepper: Upload → Campaign & sender → Map fields → Preview → Import.
- "What your file needs" and "How re-uploads work" as two lines.
- Import history table below.

### Assessment
This flow is sound. **It keeps its own layout.** A stepper is the right pattern.

### Problems
1. Import history sits on the same page as the stepper. It's needed after an import, not during one.
2. Preview doesn't say **what will happen next**:
   - research starts automatically
   - an approximate cost
   - how many companies are duplicates or updates
3. Phone: the stepper labels get squashed.

### Proposed changes
- **Preview step gains an outcome summary:**
  - "184 new · 12 updates · 3 skipped (duplicates)"
  - "Research will start for 184 companies"
  
  It uses the existing preview and dedupe logic. **[F]**
- **Import history moves to the All ways in page.** A "Past imports" link stays at the top. **[S]**
- **Phone:** the stepper becomes "Step 3 of 5 · Map fields". **[V]**

### Acceptance
- [ ] Same steps, same validation, same dedupe.
- [ ] The preview states new, update and skip counts before the import.

---

## 3. Describe companies (`/import/describe`) and Lookalikes (`/import/lookalikes`)

### Purpose
Find new companies from a description, or from one example website.

### Today's layout
- One input, an example list and a "Draft criteria" or "Find similar" button.
- Lookalikes adds "Start from your customers and best accounts".

### Assessment
These pages are simple and focused. **Light touch.**
- **Make Lookalikes a mode of Describe** ("Describe · Like a website"), since they share the same results flow. The nav keeps both entries; both open the same page with a different mode. **[S]**
- Results list: show fit reasons and an "already in your list" marker before adding. **[F]**, where the data exists. Check during the build.
- **Before running:** state which search source runs (AI / Web search chips today) and that results need approval.

### Acceptance
- [ ] Both entry points still work.
- [ ] Nothing is added without approval, as today.

---

## 4. Website visitors (`/import/apollo`)

### Purpose
Turn companies visiting the website into target accounts.

### Today's layout
- Check connection / Fetch buttons.
- "Top 2 this week".
- A date range.
- A table with "Enrich with Apollo" / "Download Excel" / "Add selected to pipeline".
- "Waiting for approval".

### Problems
1. Three areas compete: top 2, the date filter and the table.
2. "Top this week" repeats rows from the table.
3. The connection check is a primary-looking button, though it's diagnostic.

### Proposed
- Header with the connection status as a quiet chip ("Connected ✓") and **Fetch visitors** as the primary button. **[S]**
- **One table**, with **This week / date range** as the toolbar filter. Sort by visits by default; "Top" becomes a sort, not a block. **[S]**
- Bulk bar: Enrich · Add to pipeline · Download. **[S]**
- **"Waiting for approval" becomes a view tab.** **[S]**

### Acceptance
- [ ] Same Apollo actions; the same approval gate.

---

## 5. Market signals (`/discover`)

### Purpose
Suggestions of new companies and rising industries that fit the Account Brain. Users: **Managers**, daily or weekly.

### Today's layout (about 2,600px)
- "Recommended today" card (Run now, or "No list yet").
- 4 tiles (Suggested companies, Rising industries, Under-covered, Added from here).
- Industry radar table.
- Companies to look at, with filter chips.
- Empty state.

### Problems
1. **The decision is "approve these suggested companies?"**, but suggestions are at the bottom.
2. Tiles are mostly 0 and say little.
3. Industry radar is strategic and less frequent, yet it sits in the middle.

### Proposed layout
```
┌ PROSPECTING · Market signals              [Scan the market now] ⋯ ┐
│ Last scan 2h ago · 9 suggestions · 2 rising industries              │
├ Suggestions 9 │ Industry radar │ Added from here 14 ───────────────┤
│ SUGGESTIONS (default)                                               │
│ ☐ Company     Why suggested (signal + source)   Fit   [Add] [Skip]  │
│ …                                                                    │
└─────────────────────────────────────────────────────────────────────┘
```
- **Views:**
  - Suggestions (default, actionable)
  - Industry radar (strategic)
  - Added from here (results)
  
  The tile numbers become view counts. **[S]**
- **"Recommended today" merges into Suggestions**, with a daily marker. **[S]**
- Each row has Add and Skip inline, plus bulk actions. **[F]** These use the existing approve and add actions.

### Acceptance
- [ ] At 1440×900, the suggestions list and its first actions are visible without scrolling.
- [ ] The radar keeps all its columns.
