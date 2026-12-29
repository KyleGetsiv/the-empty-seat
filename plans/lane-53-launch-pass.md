# Lane 53: launch readiness pass

The owner asked on 2026-12-28 for a launch readiness pass: walk the launch checklist and the public pages, fix what is found, and report what only he can check. Launch is January 10, 2027; the freeze is January 8.

## What was looked at

- The live site check's latest run and its notes (121 pages, 0 problems).
- In a browser at phone width, on 2026-12-28: the homepage, `/waymo`, `/waymo/financials`, `/zoox`, `/data/freshness`. The maps could not be drawn in the agent's browser and were not seen.
- `plans/launch-checklist.md`, line by line, against what has shipped.

## What was found and fixed

1. **`/waymo`, above the California chart.** "Waymo completed 10.48M trips in California in 2025, declining 3.2% quarter over quarter in Q3 2026." One sentence joined a 2025 total to a 2026 change. It is now two sentences. The same paragraph called California "Waymo's largest and most closely regulated market", which nothing on file supports; it now says only that California is the only state that publishes quarterly trip data.
2. **`/waymo`, milestones.** The newest was dated August 14, 2026. Two are added, each from Waymo's own post read on 2026-12-28: public riders in Denver, San Diego and Tampa (September 1, 2026) and the year in review (December 22, 2026). File: `data/fixes/2026-12-28-waymo-milestones.json`. Insert only; undo in Admin, Milestones.
3. **The checklist** was two days and forty pull requests out of date. It now lists the pages that exist, the migrations that are merged, and three new items that are the owner's: the maps on his phone, three calls on Waymo financials, and the new public wording.
4. **The roadmap** records that the feed and the freshness page are done and that the owner dropped "remaining earnings companies".

## Found and left for the owner

- Denver is listed as public since September 2026. Waymo's September 1 post describes riders signing up and being let in over time. Whether that is "public" or "waitlist" is his call; the row has a source on file and was not touched.
- Two raw dates inside stored notes (a WeRide fleet note on `/fleet`, a stated-by line on Waymo's March 2026 ride count). The site check lists them as notes. Cosmetic.
- No map has been seen drawn by an agent.

## Tests

No new test file. The existing suite covers the chart sentence's file through the methodology test, and the fix file through `scripts/test-data-fixes.ts`, which validates every file in `data/fixes/`.
