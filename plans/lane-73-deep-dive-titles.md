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

## 74: the mark, as he chose it

Shown the mock, the owner said (2026-12-30, 7:37pm PT): "What if we just
do the Zoox and the Cybercab at 26px, and then on the phone we can just do
the Zoox? Waymo may be the leader, but I like the designs of those two
hardware vehicle models."

- `public/brand/mark-zoox.png` and `mark-cybercab.png`: made from the two
  vehicle drawings at four times the shown size, with the lines darkened
  so they hold beside the black wordmark (he was told the thin grey lines
  read faint; the middle of three weights was used).
- `PageShell` shows them inside the home link, after the name, 26 pixels
  tall. The Cybercab is hidden below the sm breakpoint.
- They are decoration: empty alternative text and hidden from screen
  readers, so the link is still named "The Empty Seat".

## 75: one robotaxi that is no operator's

The same evening the owner was unsure about two vendors' vehicles in the
header. He had ChatGPT blend the site's drawings into one robotaxi "not
tied to a single vendor", tried a simplified version, found it childish,
and approved a cleaner one: the blend with plain wheels and no door
handles. That drawing replaces the two marks of lane 74, alone, 26 pixels
tall at every width. `public/brand/mark-robotaxi.png` is his file resized,
with its lines strengthened for the small size.

## 76: the mark moves left, and the tab icon

The owner, 8:49pm: "Let's do left and flipped." and, of the browser tab,
"it's still showing the black Vercel triangle". He was shown that the
outline drawing does not read at 16 pixels, had ChatGPT make a solid
version of the same robotaxi, light on a near-black square, and said yes
to shipping both at 8:53pm.

- `public/brand/mark-robotaxi.png` is mirrored, so the vehicle faces the
  name, and `PageShell` draws it before "The Empty Seat".
- `app/favicon.ico` (16, 32 and 48 pixels), `app/icon.png` (512) and
  `app/apple-icon.png` (180, a full square with no transparency) are his
  solid drawing, set to the site's off-white and near-black. Next.js
  serves the three by their file names; no code names them.
