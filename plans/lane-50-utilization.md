# Lane 50: utilization and empty miles

From the second outside review (2026-12-28), the one larger build on its list. The owner's answers the same day: store the mileage split in new columns, build both parts, and take targets out of the homepage filings list.

## Goal

A reader can see how hard the cars work, from the record: how many of a robotaxi's miles carry a passenger, and how many rides a vehicle gives in a day. Neither figure is on the site today.

## What exists

California's regulator (CPUC) has each permitted carrier file a monthly table. The scraper has read it since module 2.2 and keeps trips (as a weekly rate) and total miles. The same table splits the miles three ways, defined in Appendix A of Decision 20-11-046:

- Period 1: miles with no passenger and no pickup under way (waiting for a request).
- Period 2: miles from where the vehicle accepted a trip to the pickup point.
- Period 3: miles from pickup to drop-off.

It also gives passengers carried and passenger miles. Waymo files it for its deployment permit, Zoox for its pilot permit. In Waymo's first quarter of 2026 the three periods sum to the total within a hundredth of a mile.

## What the owner should see

- On `/waymo/financials`, under the revenue build: a "How hard the cars work" section. California, by quarter, from the regulator: share of miles with a passenger on board, miles per trip, passengers per trip. Then one line for Waymo as a whole: paid rides per vehicle per day, worked out from the two figures Waymo states (weekly paid rides and fleet size), with both inputs and their dates beside it.
- On `/zoox`: the same California table for Zoox's pilot permit.
- Every one of these is labeled as derived, never bold, and appears nowhere on the scoreboard, in a ranking, in the data files or in the changelog. The regulator's own figures (miles by period) are the record and are shown as the record, with the filing as source.

## What is honest and what is not

- A ratio of two figures from one regulator filing involves no assumption. It is labeled "derived from the filing".
- Rides per vehicle per day divides one company statement by another. Both are floors ("more than"), stated on different days, and the fleet includes cars not in service. It is labeled a model, with those three limits written beside it.
- Empty miles exist for California only. No other state publishes the split. The page says so and shows nothing for other states.
- Only Waymo states both a ride count and a fleet size, so only Waymo gets rides per vehicle. Nobody else is estimated.

## Pull requests

**50a: the columns** (migration 0025, `scripts/test-0025.sql`). Six nullable columns on `ride_estimates`. The owner merges it.

**50b: rides per vehicle** and the page section, from figures already on file. No migration.

**50c: the split.** After 0025 is applied to production: the scraper keeps the six figures, past quarters are refilled through the scraper's own workflow, and the California table appears on `/waymo/financials` and `/zoox`.

A separate small pull request takes guidance figures out of the homepage filings list.

## Tests

- 50a: the six columns exist, are nullable numerics, refuse a negative, and leave old rows and the table's four policies as they were.
- 50b, 50c: pure functions tested on the real filing rows kept as fixtures; a page test that the derived values are never bold and carry their label; the existing guard that the scoreboard and data files hold no model value.
