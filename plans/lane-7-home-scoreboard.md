# Lane 7: the scoreboard becomes the homepage

Written 2026-12-22. Front-end lane. Owner decision of 2026-12-22: "Yes, make it the homepage", after the refreshed figures were approved in the review inbox.

## Goal

A reader who arrives at the site sees who is ahead in robotaxis, on reviewed figures. The Waymo-first page that was the homepage is kept, whole, at its own address.

## What the owner should see

- `/` is the scoreboard: the same table, sentences and notes `/scoreboard` showed.
- `/waymo` is the old homepage, unchanged: thesis, key figures, trajectory, operations, milestones, with the same anchors.
- `/scoreboard` sends the reader to `/`.
- The navigation reads: Scoreboard, Waymo, Landscape, Earnings, Methodology. The four links that pointed at sections of the old homepage are gone; those sections are one click away under Waymo.

## Data

No table changes and no new reads.

## Must not change

- The scoreboard's rules: measures, ranking, column order, tiers, the withheld rule, the 100-day freshness rule.
- The content and anchors of the old homepage's sections.
- `/landscape`, `/earnings`, `/methodology`, the operator profiles, the admin.
- `SITE_PUBLIC`. This does not make the site public.

## Decisions

- A redirect that can be taken back (307), not a permanent one: browsers cache a permanent redirect.
- Admin changes refresh `/` and `/waymo` at once, as they did `/scoreboard`.

## Acceptance tests

1. The homepage renders the scoreboard section and none of the old sections; `/waymo` renders all six old sections in their old order.
2. `/scoreboard` redirects to `/` with a temporary redirect.
3. The navigation has no link to a homepage anchor and links only to routes that exist.
4. The refresh helper names `/` and `/waymo`.

## Not in this lane

"Testing in N more" under a cities figure (owner decision, 2026-12-22). A first build counted `cities` rows with status `employee`. Review stopped it: `cities` has no source and no as-of date for a city's status, so the count would have been an unsourced number on the homepage, sitting under another figure's source. It needs a schema change first (a source and a status date on each city) and sourced rows, in its own lane. The helper code is parked on branch `wip/testing-cities`.

## What to click

`/`, `/waymo`, `/scoreboard` (should land on `/`), and each navigation link.
