# Lane 73: deep dive titles, and the miles assumption

The owner, 2026-12-30, 7:04pm PT, after lanes 71 and 72.

## 73a: titles

His words: "There is no word Waymo in the title for the Waymo deep dive
page, so we need to add that there. Let's move that 925,000 weekly ride
figure down to the ribbon with the other 3 figures. Under the name Waymo,
let's just say subsidiary of Alphabet. And then for Zoox, let's say
subsidiary of Amazon. For all three of the deep dives, we don't need to
explain what level of supervision they're at. We don't need to say that
Tesla Robotaxi is part of Tesla. We can just drop all of that small gray
text below Tesla Robotaxi."

What the owner should see:

- `/waymo` opens with "Deep dives", the title "Waymo", "Subsidiary of
  Alphabet" under it, and the Jaguar drawing beside it. The big ride count
  is gone from the top.
- The ribbon under it holds four figures: weekly rides, cities served,
  California trips and California miles. Two to a row on a phone.
- `/zoox`: "Subsidiary of Amazon" under the name. `/tesla`: nothing under
  the name. No page says a supervision level under its title.

How: one component, `components/deepdive/DeepDiveTitle.tsx`, draws the
top of all three pages. The line under a name is `under` on `DEEP_DIVES`.
`ThesisHero` and its counter are removed. `KeyStats` loses its
`ridesShownAbove` switch.

Not changed: the "Supervision: mixed" note beside Tesla's miles figure.
It qualifies that figure and is not part of the title.

Tests re-pointed, each with its reason beside it: `test-deep-dives` 2 and
10, `test-scoreboard-data` (the old homepage's sections on `/waymo`),
`test-vehicle-views` 8.

## 73b: miles per vehicle

He agreed to move the unit economics miles assumption from 35,000 to
about 69,000 a year, set beside Waymo's own statement of its fleet's
weekly miles. Shown as an assumption with a link, like the staffing
input; the figures in the post are not printed (pull request 197).

## The logo idea

He asked whether small versions of the three vehicle drawings should sit
beside "The Empty Seat" at the top of every page. Not built. A mock at
real size was sent to him to decide on.
