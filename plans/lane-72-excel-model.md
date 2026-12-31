# Lane 72c: the Waymo models as an Excel workbook

## Goal

The owner, 2026-12-30, on the revenue build's download: "The downloadable
CSV file needs to have formulas and classic investment banking format with
hard blue for hard codes, black for formulas, etc. It needs to feel like
somebody could download the Excel sheet and then build their own model or
mess with the inputs as well as mess with it on the website as well."

Asked what the file should hold, he chose the revenue build and the unit
economics, in one workbook.

## What the owner should see

On `/waymo/financials`, under Download and in the list of links at the top:
`waymo-model.xlsx`. Opened in Excel, Numbers or Google Sheets:

- **Revenue build.** The fare (blue). Every disclosed weekly paid ride
  count with its date, who stated it and its source (blue). Then the
  build: a column per quarter and one for the last twelve months, a row
  for each straight line between two counts, and under them paid rides,
  the average weekly pace, the fare and revenue. Then each year, the
  run-rate and LTM revenue. Change the fare or a count and all of it moves.
- **Unit economics.** The assumptions (blue), the fare taken from the
  first sheet, each vehicle's cost estimate (blue), and the statement per
  vehicle: revenue through contribution profit after depreciation,
  margins and payback period, all formulas. Paid rides per vehicle per
  day is worked out on the sheet: the fleet size Waymo stated (blue, with
  its source link below) and the paid ride count for that day, read from
  the first sheet. (Added after Codex's review of pull request 198: the
  first version carried the figure as a bare number.)

The CSV stays beside it for a reader who wants the plain table.

## How

- `lib/xlsx.ts`: a writer for .xlsx with no package behind it. An .xlsx is
  a zip of XML parts. The zip stores its files uncompressed and carries
  its own CRC-32. Styles are a fixed list: inputs blue, formulas black, a
  rule above a result. Each formula cell also carries the value it works
  out to, and the workbook asks Excel to recalculate on opening.
- `lib/waymo-model-workbook.ts`: the two sheets, built from the same
  disclosures, vehicles and starting values the page uses. The stored
  values come from the page's own functions.
- `app/(public)/waymo/financials/model.xlsx/route.ts`: the file, rebuilt
  hourly like the page.

No package is added. AGENTS.md asks before adding one, and the format is
small enough to write by hand.

## What must not change

- The page's figures, and the CSV.
- A model stays a model: both sheets say so in their first lines, every
  result row says "model", and the workbook is not listed with the site's
  data files, on the scoreboard or in the changelog.
- No disclosed figure without its source: each count sits beside its
  source link, and each vehicle cost has its source under the statement.

## Acceptance tests (`scripts/test-model-workbook.ts`)

1. Every formula, worked out again from the inputs alone by a small
   evaluator in the test, gives the value stored beside it.
2. An input is blue and has no formula; a formula is never styled as an
   input; a typed number is always marked as an input.
3. The revenue sheet equals the page's build: each quarter, each year,
   the run rate, the twelve months. No LTM column without a year of counts.
4. The unit economics sheet equals the page's statement at its starting
   inputs, takes its fare from the first sheet, and reads "n/a" for a
   vehicle that never pays for itself.
5. The file is a valid zip with the right parts, sizes and checksums, and
   is the same bytes each time.
6. The page links it, the route builds it from the page's reads, and
   `package.json` gained nothing.

Checked once by hand, outside CI: the file was opened and recalculated in
LibreOffice. All 246 formulas of a sample workbook matched their stored
values, and changing the fare and the rides input moved every dependent
figure as expected.
