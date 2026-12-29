# Lane 65: the order of a deep dive, section links, and Financials on the Waymo page

Date: 2026-12-29

The owner, 2026-12-29, using Waymo as the example: "I like that 925,000 is
this big blown up number at the very top, but right afterwards I want that
ribbon with the cities served, trips in 2025, and miles driven. You can
obviously cut the weekly rides figure from that ribbon because it's going
to be in big bold text. Then right below it, I want some headers that link
to the below sections in the deep dives. Trajectory, operations,
milestones, and financials. I do want financials on that deep dive page,
and I want to have a button so that people can easily see it and click it.
It's not easily visible or findable right now. There will also be a
vehicles section, which we're going to discuss in depth soon."

## The Waymo page, top to bottom

1. The weekly ride count in large type (unchanged).
2. The ribbon: cities served, California trips for the latest full year,
   California miles for that year. Three figures in one row at any width.
   The weekly ride count is not repeated.
3. Section links: Trajectory, Operations, Milestones, Financials.
4. The opening paragraphs (they sat between the number and the ribbon).
5. The trajectory, Operations, Milestones (unchanged).
6. Financials, a new section: what the financials page holds, and one
   button, "Open Waymo financials".

The Financials section prints no figure. Every number stays on the
financials page beside its source or its "model" mark. The link in the
trajectory section stays.

Vehicles gets a link and a section when it is designed. Not in this lane.

## Tesla and Zoox

The same row of links under the opening of each deep dive, built from the
sections that page has: Figures, Texas, Where it runs, Cities, Regulator
filings, Earnings, Milestones, Not disclosed. A section absent for an
operator gets no link. Nothing else about those pages moves.

## How

- `components/sections/SectionNav.tsx`: plain anchors, server-rendered.
- `KeyStats` takes `ridesShownAbove`; with it the first tile is left out
  and the grid is three columns with smaller type on a phone.
- `components/sections/WaymoFinancialsTeaser.tsx`, section `#financials`.
- Wording in `lib/page-copy.ts` (`waymoFinancialsTeaser`, `waymoSections`,
  `deepDiveSections`).
- Deep dive headings that are link targets get `scroll-mt-24` so the site's
  header does not cover them.

## What the owner should see

`/waymo`: number, ribbon of three, four links, then the page; a Financials
section at the foot with a button. `/tesla`, `/zoox`: a row of links under
the opening.

## Tests

`scripts/test-deep-dives.ts`: every link on a deep dive lands on an id that
is on the page exactly once; absent sections get no link; the Waymo page's
order; each Waymo link's id is carried by its section; the ribbon leaves
out the ride count; the Financials section has one button to the page and
prints no number; the new wording passes the voice check.

## Not seen before merge

The ribbon and the links at phone width. The Waymo page reads the database,
so it cannot be drawn locally. It is looked at on the live site after the
merge, and fixed in a follow-up if the row is cramped.
