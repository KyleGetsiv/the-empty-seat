# Lane 43: source links, Waymo's upcoming cities, deep dive maps, Waymo financials

Asked for by the owner on 2026-12-28, in one message. Four pieces, one pull request each.

## The owner's words and choices

- "When we show the sources on the scorecard, let's just say the month and the year, not the day. I want the source to look a little shorter. When somebody clicks the link, it opens a new tab."
- "Waymo is up next in a lot of cities that I don't see on that Mapbox map. I know it's Waymo's own reporting, but I still want all of those areas shaded accordingly." Source he named: `https://waymo.com/rides/`.
- "The Tesla and Zoox deep dives need a map from Mapbox similar to Waymo's."
- "A financials page for Waymo. It should be part of the Waymo deep dive." His earlier project's tab (`waymo-tracker.vercel.app/waymo.html`) is the starting point: reported metrics, adjustable estimates, derived metrics.

His answers to four questions on the financials page:

| Question | Answer |
|---|---|
| Roll-up | Quarterly, with annual totals and an annual run-rate line. |
| Quarters between disclosures | A straight line between two dated disclosures, each filled value marked as a model value. |
| Fare per paid ride | $20, and the reader can change it. |
| Scope | The revenue build only. No Other Bets comparison, no cost model. |

## 43a: source dates and new tabs

- The scoreboard's date under a figure reads "Dec 2026". It is still the link to the source. The full date stays in the tooltip on the number.
- The two lines under a fleet cell (a partial figure, the Texas count) use the same short date.
- Every link that leaves the site opens in a new tab, on every public page, not only the scoreboard: a reader should not have to learn which source links behave which way. Links inside the site stay in the tab.
- A test reads every `<a>` in the public pages and fails if one that leaves the site lacks the pair `target="_blank" rel="noopener noreferrer"`.

Not changed: the operator pages, the fleet page and the changelog keep full dates, because there the date is a fact being read, not a compact link.

## 43b: Waymo's upcoming cities

- Read `waymo.com/rides` in a browser on the day and record what it lists under "Up next".
- Add each city not already on file as `announced`, company tier, sourced to that page, dated the day it was read. Written through the Apply data fixes workflow with a new checked operation.
- The Waymo map shows announced cities with a hollow marker and the lightest state shade, as the landscape map already does.
- An announced city is not a city live. It changes no scoreboard figure, no city ranking and no "cities live" count.

## 43c: Tesla and Zoox maps

- One map component for a deep dive, drawn from the same city rows the page's sentences use: a source, a date and a tier, or the city is left off.
- Markers by status. A city where a human drives every car is marked as such. State shading as on the other maps.
- No service areas are drawn. Neither company publishes them, and a circle of invented size would be a figure with no source.
- A list of the mapped cities sits under the map, as on the other maps, so the content is in the page as text.

## 43d: the Waymo revenue build

The first model on the site. Until now the methodology said nothing is estimated.

- Lives inside the Waymo deep dive at `/waymo/financials`, linked from `/waymo`.
- Inputs: every weekly paid ride count Waymo or Alphabet has disclosed, each with its date and source. Nothing from the press, nothing from the old project's unsourced rows.
- Model: the weekly pace between two disclosures is the straight line between them. Rides in a quarter are the area under that line over the quarter's days. Revenue is rides times the fare.
- The fare is an assumption, $20 by default, and the reader can type another. Waymo discloses no fare.
- As built: one row per quarter, newest first, with the disclosed counts dated in it; a table of year totals above it. The annual run rate in the opening sentence is the latest disclosed weekly count times 52 times the fare, so it stands on one disclosed number and not on a modelled quarter.
- Nothing is modelled before the first disclosure or after the last one, so the first and last quarters, and their years, are part periods and are labelled as such.
- A count is used only when it is marked as the company's, filed under the company tier, has an https source, and carries no note saying its rides were not all paid. Every other count on file is listed under "Not used" with the reason. On the seeded rows that leaves out the August 2023 count, so the build starts on June 25, 2024.
- Every value on the page is marked as one of three things: disclosed (with its source), assumption, or model. A model value is never bold, never ranked, never on the scoreboard, and never in the data files that carry disclosed figures.
- The methodology gains a short "Models" section and a rule-change entry.
- A CSV of the build can be downloaded, with the same marks.

Out of scope, by the owner's answer: Alphabet's Other Bets figures, costs, an implied profit or loss.

## Tests

Each pull request adds a test file and raises `MIN_TEST_FILES`.
