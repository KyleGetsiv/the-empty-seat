# Lane 68b: figures above the Financials button on the Waymo deep dive

The owner, 2026-12-29: "For financials, you can still link to a new page,
but flash some numbers in a big ribbon above the link, kind of like the
top of the waymo page. Run rate revenue, LTM revenue, best payback period
between their vehicles, maybe even the profit on a $20 trip."

## What it builds

Up to four figures in the Financials section of `/waymo`, above the
button, in the large serif type of the page's opening ribbon:

| Tile | What it is |
|---|---|
| Run-rate revenue | the latest disclosed weekly paid rides, times 52, times $20 |
| Last twelve months | the revenue build's rides for the 365 days to that count, times $20 |
| Fastest payback | the vehicle that pays for itself soonest in the unit economics statement |
| Left from a $20 ride | that vehicle's remainder after the costs listed and its own cost, per ride |

Each is the financials page's own arithmetic at its starting inputs
(`lib/waymo-financial-ribbon.ts`), read from the same rows, so the two
pages cannot disagree.

## Rules it follows

- Every tile is a model value: the word "model" beside its label, large
  and never bold, with one line saying what it stands on.
- A tile whose inputs are not on file is left out, never filled. Ride
  counts that do not reach back a year give no twelve-month tile.
- The fourth is "Left from a $20 ride", not a profit. The statement leaves
  out depots, field staff, support, software and overhead.
- Nothing from the ribbon reaches the scoreboard, a ranking, the data
  files or the changelog.

## What the owner should see

On `/waymo`, in Financials: four large figures in two rows of two on a
phone and one row of four on a wide screen, a line under them saying they
are models, then the button.

## What must not change

The financials page, the scoreboard, the page's other sections.

## Acceptance tests

`scripts/test-financial-ribbon.ts`: (1) each tile is the financials page's
arithmetic; (2) a tile with no inputs is left out; (3) no "profit" or
"margin"; (4) the page reads what the financials page reads, and the
ribbon stays off the scoreboard and data files.

`scripts/test-deep-dives.ts` asserted that the section prints no figure.
It now asserts that with no tiles, and that with tiles each figure sits
beside "model", above the button, and is not bold.

## For the owner to weigh

At the starting inputs the last two tiles are flattering: most of a fare
is left and a vehicle pays for itself within a year. That is the short
list of costs, as on the financials page. The ribbon puts those two
figures where a first-time reader sees them without the inputs beside
them.
