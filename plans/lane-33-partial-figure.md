# Lane 33: a partial figure under "Not disclosed"

Asked for by the owner on 2026-12-27: Tesla's fleet cell should not be bare. Asked which partial figure, he chose **"300+ Cybercabs in Austin"**.

## The problem with doing it the easy way

A fleet figure for one city and one vehicle type must never become the fleet cell. The scoreboard takes the best `fleet_size` row whatever its scope, so storing 300 as `fleet_size` with a scope note would publish it as Tesla's fleet and rank it. The owner decided on 2026-12-26 that the cell reads "Not disclosed"; the wording guards send a one-city number to the inbox for the same reason.

## Goal

Under "Not disclosed" in a scoreboard cell, one small sourced line may say what part of the figure is known: "300+ Cybercabs in Austin", with its date linking to its source and its tier word. It is never ranked, never bold, never counted in "N of 4 disclosed", and never shown where the cell has a real figure.

## How

- **Stored as its own kind of row.** `disclosed_metrics` with metric `fleet_size_partial` (the column is free text; no migration). `scope` says what the number covers. Every existing reader filters by exact metric name, so no page picks it up by accident; that was checked for the scoreboard, the fleet page, the Waymo page and the earnings promotion.
- **It arrives through the proposal route, like any figure.** `Candidate.partial` (what the number covers). `buildProposal` then writes metric `fleet_size_partial`, puts `partial` in `scope`, and adds the gate reason `partial_figure`. `decideAutoApply` refuses a partial outright: it publishes only on an owner's approval. Only `fleet_size` may be partial for now.
- **Read.** `readMetricsByCompany` also reads `fleet_size_partial`. `partialLines` (pure, `lib/scoreboard-data.ts`) keeps, per ranked program, the newest partial row that has a source link and a known tier, and only when the cell itself is empty.
- **Shown.** `components/scoreboard/PartialLine.tsx`: the figure and what it covers, then the date as the source link and the tier word, in the compact cell's style (lane 32).

## The figure

Tesla's Robotaxi account on X said on 2026-10-10 that its Cybercab fleet in Austin had passed 300. The post cannot be fetched and stored by this site's fetcher, so the source on file is The Motley Fool's report of 2026-10-15, and the tier is press. The note says it is a floor, Cybercabs only, Austin only.

## What the owner should see

`/`, Tesla, fleet size: "Not disclosed", and under it "300+ Cybercabs in Austin", "Oct 10, 2026 · press". Tesla still reads "1 of 4 disclosed" and leads nothing on that row.

## Must not change

The fleet cell's value for any operator. The ranking. `/fleet`. The disclosure counts.

## Acceptance tests

`scripts/test-partial-figure.ts`:
1. `buildProposal` with `partial`: metric `fleet_size_partial`, scope is the text, reason `partial_figure`; without it, unchanged. A partial on any other measure, or an empty or overlong one, is refused.
2. `decideAutoApply` never applies a partial, even when every other guard passes.
3. `figuresForProgram` ignores a `fleet_size_partial` row: the cell stays empty, nothing is withheld.
4. `partialLines`: newest sourced row wins; a row with no source link or an unknown tier is not shown; a program whose cell has a figure gets no line.
5. Rendered: "Not disclosed", "300+ Cybercabs in Austin", the date as a link, "press". Not bold. The scoreboard built from the same input ranks Tesla's fleet as not disclosed and counts 0 for it.
