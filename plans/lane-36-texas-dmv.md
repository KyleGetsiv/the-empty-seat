# Lane 36: Texas DMV authorized vehicles

Approved by the owner on 2026-12-27 (the series), and again that evening (a PDF-reading package, and "show both" under Tesla's fleet cell). From `plans/roadmap-2027-01.md`, weeks 2 to 3, brought forward because nothing else was waiting on the owner.

## What the source is

The Texas Department of Motor Vehicles runs the Automated Motor Vehicle Authorization Program. Its program page (`https://www.txdmv.gov/AVprogram`) links a one-page PDF, "Company and Vehicle Summary Report", about every two weeks: October 29, November 16, December 1 and December 14, 2026 so far. Each row is a company and a count of automated motor vehicles. The report ends with its own totals: on December 14, 18 companies and 4,678 vehicles.

## What the number is, and is not

It counts vehicles **authorized** under the state program. It is not vehicles in service and it is not a fleet size: an operator can hold authorizations for vehicles that are parked, in testing or not delivered. Tesla's count rose from 1,306 to 2,295 in four weeks.

So:
- It is stored as its own metric, `tx_authorized_vehicles`, scope "Texas", tier `regulatory`, stated by the Texas Department of Motor Vehicles. Never as `fleet_size`, and never as `fleet_size_partial` (which holds a press figure the owner chose and shows the newest row only).
- It never fills a scoreboard cell, never ranks, and never counts toward "N of 4 disclosed".
- Wherever it is shown it is called "authorized in Texas", with the date and a link to the report.

`disclosed_metrics.attribution` has no value for a regulator ('company', 'investor', 'media', 'analyst'). `schema.md` already says a regulatory row gets its tier by setting `source_tier` explicitly, and that an explicit tier survives. These rows leave `attribution` at its default and set `source_tier` to `regulatory` and `stated_by` to the regulator. No migration.

## Two pull requests

**36a: the reader.** Find the reports, read the PDF, store the figures, on a schedule with a heartbeat. No page changes.

**36b: the pages.** The Tesla deep dive gets the series; the fleet page gets a line per operator that has one; under Tesla's "Not disclosed" fleet cell on the scoreboard, the Texas count is shown beside the press figure, each labeled (the owner's choice, 2026-12-27: "show both"); the data files gain the rows.

36b is built after 36a has run once and the figures on file have been compared with the reports.

## How (36a)

- `lib/scrapers/pdf-text.ts`: the text of a PDF as positioned pieces, through `pdfjs-dist` (Mozilla's reader; a development dependency, imported only by scheduled jobs).
- `lib/scrapers/txdmv.ts`, pure:
  - `reportLinks`: report links on the program page, by file name (`AV_Program_Report_MMDDYYYY.pdf`), only on `txdmv.gov` over https.
  - `parseTxReport`: every number in the right-hand column is a row; every piece of text in the left-hand column belongs to the number nearest to it in height. That handles a company name that wraps onto two lines with its count set between them, which the December 14 report has.
  - **The report's own totals are the gate.** A reading is accepted only if the rows found number the stated total of companies and add up to the stated total of vehicles. A report that does not reconcile is refused whole.
  - `companySlugFor`: a report row is matched to a company by a word only that company's name holds. Tracked: Tesla Robotaxi, Waymo, Zoox, Avride, May Mobility, Nuro. The trucking operators are not stored. A name matching two companies is not guessed at, and two rows matching one company are neither summed nor picked between.
- `lib/scrapers/txdmv-run.ts`: one run, with everything it touches passed in, so the whole run is tested with fakes. It reads every report not yet finished, and the newest again in case it was restated. No source row is created for a report that was not read.
- **The file is kept first** (Codex review, pull request 134; `AGENTS.md`: raw documents go to Storage so extraction can be re-run). Each PDF is saved to the private `scraped-raw` bucket under `txdmv/`, with its hash in the name so a file the state replaces does not overwrite the copy earlier figures came from. The source row carries the storage key and the hash before any figure is written. If the file cannot be saved, nothing is written from it. A report that cannot be read is still saved.
- **Finished is its own state** (same review). A source row is created before the figures, so its existence cannot mean the figures are in. A report is finished when this reader archived it and stamped the source row (`scraped_at`) after the last figure was written. A failed write, or two report rows matching one company, leaves it unfinished and it is read again on the next run.
- `scripts/run-scraper-txdmv.ts` and `.github/workflows/scrape-txdmv.yml`: Tuesdays and Fridays, and on demand with a dry run that reads, prints and writes nothing. Both fetches go through the same robots.txt and two-second rules as every other fetch here (`fetchBytesAllowed`, added to `lib/refresh/polite-fetch.ts`).
- Heartbeat `scrape-txdmv` in `job_runs`, watched by `lib/job-health.ts`.

## What the owner sees after the first run (before 36b)

Only the changelog. Every stored figure is logged by the database (migration 0023), so the first run adds a "New" line per company per report to `/changelog` and its feed, reading "Tesla Robotaxi, Vehicles authorized in Texas: 2,295 · as of Dec 14, 2026 · regulator · source". No scoreboard cell is marked "changed": the figure is not one of the four measures. Every other reader of the figures table asks for its own metric by name, so nothing else shows the new rows until 36b.

## 36b as built (2026-12-27)

One rule decides which rows any page may show (`isTexasRow` in `lib/texas-authorized.ts`): the regulator's own, scoped to Texas, sourced and positive. One sentence carries the caveat wherever the figure appears (`TX_EXPLAIN`): authorized, not in service, not a fleet size.

- **Scoreboard.** Under an empty fleet cell, the press part (if any) and then "2,295 authorized in Texas", its date linking to the report, marked "regulator". Both, each labeled (the owner's choice). Beside a real fleet figure it is left off: two numbers in one cell would read as a disagreement. It is never the cell's figure, and it does not change "N of 4 disclosed", the leader mark or the order.
- **Operator pages and deep dives.** "Authorized in Texas": every report on file for that operator, newest first, with the change on the report before. Rendered from the rows those pages already read; no new query.
- **Fleet page.** "Authorized in Texas, by company": every company with a count on file (ranked or not) across the newest six reports, largest first. Every number links to its report, which is also what the live check requires of `/fleet`. "Not listed" where a company was not in a report, never zero.
- **Data files.** A row of its own with status `authorized`, after the operator's fleet rows, for every ranked operator that has one, including those whose fleet cell is filled. The JSON's reading rules and the `/data` page explain the status. `leads_row` is always false.
- **llms.txt** gains one line on how to read it.

Tests: `scripts/test-texas-display.ts` (9).

## Why this may publish without review

`AGENTS.md`: a regulator's file parsed by code may publish. The parse is checked against the report's own printed totals, the company match is exact or absent, and the figure is labeled as what it is. A model reads nothing here.

## Needs the owner's yes

Already given: a PDF package (`pdfjs-dist`), and the series itself. Nothing else on the owner-yes list is touched: no secret, no migration, no change to what may publish beyond a regulator file parsed by code.

## Order of running

1. Merge 36a. Run the workflow as a dry run and read the log against the four reports.
2. If every report reconciles and the tracked rows match the PDFs, run it for real.
3. Build 36b against the stored figures.

## Acceptance tests

`scripts/test-txdmv.ts`, no network, no database. The PDF fixtures are built in the test as real PDF bytes laid out like the December 14 report.

1. Report links: found, oldest first, deduplicated; a link off the state's site, not https, or with an impossible date is dropped.
2. PDF bytes become positioned text.
3. The December 14 report reads to 18 companies and 4,678 vehicles, from PDF bytes.
4. The wrapped name is one company; its neighbors keep their own counts.
5. Labels and values stored as separate pieces read the same.
6. Refused, each with its reason: totals that disagree with the rows, a row that lost its count, a count that is not a number, a missing date, header or totals, an empty table, a count with no name.
7. Company matching, including the trucking operators (not matched), "Tesla" without "Robotaxi" (not matched) and a name that matches two companies (not matched).
8. The plan: one regulator figure per tracked company on file, metric `tx_authorized_vehicles`, never `fleet_size`; companies tracked but not on file are named in the log; two rows for one company write nothing for it.
9. A run reads every report not on file and writes each figure.
10. Reports on file are skipped except the newest; an unchanged figure is not a change; a restated one is.
11. A dry run writes nothing and creates no source row.
12. Failures: page not loading, page listing nothing, one report not downloading (the other is still read), a report that does not add up (nothing written, no source row), a file that is not a PDF.
12b. Order: archive, source row linked to the archive, figures, finished stamp. No archive, no figures. An unreadable report is still archived. A dry run archives nothing.
12c. Two reports to backfill, one company's write fails in the older one: the others are written, the report stays unfinished, the next run reads it again and writes only the missing figure, and the run after that leaves it alone.
12d. Finished needs both this reader's archive and the stamp; a hand-made source row for the same address does not count. A failed stamp is reported and retried.
13. The workflow, the heartbeat name and the health expectation exist and agree.
