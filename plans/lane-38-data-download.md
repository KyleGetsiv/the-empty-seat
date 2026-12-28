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

Every row carries: operator, operator slug, measure, measure label, value, bound (exact, floor or approximate, read from the reviewed note by the same `figureBound` the cell uses), status (figure, not disclosed, withheld or partial), unit, date, what the date means (the figure's own as-of date, or the day it was recorded), source tier, source URL, source title, source publisher, scope, the reviewed note, whether the figure is older than 100 days, and whether it leads its row.

Rules:
- A cell with no figure is written "not disclosed" in the status column with an empty value. Never zero.
- A withheld figure (on file, no source) is written "withheld" with an empty value, as on the page.
- A partial figure is its own row with status "partial" and what it covers. It never fills the figure's row.
- Source titles come from one extra read of `sources` by URL. The scoreboard's own read is not changed.
- The JSON file wraps the rows with: the generation time, the license, the site URL, the methodology URL, the measures and their labels, and the "not ranked yet" list.
- The CSV has a header row and no comment lines, so it loads straight into a spreadsheet. The license and the generation time are stated on `/data` and in the JSON.
- Both routes use the same hourly revalidation as the homepage, and `revalidateOperatorPages` (`lib/revalidate-figures.ts`), which every admin action that changes a figure already calls, revalidates `/data` and both files too. A write through the fix route revalidates nothing, here or on the homepage, so after one the page and the files each wait for the hour and can differ from each other until both have refreshed.
- A text field that a spreadsheet would run as a formula (it starts with `=`, `+`, `-` or `@`) gets a leading apostrophe in the CSV. The JSON holds the text unchanged.

The live site check (`lib/checks/live-site.ts`) follows the links on `/data` and would otherwise judge the files by the rules for a page, where every date in a file reads as a raw date. It gains rules for a data file instead, and `/data` joins the pages every run must visit.

The citation block gives one plain-text citation: site name, page title, the range of figure dates, the URL. The copy button is the only client component.

## Two pull requests

The roadmap asks for two things under this heading: the files, and a copyable citation on each scoreboard figure and each earnings permalink. They touch different pages, so they ship as two small pull requests under this one plan. Lane 38 is not done until both are merged.

**38a: the files.** Everything above.

**38b: citations on figures and permalinks.**
- Operator profile (`/operators/[slug]`): each of the four figures gets an anchor (`#fleet-size`, `#cities-live`, `#autonomous-miles`, `#paid-rides`) and a "Cite" disclosure under it holding one plain-text citation and a copy button. The disclosure is a `details` element, so it opens with JavaScript off.
- A figure's citation reads: operator, measure, the number with its floor or rounding mark, who stated it, what the date means and the date, the source URL, then "via The Empty Seat" and the permalink to that anchor. An undisclosed or withheld figure has no citation.
- Scoreboard (`/`): one line under the table says each figure can be cited from its operator's page, and each operator name already links there. The compact cell itself does not change; it is held by several tests and the live site check.
- Earnings permalink (`/earnings/[slug]`): a "Cite this" block in the provenance section: the filer, the document type and date, the document's own URL, then "quotes verified by The Empty Seat" and the permalink.
- One pure function per citation in `lib/citations.ts`, so the wording is tested without rendering a page.

Decided while writing 38b:
- A press or community figure's citation says in words that the company did not state it. A citation gets pasted into a memo without the page around it, so the tier has to travel inside the sentence.
- A citation carries every qualifier the page shows beside the figure: its scope ("covers US only"), the reviewed caveat in full, and the supervision note on a miles figure. Without them the copied sentence would claim more than the page does. (Codex, on the first draft, which used the caveat only for the + or ~ mark.)
- A figure with no source is never cited, by the same rule that keeps it off the scoreboard.
- The earnings citation says "quotes checked word for word against the source" only when the page shows at least one approved quote. A document with none is "listed", nothing more.
- Dates in a citation are written out (December 22, 2026). The reader adds their own retrieval date.
- The deep dive pages render the same figures component without an origin, so they show the anchors and no citation. A figure is cited from its operator page, which is the address the citation gives.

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
7b. A note beginning with `=` is written as text, and a number is never prefixed.
8. Every figure row in the JSON equals the matching cell in `buildScoreboard`'s output for the same input.
9. The `/data` page text names the license and both files, and contains no em dash.
9c. `revalidateOperatorPages` names `/data` and both files, and all three refresh hourly.
9b. The live site check visits `/data` on every run and reads the two files as files: it passes the real ones, and fails a file that is empty, is not valid JSON, or has no header row. In both files, row by row, it fails a blank written as a number, a figure with no number, no source link or no date, an unknown status, and a CSV row with the wrong number of fields.

`scripts/test-citations.ts` (38b), no database:
10. A company figure's citation holds the operator, the measure, the number, "as of" and the date, the source URL and the permalink with the right anchor.
11. A floor is cited as `7,000+` and a rounding as `~2,000,000`. A press figure's citation says press.
12. A figure dated by its recording day says "recorded", not "as of".
13. An undisclosed cell and a withheld cell render no citation and no "Cite" disclosure.
14. The profile renders four anchors, and a "Cite" disclosure for each figure that has one, as `details` elements.
15. An earnings permalink's citation holds the filer, the document type, the event date, the document URL and the permalink. A document with no approved quotes still gets one, worded without "quotes".
16. No citation contains an em dash.
11b. A scoped figure's citation says what it covers; a caveat that the source did not call the rides paid is in the paid rides citation in full; a floor note is both the mark and a sentence; nothing is added when there is nothing to add.
