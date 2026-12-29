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

## Card answer 2: "Show 1, press (Recommended)"

The cell read 3 from the August 2026 snapshot. The article that snapshot
cites gives no count of cities.

`data/refresh/2026-12-29-zoox-cities-candidates.json`: one candidate, cities live 1,
press, as of 2026-10-13, from the Built In page, with the quote that page
is already cited for ("Offers paid rides in Las Vegas"). "Propose data
refresh" fetches the page, checks the quote and files a proposal. A press
figure is never published by rule, so it waits.

`data/fixes/2026-12-29-zoox-cities-live.json`: `approve_proposal` for that
one proposal. This is the owner's approve button pressed for him, on his
card answer, with every check the button makes.

The count of one is this site's, from what the report says of each city.
The note on the figure says so, and its first sentence, "Las Vegas only.",
shows in the cell.

A per-figure row wins over a snapshot figure of the same tier when its date
is the same or newer (`figuresForProgram`). October 13 is newer than
August 15, so the cell shows 1.

## What the owner should see

- Homepage and `/zoox`: Zoox, cities live, 1, press, Oct 2026, "Las Vegas
  only."
- `/zoox` and `/operators/zoox`, Cities: Announced (2): Los Angeles,
  Atlanta. The line "This page's city records show one city open to the
  public." is gone, because the figure and the records now agree.
- Changelog: two cities added, one figure changed.

## Order after merge

1. City route, dry run then write.
2. Propose data refresh, dry run then write.
3. Apply data fixes on the approval file.
4. Check live site.

No code changes in this lane.
