# Lane 7: the scoreboard becomes the homepage

Written 2026-12-22. Front-end lane. Owner decision of 2026-12-22: "Yes, make it the homepage", after the refreshed figures were approved in the review inbox. Carries a second owner decision from the same day: a cities figure counts only cities an operator is live in, with "testing in X more" in small type under it.

## Goal

A reader who arrives at the site sees who is ahead in robotaxis, on reviewed figures. The Waymo-first page that was the homepage is kept, whole, at its own address.

## What the owner should see

- `/` is the scoreboard: the same table, sentences and notes `/scoreboard` showed.
- `/waymo` is the old homepage, unchanged: thesis, key figures, trajectory, operations, milestones, with the same anchors.
- `/scoreboard` sends the reader to `/`.
- The navigation reads: Scoreboard, Waymo, Landscape, Earnings, Methodology. The four links that pointed at sections of the old homepage are gone; those sections are one click away under Waymo.
- Under a cities figure, where the cities on file show the operator running with employees only in other cities: "Testing in N more". With no live count in the cell: "Testing in N".

## Data

No table changes. One added read: `cities` rows with status `employee`.

## Must not change

- The scoreboard's rules: measures, ranking, column order, tiers, the withheld rule, the 100-day freshness rule.
- The content and anchors of the old homepage's sections.
- `/landscape`, `/earnings`, `/methodology`, the operator profiles, the admin.
- `SITE_PUBLIC`. This does not make the site public.

## Decisions

- A redirect that can be taken back (307), not a permanent one: browsers cache a permanent redirect.
- "Testing" means city status `employee`: running, with the operator's own staff as the only riders. `waitlist` cities carry public riders and `announced` cities carry none, so neither is testing.
- The testing line comes from the site's own `cities` table, not from an operator's "footprint" figure. A footprint that mixes live and test cities is not shown as a cities count.
- Admin changes refresh `/` and `/waymo` at once, as they did `/scoreboard`.

## Acceptance tests

1. `testingCityCounts` counts only `employee` cities, attributes a city to the program it names, and attributes a city with no program to its company's program.
2. `testingNote` returns nothing for zero, "Testing in N more" with a live count, "Testing in N" without one.
3. The homepage renders the scoreboard section and none of the old sections; `/waymo` renders all six old sections in their old order.
4. `/scoreboard` redirects to `/` with a temporary redirect.
5. The navigation has no link to a homepage anchor and links only to routes that exist.
6. The refresh helper names `/` and `/waymo`.

## What to click

`/`, `/waymo`, `/scoreboard` (should land on `/`), and each navigation link.
