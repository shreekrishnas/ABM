# ABM Intelligence — Components (v7)

Reuse these before writing new markup. When a new reusable part is added, list it here.

## Building blocks (CSS classes, `src/app/design.css`)

| Class | What it is |
|---|---|
| `.btn` + `.btn-primary` | Main action: dark ink pill, copper-tinted icon. One per view. |
| `.btn` + `.btn-secondary` | Sand pill. Most actions. |
| `.btn-ghost`, `.btn-sm`, `.btn-icon`, `.btn-danger` | Text action, small, icon-only, destructive |
| `.glass-input`, `.glass-select`, `.glass-textarea` | Sand fields, radius 23, copper focus ring |
| `.badge` (+ `.success`, `.warn`, `.danger`, …) | Pill status label |
| `.page-eyebrow`, `.page-title`, `.k-ph`, `.k-ph-desc` | Page header parts |
| `.card-title`, `.card-sub`, `.card-eyebrow` | Section header parts |
| `.glass-card-static` | A section. Flat inside the app frame (v7); boxed only in overlays |
| `.k-stats` + `.k-stat`, `.pf-tiles` + `.pf-tile` | Numbers strip |
| `.k-seg`, `.pf-views` | Underlined views / segmented choice |
| `table.data`, `.k-table` | Banded table |

## React parts (`src/components/kit`, import from `@/components/kit`)

| Component | Use |
|---|---|
| `PageHeader` | Eyebrow, title, summary, actions |
| `Stat`, `StatRow` | One number, and the numbers strip that holds them |
| `FilterBar`, `Drawer` | Search + pill filters + count; side drawer for more filters |
| `DataTable` | Sortable banded table with row links |
| `Badge`, `ConfidenceTag` | Status pill with fixed colour meanings; confidence label |
| `EvidenceStatus` | Confirmed / Unconfirmed / Disputed / Out of date mark |
| `DecisionCard` | Approve / reject item in queues |
| `FormField` | Label, field, help, error |
| `StickySaveBar` | Unsaved-changes bar for settings forms |
| `Collapse`, `Glide` | Folded detail, gliding tab highlight |
| `Skeleton`, `SkeletonRows`, `EmptyState`, `ErrorBanner` | Loading, empty and error states |
| `Feedback`, `Undo` | Toasts and undo for destructive actions |

## Other shared parts

| Path | Use |
|---|---|
| `components/home/hm7.tsx` | Home: `FlowCurve` (curve / bars toggle with the biggest drop called out), `ActivityBars`, `LinkSelect` (select that changes the address), `AskVega` |
| `components/brand/Logo.tsx` | `LogoMark` (copper stroke "A"), `LogoType` |
| `components/shell/*` | App frame: rail, command palette (⌘K), quick task, notifications, jobs, Super Admin switch, update notice |
| `components/peek/*` | Side peek panel for records, stage stepper, list keyboard keys |
| `components/viz/*`, `charts.tsx` | Buying network, signal timeline, bars and sparklines |
| `components/account-logo.tsx` | Company logo with initials fallback |
| `components/section-error.tsx` | Error state for a section |
| `components/super-admin-needed.tsx` | "Switch Super Admin on" notice for gated pages |
| `components/vega/*`, `assistant/*` | Ask Vega panel |
| `layout/section-index.tsx` (`SectionIndex`) | "On this page" copper section links under a long page's header; use `PageHead index` (or a heading selector string) |
| `v7-dialog.tsx` (`V7Dialog`) | The v7 pop-up: native `<dialog>`, serif title, ✕, Escape/backdrop close; `variant` wide or peek; focus starts on `[data-autofocus]`, else the first text field |
| `login/rewrite-story.tsx` (`RewriteStory`) | Sign-in page story: three-step rewrite with step bars, Pause and Replay |
| `saved-views.tsx` (`SavedViews`) | "Views": built-in and saved filter sets and "Save this view", in a `V7Dialog` |
| `home/get-started.tsx` (`GetStarted`), `home/get-started-guide.tsx` (`GetStartedGuide`) | Home "Get started" card (state from `lib/get-started.ts`); "Help me navigate" starts the walkthrough; the guide box is left for "Add one company" (`?gs=add`); see UI_PATTERNS 9i |
| `tour/welcome.tsx` (`TourWelcome`), `tour/tour.tsx` (`TourLayer`, `TourPath`), `tour/store.ts` (`useTour`, `startTour`, `moveTour`, `endTour`) | The Get started walkthrough: welcome pop-up (with the intro video row, `.tour-video`; link in `INTRO_VIDEO_URL`, lib/tour.ts), tag beside what glows, page pop-ups, bottom bar and last pop-up. Steps, menu routes and wording are in `lib/tour.ts`; the Shell marks what glows (`.tour-glow`, `data-tour-tag`). See UI_PATTERNS 9i |
| `v7-dialog.tsx` (`Sheet`) | A button that opens an action list in a `V7Dialog`; used by `MoreMenu`, `PickMenu`, `TabMore` and row actions |
| `v7-dialog.tsx` (`askConfirm`, `ConfirmHost`) | v7 confirm pop-up; `await askConfirm(message, okLabel)` returns true on confirm. Host is mounted in the root layout |
