# Lane 64: Zoox's markets, as its own site lists them, and a cities figure of one

Date: 2026-12-29

The owner was confused by the Zoox pages on 2026-12-29: one city open to
the public, an Amazon release that says twelve, and a company site that
lists six. He answered two questions on a card.

## What is true, by source

- Zoox's site, "Where to Ride", as read 2026-12-29: Las Vegas, San
  Francisco, Austin, Miami, Atlanta, Los Angeles.
- By the press (Built In, October 13, 2026, the page the four city records
  cite): paid rides for the public in Las Vegas; free rides for select
  passengers in San Francisco; rides for employees' friends and families in
  Austin and Miami.
- Zoox's Los Angeles and Atlanta pages say "Get ready to Zoox" and offer a
  sign-up list. Neither states that anyone rides there.
- Amazon's third-quarter release: "Zoox is now operating in 12 U.S.
  cities", in a sentence about starting tests in San Diego and Houston. The
  press names the test-fleet cities: Seattle, Washington, Dallas, Phoenix,
  with Los Angeles and Atlanta.

So: one public, one waitlist, two for employees, two announced, and about
six more with a test fleet and no riders.

## Card answer 1: "Add LA and Atlanta (Recommended)"

`data/cities/2026-12-29-zoox.json`: Los Angeles and Atlanta, `announced`,
company tier, each from the "Where to Ride" list on zoox.com, through the
city status route (which fetches the page and confirms the entry before it
writes). The two city pages themselves are drawn by script: the first dry
run (52605977733) read 462 and 384 characters of text from them and could
not find their sentences, so the list is cited and each note says what the
city's own page states.
They show under Announced on the Zoox pages and as hollow markers on the
maps. They never count toward cities live.

Not entered: the test-fleet cities. The site has no status for a test
fleet with no riders, and the owner did not choose to add one.

If the route cannot read zoox.com (the pages may be drawn by script), the
entries are not written on an unconfirmed quote. The fallback is the press
reports that name both cities, at press tier, in a second file.

## Card answer 2: "Show 1, press (Recommended)". Not built, and why

The cell reads 3 from the August 2026 snapshot. The article that snapshot
cites gives no count of cities.

The owner chose to show 1, labeled press. That was first built as a
candidate figure with an approval, and the site's own test refused it
(`scripts/test-refresh-candidates.ts`): "each value is a number its own
quote states". No press report found states that Zoox has one city open to
the public. The report on file says what happens in each of four cities,
and the 1 is this site's count from those sentences. That is the same
fault the 3 has. A figure nobody stated is not entered, and the test is
not loosened to let one through.

What is left for the owner to choose between:

- "Not disclosed" in the cell, with the city list carrying the detail.
  This is what the rule gives: no company, regulator or press count exists.
- Keep 3, with the line beside it that states the page's own city records.

Until he chooses, the cell is unchanged: 3, press, may be out of date, and
the line "This page's city records show one city open to the public."

## What the owner should see

- `/zoox` and `/operators/zoox`, Cities: Announced (2): Los Angeles,
  Atlanta, each sourced to Zoox's Where to Ride list. Hollow markers on the
  Zoox map and the landscape map.
- Changelog: two cities added.
- The cities live cell is unchanged.

## Order after merge

1. City route with write, on `data/cities/2026-12-29-zoox.json` (dry run
   52606470281 on the branch confirmed both entries).
2. Check live site.

No code changes in this lane.
