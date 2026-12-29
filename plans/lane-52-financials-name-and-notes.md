# Lane 52: Waymo financials, two notes and one popup

Four small asks from the owner on 2026-12-28, answered on a card after lane 50.

## What the owner should see

1. **The page is called "Waymo financials."** `/waymo/financials` came to hold three things under the heading "Waymo revenue build". The heading, the browser title and every listing now say Waymo financials. The revenue build is its first section, with its own heading, and the three links under the page heading go to the three sections. The address does not change.
2. **Rides per vehicle leads with its caveat.** The first sentence now says the figure counts every vehicle in the fleet, in service or not, before it gives the two inputs.
3. **A note where passengers per trip jumps.** Under the California table, one line for any quarter in which passengers per trip moved by a fifth or more from the quarter before: what it was, what it became, that it is as filed, and that the filing does not say why. Computed from the filings, so it appears for Waymo's second quarter of 2026 (1.26 to 1.58) and for any other quarter that meets the rule, on either page. No cause is suggested.
4. **Every map's popup leads with the operator.** The Waymo, Tesla and Zoox maps now match the landscape map: operator in bold, city under it, the rest in gray. One function writes all three.

## Not asked for, fixed on the way

The Waymo map wrote a city's name into its popup as markup. City names come from the database, which only the owner edits, so nothing was exploitable today. The shared function escapes everything it is given.

## Tests

- `scripts/test-map-popup.ts`: the shape of the popup, lines that do not apply left out, hostile text escaped, all three maps using the function and none writing popup markup by hand.
- `scripts/test-cpuc-miles.ts`: the note on the real Waymo filings; a fall; just under and exactly a fifth; a missing quarter between two is not a step.
- `scripts/test-waymo-utilization.ts` and `scripts/test-waymo-revenue.ts`: the new first sentence, the page's name and the order of its sections.
