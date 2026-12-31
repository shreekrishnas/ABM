# v7 design reference

The approved design direction for ABM Intelligence: **ABM-v7-Full.html**.

- `ABM-v7-Full.reference.html` — a cleaned copy (the embedded old-app snapshot was removed, so only the
  redrawn pages render: Home, Companies, Company record, People, Person record, Coverage, and the rail).
- `screens/NN-page.jpg` — one screenshot per reference page (1440 px wide), including the 30 pages the
  reference restyled from the old app.

This folder is outside `src/` and is never part of the app build. It is a reference, not code: do not
import from it, embed it, or copy it wholesale.

**Git:** the HTML and screenshots are listed in `.gitignore` because this repository is public and the
screenshots show workspace data. Keep them locally (or in a private store) until the repository is private.
The written spec that *is* committed lives in `docs/design/`.
