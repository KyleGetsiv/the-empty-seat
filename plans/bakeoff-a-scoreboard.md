# Bake-off A: scoreboard logic, component and preview

Written 2026-12-22. Built twice, once by Claude Code and once by Codex, from this file alone. See `plans/bakeoff-rules.md` for how the two builds are compared. Front-end lane, no database, no migration.

## Goal

The "who is ahead" table from `plans/rebuild-2026-12.md`: operators as columns, four measures as rows, the leader of each row bold, the operator that leads the most rows in the left column with a thick border. This workstream delivers the ordering logic, the component and a preview page fed by a fixture. Wiring it to real data is a later workstream.

## What the owner should see

On the Vercel preview only, at `/preview/scoreboard`: the table rendered from a fixture of six invented operators named "Operator A" to "Operator F", under a visible banner reading "Fixture data, not real operators". In production the route returns 404.

## Files

- `lib/scoreboard.ts`: types and the pure function `buildScoreboard`.
- `components/scoreboard/Scoreboard.tsx`: a server component that renders the result.
- `lib/scoreboard-fixture.ts`: the fixture. Invented names and round invented numbers only. Never a real operator name or a real figure.
- `app/(public)/preview/scoreboard/page.tsx`: calls `notFound()` when `process.env.VERCEL_ENV === "production"`.
- `scripts/test-scoreboard.ts`: the tests below. Raise `MIN_TEST_FILES` in `scripts/run-tests.mjs` by one.

## Rules for `buildScoreboard`

Input: a list of operators (`slug`, `name`) and, per operator per measure, a cell: `value` (number or null), `asOf` (ISO date or null), `tier` (`company_disclosed`, `regulatory`, `press_reported`, `community_tracked`, or null), `sourceUrl` (string or null).

Measures, in this fixed row order: `fleet_size`, `cities_live`, `driverless_miles`, `paid_rides`. Higher is better for all four.

1. A null `value` means not disclosed. It is never treated as zero and never leads a row.
2. A `community_tracked` value is displayed with its label but cannot lead a row.
3. The row leader is the highest eligible value. A tie makes every tied operator a leader of that row.
4. A row with no eligible value has no leader.
5. An operator's `rowsLed` is the number of rows it leads, counting ties.
6. Column order: `rowsLed` descending; then `paid_rides` eligible value descending, with no eligible value last; then `name` ascending.
7. The first column is marked `isOverallLeader` only if its `rowsLed` is at least 1.
8. Each operator carries `disclosedCount`: how many of the four measures have a non-null value in the `company_disclosed` or `regulatory` tier.
9. The function is pure: no I/O, no dates read from the clock, input not mutated.

## Rules for the component

- A real `<table>` with a `<caption>`, `<th scope="col">` for operators and `<th scope="row">` for measures.
- Leader cells are bold. The overall leader's column has a thick border in the accent color.
- A null value renders the words "Not disclosed", never a dash, a zero or an empty cell.
- Each disclosed cell shows the value, a short tier label, the as-of date, and a link to the source when `sourceUrl` is present. Tier labels use the existing `<Tooltip>` or `<Term>` component.
- Column headers show the operator name and "N of 4 disclosed".
- On a narrow screen the table scrolls sideways with the measure column fixed.
- No em dashes in any string. Numbers formatted with thousands separators.

## Acceptance tests (in `scripts/test-scoreboard.ts`)

1. A single clear leader per row: correct leaders, `rowsLed`, and column order.
2. Null is not zero: an operator with all nulls leads nothing and sorts last, even when another operator's value is 0.
3. A `community_tracked` value larger than every other value does not lead; the next eligible value does.
4. A two-way tie in a row marks both as leaders and adds 1 to each `rowsLed`.
5. A row where every value is null or community-tracked has no leader.
6. Column-order tie on `rowsLed` is broken by `paid_rides`, then by name.
7. No operator leads any row: no `isOverallLeader`, order falls through to `paid_rides` then name.
8. `disclosedCount` counts only `company_disclosed` and `regulatory` cells.
9. The input arrays and objects are unchanged after the call.
10. The fixture contains no real operator name (Waymo, Tesla, Zoox, Baidu, Apollo, Pony, WeRide, Nuro, Motional, Avride, May Mobility).

## Must not change

Existing pages and routes, the navigation, `lib/landscape*.ts`, and any database table. Do not add the scoreboard to the homepage or the nav.

## What to click

The preview deployment's `/preview/scoreboard`: six invented operators, the fixture banner, one column with a thick border on the left, bold leaders, at least one "Not disclosed" cell and at least one community-tracked cell that is visibly labeled and not bold.
