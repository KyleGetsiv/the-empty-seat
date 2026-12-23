# Lane 1: scoreboard on real data

Written 2026-12-22. Front-end lane (Claude). No migration. Depends on: bake-off A (merged).

## Goal

A public page, `/scoreboard`, that renders the "who is ahead" table from what is already in the database, with nothing invented and nothing hidden about how old or how solid each number is.

It is NOT the homepage yet and is NOT added to the navigation. Replacing the homepage is a separate, owner-approved step once the data behind the table is fresh.

## Where the numbers come from

The latest `competitor_snapshots` row per operator program, the same read the landscape page uses. No new table.

| Scoreboard measure | Snapshot column |
|---|---|
| `fleet_size` | `vehicle_count` |
| `cities_live` | `cities_serving_public` |
| `driverless_miles` | `autonomous_miles_cumulative` |
| `paid_rides` | `weekly_rides` |

Tier, from the snapshot's `disclosure_quality` (one tier per snapshot, so all four cells of an operator share it): `regulatory` to `regulatory`; `company_disclosed` and `earnings_disclosed` to `company_disclosed`; `press_reported` to `press_reported`; `estimated` to `community_tracked` (an estimate must not lead a row, and that is the tier that cannot).

`asOf` is `snapshot_date`. `sourceUrl` is the snapshot's source URL. A snapshot with no usable source URL is withheld: its figures are not shown or ranked, and the cell says so.

**The date is when the figure was recorded, not when it was disclosed.** A snapshot has one date for all its columns, and a snapshot can carry forward an older disclosure: the Waymo row dated 2026-08-15 holds a miles figure its own notes date to February (Codex review, pull request 14). So on this page the date is labeled "recorded", its tooltip says the disclosure may be older, and the summary sentence speaks of when figures were recorded. The stale marker is therefore a floor: a figure is at least that old. True per-figure dates arrive with lane 6, which enters refreshed figures in `disclosed_metrics` (one row per metric, with its own `as_of`, source and tier); the scoreboard then reads those in preference to a snapshot column.

Ranked operators, by program slug, in the rebuild plan's set: `waymo-one`, `tesla-robotaxi`, `zoox`, `apollo-go`, `pony-ai`, `weride`. Emerging, listed below the table without ranks: `uber-nuro-lucid`, `motional`, `avride`, `may-mobility`. A ranked program with no snapshot still gets a column, all "Not disclosed". A program missing from the database is omitted and logged, never invented.

## Two honesty problems this page must show, not solve

1. **Staleness.** The snapshots were entered in August 2026 and the field has moved. Every cell already shows its as-of date. In addition, a cell whose as-of date is more than 100 days before the build date (120 when this was written; tightened to 100 on 2026-12-22 to match the data refresh plan) gets a visible "may be out of date" marker, and the page says in one sentence above the table how old the oldest and newest figures are. Both are computed, never hardcoded.
2. **The miles row is not like for like.** The column holds cumulative autonomous miles as each operator defines them, and some programs run with safety operators. The row is labeled "Autonomous miles" with a tooltip saying definitions differ, and a program whose `supervision` is not `driverless` shows its supervision label in that cell. Renaming the locked measure "driverless miles" on screen is flagged to the owner in the pull request; the mapping does not change.

## Files

- `lib/scoreboard-data.ts`: `snapshotToCells()` and `programsToScoreboardInput()`, pure, plus `getScoreboardOperators()` which reads through `lib/supabase/public.ts`.
- `app/(public)/scoreboard/page.tsx`: ISR 3600s, noindex inherited from the site gate.
- `components/scoreboard/Scoreboard.tsx`: gains the stale marker, the per-cell supervision note, and the two things worth keeping from the unmerged Codex build (a labeled, keyboard-focusable scroll region; a "scroll sideways" hint on narrow screens).
- `scripts/test-scoreboard-data.ts`.

## Acceptance tests

1. Each `disclosure_quality` maps to the tier above; an unknown value throws.
2. A snapshot with null columns yields null cells, never zeros.
3. Only the six ranked slugs become columns, in any input order; emerging slugs are returned separately; an unknown slug is ignored.
4. A ranked slug with no snapshot yields four "not disclosed" cells.
5. The stale rule: 100 days is not stale, 101 is (was 120 and 121; see above); the reference date is a parameter, not the clock.
6. `estimated` figures cannot lead a row (through `buildScoreboard`).
7. The oldest and newest recorded dates in the summary sentence come from the data.
8. A figure from a snapshot with no usable source URL is withheld: not shown, not ranked, and reported.

## Must not change

The homepage, the navigation, `/landscape`, `lib/landscape.ts` behavior, any table.

## What to click

The preview's `/scoreboard`: six real operators, each figure with tier, date and source link; stale markers on old figures; the miles row labeled "Autonomous miles"; the emerging operators listed underneath. Every number should match the same operator's row on `/landscape`.
