# Lane 38: data download and citation

From `plans/roadmap-2027-01.md`, launch addition B. Decided by the owner on 2026-12-27: the site is free, the data is given away under CC BY 4.0, and there is no public API. Front-end lane.

## Goal

An investor can take the scoreboard into a model or a memo with its sources attached, and cite it. A language model can read the same figures as one file.

## What the owner should see

- `/data`: what the files hold, a table of the fields, the license line, and a "cite this" block with a copy button.
- `/data/scoreboard.csv` and `/data/scoreboard.json` download. They hold the same figures as the homepage, cell for cell.
- A "Data" link in the footer beside Methodology.

## How

`lib/data-export.ts`, pure, no I/O: turns the scoreboard input the homepage already builds (`getScoreboardLiveInput`, `buildScoreboard`) into export rows. One row per operator per measure, in the homepage's column and row order, plus one row for each partial figure shown under an undisclosed cell.

Every row carries: operator, operator slug, measure, measure label, value, bound (exact, floor or approximate, read from the reviewed note by the same `figureBound` the cell uses), status (disclosed, not disclosed, withheld or partial), unit, date, what the date means (the figure's own as-of date, or the day it was recorded), source tier, source URL, source title, source publisher, scope, the reviewed note, whether the figure is older than 100 days, and whether it leads its row.

Rules:
- A cell with no figure is written "not disclosed" in the status column with an empty value. Never zero.
- A withheld figure (on file, no source) is written "withheld" with an empty value, as on the page.
- A partial figure is its own row with status "partial" and what it covers. It never fills the figure's row.
- Source titles come from one extra read of `sources` by URL. The scoreboard's own read is not changed.
- The JSON file wraps the rows with: the generation time, the license, the site URL, the methodology URL, the measures and their labels, and the "not ranked yet" list.
- The CSV has a header row and no comment lines, so it loads straight into a spreadsheet. The license and the generation time are stated on `/data` and in the JSON.
- Both routes use the same hourly revalidation as the homepage, and the admin and fix routes that revalidate `/` also revalidate them, so a file never lags the page by more than the page lags the database.

The citation block gives one plain-text citation: site name, page title, the range of figure dates, the URL. The copy button is the only client component.

## Must not change

Any scoreboard value, order, label or rule. The scoreboard's database reads. `AGENTS.md`.

## Acceptance tests

`scripts/test-data-export.ts`, no database:
1. A fixture with six operators yields 24 figure rows in the homepage's column and row order.
2. An undisclosed cell has status "not disclosed" and an empty value, in the CSV and the JSON. Nothing is zero.
3. A withheld cell has status "withheld" and an empty value.
4. A floor note yields bound "floor"; an approximate note yields "approximate"; no note yields "exact".
5. A partial figure is its own row with status "partial" and its scope, and the figure's own row still says "not disclosed".
6. A press figure carries the tier "press"; a company figure "company".
7. A value with a comma or a quote in a note is escaped so the CSV parses back to the same rows.
8. Every figure row in the JSON equals the matching cell in `buildScoreboard`'s output for the same input.
9. The `/data` page text names the license and both files, and contains no em dash.
