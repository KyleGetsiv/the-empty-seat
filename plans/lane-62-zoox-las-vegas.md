# Lane 62: Zoox's Las Vegas date, and a press city count beside the page's own records

Date: 2026-12-29

The third cold read found two things on the Zoox pages that an industry
reader would catch. The owner said yes to fixing both on 2026-12-29
("Yeah", to: build the city date fix and correct Zoox's Las Vegas line to
"launched Sep 2025", and add a note to Zoox's "3 cities" figure).

## 1. The Las Vegas date

The page read "launched Sep 2025, open to all Aug 2026". The site's own
milestone for September 10, 2025 says any adult could ride from that day,
citing TechCrunch. August 10, 2026 is when fares began. `schema.md`:
`public_access_date` is when the waitlist dropped, equal to `launch_date`
only where a market opened without one. The seed had put the fare date
there.

No route could change it. The fix route's header said it cannot change a
date, and the city status route writes this column only on a change of
status.

### New fix op: `city_open_since_launch`

- Names the program, the city as it is on file, the month the wrong open
  date falls in, and a page already on file as a source.
- Sets `public_access_date` to the row's own `launch_date`. Nobody types a
  date; a file that carries one is refused.
- Writes only while: the cited page is a source on file; exactly one city
  row matches the program's lead company and the name; the city is public;
  it has a launch date; its open date is still in the expected month.
- Already equal to the launch date is "already". Anything else is refused.
- The status, the launch date, the status source and the note are not
  touched. No changelog line: the trigger on `cities` logs status, its date
  and its source only.

Fix file: `data/fixes/2026-12-29-zoox-las-vegas.json`. The seed
(`scripts/seed-competitor-snapshots.ts`) is brought in line so a re-seed
does not undo it.

### What the owner should see

`/zoox` and `/operators/zoox`, under Cities: "Las Vegas, launched Sep 2025".

## 2. The "3 cities" figure

The scoreboard cell says 3 (press, recorded August 2026). The paragraph
above it says Zoox is open to the public in one city.

What was asked for was a note naming which three cities the press report
counts. Two facts stand in the way:

- The figure is a snapshot figure. A snapshot's note is shown nowhere on the
  site, and the fix route never edits a snapshot row.
- The cited TechCrunch article gives no count of cities. As read on
  2026-12-29 it names Las Vegas (fares, public), San Francisco and Austin
  (free rides). The 3 was counted from those names when the row was seeded.
  A sentence saying the report "counts three" would not be true.

### What is built instead

A computed line under the cell, `cityRecordsNote` (`lib/deep-dives.ts`):
"This page's city records show one city open to the public."

- Only under a "Cities live" figure that is not from the company or a
  regulator. A company's own count is its claim and is shown as stated
  (the owner's "leave it as is" on Baidu's 28 stands untouched).
- Only when the page has sourced city records, no open city's record lacks
  a source, and the records' count differs from the figure.
- Operator pages and deep dives. Not the homepage scoreboard, the data
  files or a citation.

No figure changes. The cell still reads 3, press, and may be out of date.

### What the owner should see

`/zoox` and `/operators/zoox`: under Cities live, after the press mark, the
line above.

## Found on the way, not fixed

- Zoox's fleet figure of 105 cites the same TechCrunch article, which as
  read states no fleet size. The seed's own note says 105 is the fleet
  covered by the July 2026 recall (NHTSA), used as a proxy. The figure's
  link should point at the recall report. No route points a snapshot
  figure at another source. For the owner.

## Tests

- `scripts/test-data-fixes.ts`: the op's file checks, the decision in each
  case, the script branch (source checked, then decided, then one column
  written), the fix file and the seed. The list of every write the fix
  route can make gains `cities.update.public_access_date`, with the reason
  beside it.
- `scripts/test-deep-dives.ts`: the note in each case, the voice check, and
  that it renders once under the cell and not at all without a press count.
