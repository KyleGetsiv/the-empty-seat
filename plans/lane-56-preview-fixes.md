# Lane 56: three decisions from the cold read

Date: 2026-12-28

Kyle answered four questions on a card after the cold read of the site
(`plans/lane-55-preview-prep.md`). Three are built here. The fourth, Baidu's
"28 cities", was not decided: he answered that the 3 cities listed for Baidu
are its commercial markets and not its city count. Nothing about that cell
is changed here.

## 1. A figure can be pointed at the filing that states it ("Yes, repoint")

WeRide's fleet and Baidu's cumulative miles link to Finviz copies of the
companies' releases. Until now no fix could change which source a figure
cites. That rule guarded against a citation being swapped for one that does
not say the number. The new operation `set_metric_source` keeps the guard
and drops only the blanket ban:

- Nobody types an address. The fix names a filing already on file, by
  filer, type and fiscal period, and the figure takes that filing's own
  source row. The script inserts no source for this operation.
- The figure must still cite the host the fix expects.
- The fix gives words from the filing, and they must be found in the
  filing's stored copy. So the filing is shown to state the figure.
- Value, date, tier and note are never touched.

Two files, one figure each, so a refusal of one does not fail the other:
`data/fixes/2026-12-28-weride-source.json` and
`data/fixes/2026-12-28-baidu-source.json`. The words given for Baidu
("390 million autonomous kilometers") follow the wording of its earlier
filing and have not been seen in this one. If they are not there, that fix
is refused and the link stays as it is.

## 2. A converted figure is shown to three digits ("Round them")

Baidu's miles read 242,334,690+. Baidu said "over 390 million kilometers".
The note on file already says the miles value is the site's arithmetic. A
figure whose reviewed note carries the refresh route's "Converted:" mark is
now printed to its first three digits (`shownValue`, `lib/figure-bound.ts`):
242,000,000+. A floor is rounded down so "more than" stays true. The stored
value is unchanged, so rankings, the data files and the citation keep every
digit. Methodology version 1.4 records it.

The card's example read "242 million+". The cell prints 242,000,000+ so the
row stays in one format beside 420,000,000+ and 3,000,000+.

## 3. The fare sentence (option A, without Obi's number)

Kyle chose the sentence that gives Obi's measurement as the reason for $20.
As first written it printed Obi's figure, $19.69. Codex flagged it: a number
on a page needs a source row, an as-of date and a tier, and this one had a
link only. There is no table for a price tracker's average today.

So the sentence keeps the reason and drops the digits: "Waymo discloses no
average fare. $20 is this site's assumption, near the average Bay Area price
Obi measured for a Waymo ride in late 2025." It links to the TechCrunch
report (`FARE_REASON_SOURCE`), where the figure is. The build never reads
it. Printing the number is open, and needs a place to store it first.

## Checks

`scripts/test-data-fixes.ts` (every branch of `decideMetricSource`, the
file rules, the write guard widened with its reason),
`scripts/test-scoreboard-cells.ts` (the rounding rule and that no export
uses it), `scripts/test-waymo-revenue.ts` (the link), the voice check.
