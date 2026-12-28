# Lane 44: the revenue build as a statement, and brand colors on the maps

Asked by Kyle on 2026-12-28, after seeing lane 43 live. One pull request; both are changes to how existing things look. No data changes, no migration, no new package.

## The revenue build, laid out as a statement

His words: the table "should look a lot more like a standard income statement, not in the fields you use, but the formatting of the table", with "each quarter or time period" as a column.

- One table replaces the two (by year, by quarter). A column for each quarter, oldest on the left, and each year's total in a tinted column straight after its last quarter.
- A row for each line of the build, in the order of the arithmetic: weekly paid rides as stated, weekly paid rides on average, paid rides, the fare, revenue.
- One unit down a row, said once above the table: rides in thousands, dollars in millions. A stated count is never rounded past one decimal.
- Each row says what kind of number it holds: disclosed, model or assumption. The revenue line is ruled above and twice below. No value is bold.
- The line names stay pinned while the periods scroll. On a phone three periods show at once, and the table opens at its right edge, on the latest period.
- A part period says so under its heading ("to Dec 22").
- The fields, the arithmetic, the download and the rest of the page are unchanged.

## Operator colors

His words: colors "more aligned with their logo"; Waymo "their light blue or their teal"; keep Tesla's red; Uber black; Avride "a shade of purple".

- One table, `lib/operator-colors.ts`, used by the landscape map and its legend, the CPUC chart and the Tesla and Zoox deep dive maps. Before this there were three tables.
- Each color's source and how sure it is are written in that file. Checked on 2026-12-28: Waymo's blue, WeRide's teal, and that Zoox's logo is black or white only (its color is its vehicle's green-teal). From memory or the owner's recollection, not confirmed: Avride, Apollo Go, Pony.ai, May Mobility, DiDi. Motional stays gray.
- A color is a marker or a line only. No logo or wordmark is drawn.
- A test holds every pair of colors a set distance apart, so two operators in one city never read as one.
- Not changed: the Waymo deep dive's own map and the state shading, which use the site's navy.

## Tests

`scripts/test-operator-colors.ts` is new; `MIN_TEST_FILES` 61. The layout test in `scripts/test-waymo-revenue.ts` is rewritten for the statement.

## Change the same day: Zoox in Amazon's orange

Kyle, after seeing the palette: "Use Amazon orange for Zoox instead". Zoox is `#FF9900`. DiDi, also orange and not confirmed, moves a step redder (`#F25C2A`) so the two do not read as one operator in the world map's legend. Nothing else changes.
