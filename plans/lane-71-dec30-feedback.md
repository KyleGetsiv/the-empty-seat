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
