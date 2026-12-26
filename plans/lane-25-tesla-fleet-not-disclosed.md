# Lane 25: Tesla's fleet reads "not disclosed"

Owner's decision, 2026-12-26 (question card): the scoreboard should show Tesla's fleet as not disclosed.

## Why

The 21 on the scoreboard is a press estimate of unsupervised vehicles from August 2026. Tesla gives no fleet total. It has since been reported to run more than 300 Cybercabs in Austin alone, which is one city and one vehicle type, not a fleet.

## Goal

Tesla's fleet reads "Not disclosed" on the scoreboard, the fleet page, its profile and the landscape table, without deleting or editing the August reading.

## How

`competitor_snapshots` is a history: a refresh adds a row and never edits an earlier one. The fix route (lane 14) gets one new operation, `add_snapshot`, which inserts a new dated row for a program. The new Tesla row is dated 2026-11-09, states the one figure there is a source for (eight cities with unsupervised service, GCN, the figure already on the scoreboard) and leaves the fleet blank. Because the latest snapshot is the one every page reads, the blank is what shows.

The operation refuses unless the latest row on file is the one the fix names, holding the figure it names; it is "already in place" when run twice; it never updates, upserts or deletes a snapshot.

One sentence on `/landscape` named the "~21-vehicle" figure "shown in the table above" and is reworded.

## What the owner should see

- `/`: Tesla Robotaxi, Fleet size: "Not disclosed".
- `/fleet`: Tesla Robotaxi: "Not disclosed". One fewer operator counted as having only a press figure.
- `/landscape`: Tesla's row reads 8 cities, vehicles "not disclosed", badge "Press reported Nov 2026".
- Admin, Snapshots, Tesla Robotaxi: two rows, 2026-08-15 (unchanged) and 2026-11-09.

## Must not change

Tesla's cities figure (8), its miles figure, its supervision, its place in the column order except as the rule already computes it. Any other operator. The August row.

## Acceptance tests (`scripts/test-data-fixes.ts`)

1. A snapshot fix must name every figure, state at least one, use a known supervision and quality, and be dated after the row it supersedes and not in the future.
2. `decideSnapshot` inserts only over the named latest row with the named figure; refuses otherwise; is "already" on a second run; refuses to overwrite a row of the same date with other figures.
3. The script's branch decides before it writes and contains no update, upsert or delete on `competitor_snapshots`.
