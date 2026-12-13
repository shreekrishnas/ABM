# Admin: Overview, Integrations, Account Brain, Seller profile, Settings, Knowledge, Team & Access, Clients, My settings, Vega

Tags: **[V]** visual, **[S]** structural, **[F]** functional UX. See [README](./README.md).

**Who uses these pages:**
- **Owner:** Brain, settings, members.
- **Super Admin:** Integrations, Team & Access, all clients.
- **Everyone:** My settings.

These pages are visited rarely but matter a lot, because a wrong setting affects every email. The design priorities are therefore **findability, safety and showing consequences**, not speed.

**The shared problem: settings live in four places with overlapping scope.**
- Admin overview
- Settings, a single page about 4,700px long
- Account Brain
- Seller profile, a read-only copy of the Brain (X8)

---

## 1. Admin overview (`/admin`)

### Purpose
The entry point to workspace configuration.

### Today
6 link tiles. The page is almost empty.

### Problems
It's a duplicate of the menu. It shows **no state**: is anything broken or unset?

### Proposed
```
┌ ADMIN · Workspace setup                                           ┐
│ Setup is 8 of 10 complete · 1 connection needs attention ▸        │
├───────────────────────────────────────────────────────────────────┤
│ Account Brain        Complete · edited 3d ago            [Open ▸] │
│ Senders & mailboxes  2 connected · 1 warming             [Open ▸] │
│ Campaigns            3 active                            [Open ▸] │
│ Approval rules       Manual approval on                  [Open ▸] │
│ Knowledge base       42 documents                        [Open ▸] │
│ Integrations ⚑SA     Apollo ✓ · Gmail ✓ · CRM ✕          [Open ▸] │
│ Team & Access ⚑SA    6 people · 2 clients                [Open ▸] │
└───────────────────────────────────────────────────────────────────┘
```
- **It becomes a setup checklist with live status** for each area. Every status comes from data the app already has. Rows that need attention sort to the top. **[S][F]**

### Acceptance
- [ ] Every area shows a live status.
- [ ] Super Admin rows are hidden from everyone else, as in the menu today.

---

## 2. Integrations (`/admin/integrations`) (Super Admin)

### Today
A card grid of connections, each with status and last sync.

### Assessment
This page is fine. **Light touch:**
- Group cards by purpose: Email, Data & enrichment, CRM, Website.
- Order **Needs attention** first.
- Each card shows the **consequence** of a broken connection ("Emails can't send"). **[S][V]**
- Never show env var names to users; this is already enforced.

---

## 3. Account Brain (`/brain`) and Seller profile (`/settings/seller`)

### Purpose
What the client sells, to whom, and how. This is the source of truth for scoring and drafting. User: **Owner**.

### Today
- **Brain:** a section nav plus an editor.
- **Seller profile:** a read view of the same data, with an "Edit" link back to the Brain (for non-built-in clients).

### Problems
1. **There are two pages for the same data.** People don't know which one is the "real" one.
2. Editing in the Brain doesn't show **what it changes** (scoring, angles, drafts).

### Proposed
- **Fold Seller profile into the Brain** as its **Read** mode:
  - The Brain opens in Read (a clean profile view).
  - **Edit** switches sections to the editor.
  - `/settings/seller` redirects to `/brain`.
  
  **[S]** This is decision 3 in the README.
- **Each section gets a "Used for" line**, for example "Used for: fit score, email angles". This is static text written from the code paths. **[F]**
- **The section nav stays** as a sticky left index.
- **Unsaved changes** get a sticky Save bar. **[S]**

### Acceptance
- [ ] Every field is still editable, with the same permissions (owner).
- [ ] Old seller links redirect.
- [ ] Built-in clients stay read-only, as today.

---

## 4. Settings (`/settings`)

### Purpose
Configure campaigns, senders, connections, approval, freshness, scoring and sending, compliance, and demo data.

### Today
One page about 4,700px long, with a section index at the top:
- Campaigns
- Senders
- Connections & access
- Seller
- Visitors
- Approval
- Freshness
- Scoring & sending
- Compliance & team
- Demo data

### Problems
1. **It's too long to find anything.** You jump via the index, then lose your place.
2. **Risky settings sit next to routine ones.** Sending limits and compliance are mixed with demo data.
3. "Seller" duplicates the Brain.

### Proposed layout: a settings shell with a left section list
```
┌ ADMIN · Settings ───────────────────────────────────────────────────┐
├──────────────────┬──────────────────────────────────────────────────┤
│ OUTREACH         │ Senders & mailboxes                              │
│  Campaigns       │ Who sends, daily limits, warm-up                 │
│  Senders      ⚠  │ ┌ mailbox table ┐                                │
│  Approval        │                                                  │
│  Scoring & send. │                          [Save] (sticky when dirty)│
│ DATA             │                                                  │
│  Freshness       │                                                  │
│  Visitors        │                                                  │
│  Connections     │                                                  │
│ GOVERNANCE       │                                                  │
│  Compliance & team│                                                 │
│ ── Danger zone   │                                                  │
│  Demo data       │                                                  │
└──────────────────┴──────────────────────────────────────────────────┘
```
- **One section per view, chosen from a grouped left list.** The address keeps the section (`/settings?s=senders`), so links still work. **[S]**
- **Grouped by purpose:** Outreach, Data, Governance, plus a Danger zone for demo data and resets. **[S]**
- **"Seller" is removed** in favour of the Brain (a link remains). **[S]**
- **Warnings show in the section list** (⚠ when a mailbox is failing). **[F]**
- **Phone:** the section list becomes the first screen; choosing a section opens it, with a back link.

### Alternatives
- Keep the long page, with a sticky index. Rejected: it's still 4,700px and loses place.
- Tabs across the top. Rejected: 10 tabs don't fit; the left list scales.

### Acceptance
- [ ] Every setting is kept, with the same server actions and permissions.
- [ ] Every old `#anchor` link still lands on its section.

---

## 5. Knowledge base (`/settings/knowledge`)

### Purpose
The documents that drafts can cite. User: **Owner**.

### Today (about 6,600px)
1. Tiles
2. A "Try it" box
3. A very long documents table
4. An Add form at the bottom

### Problems
1. **Add is at the bottom of a 6,600px page.**
2. There's no search or filter in the documents table.
3. "Try it" is valuable, yet it sits between the tiles and the table.

### Proposed
- **Header with [+ Add document]**, which opens the existing form in a side panel. **[S]**
- **Documents table** with search, a type filter and 50 rows per page. **[S][F]**
- **"Try it" becomes a right-hand panel** ("Ask the knowledge base"), which stays visible while you browse. **[S]**
- Tiles become a header line.

### Acceptance
- [ ] Add, edit and delete work as today.
- [ ] Search filters the table.
- [ ] The page fits in about 1.5 screens.

---

## 6. Team & Access (`/team`) (Super Admin)

### Today
It already uses tabs: Overview, People, Clients, System health, Data, Security, Audit log. **This corrects my earlier draft, which proposed adding them.**

### Assessment
The structure is right. **Light touch only:**
- **Overview tab:** a list of "needs attention" items (failed jobs, pending invites, health warnings) at the top. **[S]**
- **People tab:** role changes shown with what each role can do (a tooltip from `roles.ts`). **[F]**
- **Audit log:** filters for actor, action and date, alongside the existing CSV export. **[F]**

---

## 7. Clients (`/clients`), My settings (`/me`), Vega (`/vega`)

**Clients (all clients, Super Admin)**
- Today: cards per client. This works at 2 clients but not at 20.
- Proposal: a **table** with search and these columns:
  - Client
  - Companies
  - Waiting
  - Health
  - Last activity
  - Open ▸
  
  Cards stay below 5 clients. **[S]**

**My settings**
- A simple profile and theme form. **No change.**

**Vega (assistant)**
- Today: tiles plus 3 columns (chat, approvals, autonomy).
- Proposal: **chat as the main column**; approvals and autonomy become a right rail with tabs. The chat is the job; the other two are supporting context. **[S]**
- AI features stay off until you approve them, as before.

### Acceptance
- [ ] No change to permissions or actions on any of these pages.
