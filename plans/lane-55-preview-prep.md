# Lane 55: preparing a preview for a few industry readers

Date: 2026-12-28

## Why

Kyle wants to send the site to a few investors, analysts or journalists,
and to Ethan of Robotaxi Tracker, before the January 10 launch. He asked
for two things first: a read of the site as a first-time reader, and a way
to see whether the people he sends it to visit.

## Visit counts

Kyle's choice "See who visited" on 2026-12-28 is his yes to one outside
service and one package: Vercel Web Analytics, `@vercel/analytics`. It is
free on the Hobby plan up to 50,000 events a month and keeps one month of
data. It sets no cookie.

- `components/site/VisitCount.tsx` loads it from the root layout and drops
  admin, sign-in and API paths before anything is sent (`isCountedPath`,
  `lib/visits.ts`).
- The site says what it counts. `VISIT_LINES` is shown on the methodology
  page at all times, under "Privacy". The email lines still appear only
  with the subscribe box.
- The subscribe privacy line said "Nothing else is collected about you".
  With a count of page views that is no longer exact. It now says "Nothing
  else is stored about you".
- Nothing is counted until Kyle turns Web Analytics on in the Vercel
  project. No agent has Vercel access.

What it cannot do: name a visitor. It shows how many, which pages, which
countries and which referring sites. Telling one reader from another by a
tagged link needs a paid plan, and the site stays on the free one.

The guard in `scripts/test-subscribe.ts` that fails when a tracking package
is added now allows this one package, and only while the visit lines are
shown and the layout loads the count through the filtering component.

## Found reading the site cold, and fixed here

- The methodology page had no title of its own in the browser tab.
- One Baidu quote stops mid-sentence
  (`data/fixes/2026-12-28-baidu-quote.json`, the existing completion route).

## Found and left for Kyle

Listed in the reading packet doc, with a recommendation for each: Baidu's
"28 cities" leading the Cities live row with a footprint count; two
scoreboard figures that link to Finviz; a converted figure shown to the
last digit; the unsourced China paragraph; no author named; no reported
Other Bets line on the Waymo financials page.
