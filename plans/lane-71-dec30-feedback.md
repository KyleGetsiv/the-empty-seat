# Lane 71: the owner's Dec 30 feedback

The owner sent one long message on 2026-12-30 (5:32pm PT). This file holds
the items and how each ships. One pull request per item.

His card answers: deep dive maps "Keep current, just flatten"; desktop
"Wider tables, readable text"; Tesla cards say "List price"; the Excel
file holds the revenue build and the unit economics.

## 71a: no "old" marks

His words: "remove the old tag from the sources that are over 100 days
old. And we can remove that language on the page as well. We are already
saying when the numbers are from." And: "remove the 'maybe out of date'
tags on sources across the website and deep dive pages."

- Scoreboard cell: no "· old", no line in the tooltip.
- Above the scoreboard: the sentence counting old figures is gone.
- Operator pages and deep dives (the full cell): no "May be out of date",
  no "No disclosure since".
- `/fleet`: the same two labels are gone.
- Methodology draft: the sentence saying old figures are marked is gone.

Kept: `isStale` and `staleCellKeys` (the data files' `older_than_100_days`
field and the admin pages use them), and the live site check's count of
marks, which now finds none.

Tests re-pointed with the reason beside each: `test-scoreboard-cells`
(4 and 5), `test-methodology`. Six fixtures lose a prop that no longer
exists.

## 71b: a vehicle sketch beside the company name

Jaguar I-PACE on `/waymo`, Cybercab on `/tesla`, the Zoox robotaxi on
`/zoox`. The drawing floats, as on the cards.

## 71c: flat deep dive maps

The landscape map is drawn in Mercator. The deep dive maps did not name
a projection and were drawn on a globe. They now name Mercator. Shapes
and markers are unchanged.

## 71d: wider on desktop

The page container widens; tables, charts and maps use it. Paragraphs
keep their reading width. Nothing changes below the desktop breakpoint.

## 72a: Tesla list prices

Cybercab $29,990 (Tesla's order page, Nov 13, 2026) replaces the Wells
Fargo estimate. Model Y at Tesla's base price. The card label is "List
price" where the figure is the maker's own sale price.

## 72b: unit economics assumptions

- The source under a vehicle cost is the word "source".
- Remote assistance: vehicles per agent on duty, from Waymo's own
  statement of about 70 agents on duty for 3,000 vehicles (Feb 2026);
  cost per hour, $15, around the clock.
- No person is credited for the assumptions. Each is this site's.

## 72c: the model as an Excel file

One workbook, two sheets. Inputs in blue, formulas in black, every
formula live. Written without a new package.

### 72a, as built

- A new kind of vehicle number, `list_price_usd`: the maker's own posted
  sale price. It may be cited from a press page that reports it (Tesla's
  site does not answer an automated reader), it is never an estimate and
  carries no bound. The dollar rules of a cost apply to its quote.
- `data/vehicles/2026-12-30-tesla-list-price.json`: Cybercab $29,990
  (Electrek, 2026-11-13, reporting Tesla's order page) and Model Y $39,990
  (Stocktwits, 2026-12-14, the base variant on Tesla's website).
- The route adds or updates numbers and removes none. So the Cybercab's
  Wells Fargo estimate stays on file, and the card leaves a third party's
  cost estimate off wherever the maker's list price is on file
  (`cardFacts`). The Zoox card keeps its estimate.
- The Model Y figure is the base variant's. Which trim the Robotaxi fleet
  runs is not stated anywhere on file; the data file's note says so.

### 72b, as built

- `vehiclesPerRemoteAgent` starts at 43, the ratio in Waymo's own
  statement of 2026-02-17 (about 70 agents on duty, a fleet of 3,000). It
  is shown as this site's assumption with a link to that statement. The
  two figures are not printed on the page: Codex held, on pull request
  197, that a company's figure may be printed only from a record with a
  source, a date and a tier, and these are not on file as records.
  Entering them as records would need a new kind of record.
- `remoteCostPerHour` starts at $15 (the owner's figure). A seat is filled
  around the clock, so the line is cost per hour, times 8,760, divided by
  vehicles per agent: about $3,100 a vehicle a year, where it was $9,000.
- No person is credited on the page, in the methodology draft or in the
  input list. The five values that still match the model the layout was
  first borrowed from (insurance share, miles, electricity price, repairs,
  useful life) are labeled "assumption". The code comment in
  `lib/waymo-unit-economics.ts` keeps the record of where they came from.
- A vehicle's cost shows the word "source"; who estimated it, the
  publisher, the date and the tier are in the link's hover text and its
  name for a screen reader.
- Methodology version 1.7 records this and lane 71a's rule change (old
  figures are no longer marked), which should have had an entry in 71a.
