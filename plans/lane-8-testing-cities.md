# Lane 8: "Testing in N more" under the cities figure

Written 2026-12-23. Two pull requests: one schema (schema lane), one front end. Owner decision of 2026-12-22: a cities figure counts only cities an operator is live in, with "testing in X more" in small type under it.

## Why this needs a schema step

A first build (pull request 29) counted `cities` rows with status `employee`. Review stopped it. `cities` records a status but not where the status came from or when it was true, so the count would have been an unsourced number on the homepage, printed under another figure's source. Every published number needs a source, an as-of date and a tier.

## Part 1: schema (migration 0018)

Add to `cities`, both nullable, no backfill:

- `status_source_id uuid references sources(id)`: the source that supports the city's current status.
- `status_as_of date`: the date that source says the status held.

Adds two columns. Changes, narrows and deletes nothing; existing rows keep working with both empty. No RLS change (`cities` policies cover new columns). Not on the owner-yes list.

The admin city form gains the two fields (a source picker, as the disclosed-metrics form has, and a date). The audit trigger already covers `cities`.

Acceptance: the migration applies twice cleanly on staging; existing rows are unchanged (row count and a checksum of the old columns before and after); a city can be saved with and without the two fields; `status_source_id` refuses an id that is not in `sources`.

## Part 2: the line on the scoreboard

- A test city counts only if it has status `employee`, a `status_source_id` and a `status_as_of`. A test city without them is not counted and is listed in a server log line, so the gap is visible.
- The count is its own fact with its own attribution: under the cities figure, "Testing in N more", with a tooltip that names each city, its source (linked) and its date. Its tier is the weakest tier among its sources, and it is labeled.
- Stale rule: a test city whose `status_as_of` is older than the scoreboard's freshness window (100 days) is not counted.
- It renders when the cities cell has a value, and also when the cell says "Not disclosed" (then "Testing in N"). The first build lost the line in that case.
- The helper functions from the first build are on branch `wip/testing-cities` and can be reused.

Acceptance: counts only sourced, dated, fresh `employee` cities for the right program (a city with no program belongs to its company's program); zero renders nothing; the line renders under a figure and under "Not disclosed" (a rendering test, not only a string test); the tooltip lists every counted city with its source link and date; a count never changes which operator leads the cities row.

## What the owner does

After part 1 merges: for each city an operator is testing in, make sure it is in the admin with status "Employee-only", a source and a date. Corrected 2026-12-23: `schema.md` records no employee-only cities for Waymo since the September 2026 roster update (the four from July moved to waitlist), so there may be none on file today and the line will show nothing until some are entered. I can research and propose them.

## Must not change

Scoreboard measures, ranking, column order, the withheld rule. The cities figure itself.

## What to click

Part 1: `/admin/cities`, open a city, see the two new fields. Part 2: the homepage, under the cities row.

## Part 2 as built (2026-12-24)

Built as specified, with three details the spec left open. A test city dated in the future is not counted (it is listed in the log line with the others). The tier is printed beside the line in one word, for example "(press)", and each city's own tier is in the tooltip. The line also renders under a withheld cities figure, worded without "more". As of this date the live database holds two such cities, both Zoox (Austin, Miami), both press-reported.
