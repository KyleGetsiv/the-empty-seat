# Lane 13: fleet comparison, company figures only

Written 2026-12-24 by Claude (planner). Front-end lane: `app/`, `components/`, with its reads in `lib/`. No schema change.

## Goal

The rebuild plan's launch scope has "Fleet comparison with company-disclosed and regulator-registered figures in separate columns." On 2026-12-24 the owner chose to skip regulator data for launch (`plans/lane-4-source-check.md`: Texas has counts, California has none). So the page ships with what operators and the press have said, and says plainly that no regulator column exists yet.

What the page adds to the scoreboard's one fleet number per operator: every fleet figure on file for that operator, with its date, source, kind of evidence and the caveat that was reviewed with it. Fleet is the measure where definitions differ most (vehicles built, vehicles in service, robotaxis against all automated vehicles), and the scoreboard has room for one number.

## What the owner should see

`/fleet`, linked in the navigation.

- A table of the six ranked operators, largest fleet first. Each row: the figure the scoreboard shows, its as-of date, the kind of evidence in words, a link to the source, and "no newer figure since" when it is older than 100 days. An operator with no figure reads "not disclosed" and sorts last.
- Only a company's or a regulator's figure is ranked against the others. A press or community figure is shown in its row, labeled, below the ranked ones, so the order never mixes kinds of evidence.
- Under the table, per operator: every fleet figure on file, newest first, each with date, source, tier, scope when narrower than worldwide, and its reviewed note.
- One paragraph on why the numbers are not like for like, and one sentence that regulator registrations are not shown yet.

## Data

Reads only. The headline figure is the scoreboard's own fleet cell (`getScoreboardLiveInput`), so the two pages cannot disagree. The history is `disclosed_metrics` rows with `metric = 'fleet_size'` for each program's lead company. A row without a usable source link or with an unknown tier is not shown.

## Must not change

The scoreboard, its measures and its column-order rule. No table.

## Acceptance tests

1. Rows are ordered by fleet size among company and regulator figures; press and community figures follow, labeled; "not disclosed" is last. Ties keep name order.
2. The headline figure for each operator is the scoreboard's fleet cell, with its date, tier and source.
3. A figure older than 100 days is marked.
4. The history lists only fleet rows that have a source link and a known tier, newest first, with scope and note.
5. An operator with no figure and no history says "not disclosed" and "no fleet figure on file".
6. Every figure shown carries a source link, an as-of date and a tier in words.
7. The page is in the navigation and is refreshed when a figure changes.

## What to click

`/fleet`. Expect Waymo first with its 7,000 from the 2026 year in review, WeRide with 1,300, and "not disclosed" for operators with no figure on file.
