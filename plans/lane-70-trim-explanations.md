# Lane 70: fewer explanations

The owner, 2026-12-29: "Another edit i want to make across the site is to
remove some of the explanations and 'how to read it' parts. They aren't
really that necessary, especially when so many data points are sourced."
His examples: the paragraph above the Waymo map, and "the entire How to
read it part of the financials section". "We can use footnotes and small
disclaimers, but we don't need whole sections to explain whats right above
or below it."

## The rule

No section or paragraph exists to explain the figure, table or map beside
it. A caveat a reader needs stays as small print under the thing it
qualifies: one to three short sentences in the small muted type. Marks on
the numbers themselves ("model", "estimate", a source link) carry the rest.

## 70a (this pull request)

| Where | Before | After |
|---|---|---|
| `/waymo`, above the map | a paragraph introducing the map and the hollow markers | nothing above; the hollow-marker sentence as small print under the map's city list |
| `/waymo/financials` | a "How to read it" section: three kinds of number, method, edges, limits, paid, floors | removed; one small-print line under the revenue build |
| `/waymo/financials`, rides per vehicle | four paragraphs | two lines of small print (the method, the fleet caveat) |
| `/landscape` | a "How to read this page" section | removed; its terms and sources line stays as small print |
| `/methodology` | a link to that section | removed |

Nine wording keys leave `PAGE_COPY.waymoFinancials` and two leave
`PAGE_COPY.waymoUtilization`. The landscape page no longer reads the
`landscape_methodology` text from Admin; the row is left in the database.

What must not change: any figure, source link, "model" or "estimate" mark,
or the list of counts not used with their notes.

## Tests re-pointed, each with its reason in a comment

- `test-waymo-revenue.ts` 1b asserted the explaining paragraph was on the
  page. It now asserts the count is still listed under Not used with its
  note, that the section is gone and that the footnote is there.
- `test-waymo-utilization.ts` 9 asserted a removed paragraph was shown. It
  now asserts the fleet caveat is.
- `test-marker-spread.ts` 7 listed `id="method"` among the landscape
  page's sections. It now asserts the section is gone and the terms line
  remains.

## 70b (the owner's picks, 2026-12-29)

Asked which other blocks to cut, he chose three groups and left the deep
dive intros (the Texas paragraph, the Tesla and Zoox map intros, the notes
under the miles table) as they are. For a block that carries a caveat, he
chose "shrink to one small line".

| Where | Before | After |
|---|---|---|
| Scoreboard heading | a line on bold and the missing blended score | removed |
| Latest disclosures | three sentences | small print: operating figures only, targets left to the document pages, and the limit |
| Fleet heading | a line on what companies count | the same line, small print |
| Cities heading | a paragraph on ranking and the uneven record | small print, first sentence shortened |
| Changelog heading | a line on how entries are written | removed |
| Earnings | a "How these quotes are produced" section; a three-sentence intro | section removed, its model and source line stays as small print; intro draft is one sentence |
| Data | a "How to read a row" list | one line of small print, which keeps "not zero", "partial" and the Texas caveat |
| Freshness | a line under the heading and five paragraphs at the foot | "Dates are in UTC." and one line on what late means, with the changelog link |

Text the owner wrote in Admin is not touched: only drafts and fixed
wording change. The landscape method text in Admin is no longer read. The earnings
method text moved to the methodology page.

Tests re-pointed, each with its reason in a comment:
`test-source-checks.ts` (freshness paragraphs, now the one line),
`test-voice.ts` (the scoreboard and changelog lines that are gone),
`test-texas-display.ts` (the Texas caveat, now in the small print).

Codex review, pull request 189: two links still pointed at the removed
earnings section. The method text now lives on `/methodology` under
"How company quotes are produced" (`#earnings-quotes`), read from the same
Admin text or draft, and each document page links there. The methodology
page is where a method belongs; it explains no neighbor.

## 70c: the owner's screenshots, and a sweep (2026-12-29)

He sent two screenshots: the paragraph above the landscape map ("way too
much") and the lines under the scoreboard ("stripped down to just the
downloads and the ones not included"), and said there is more trimming to
do across the whole site. Every paragraph of 150 characters or more on a
public page was listed and gone through.

Removed:
- `/landscape`: the paragraph above the map (the legends already name the
  markers and the shading); one line of small print stays, on service
  areas. The operators table intro is one line of small print.
- `/`: the sentence on where to cite and the sentence pointing to the deep
  dives. The downloads and "Not ranked yet" stay. The date line and the
  withheld line are small print.
- `/earnings`: the line under "The record"; the search hint is one short
  sentence.
- A document page: the quote paragraph is one sentence and the link to the
  method.
- `/waymo`: the paragraph above the ride count chart.
- Deep dives: the line under Milestones; the mentions line keeps its count
  only.

Shrunk to small print, wording unchanged: the Texas notes, the deep dive
map line, the notes under the miles table, the notes on `/cities` and
`/fleet`.

Left alone, and put to the owner: the written passages that are findings
and not instructions (the landscape opening, the regulatory and China
passages, the "not disclosed" notes on the deep dives).

Tests re-pointed, each with its reason in a comment: `test-deep-dives`,
`test-citations`, `test-world-view` (two), `test-marker-spread`,
`test-voice` (the linked-sentence test now uses the Waymo page's sentence).

## 70d: the last lines that point at what is beside them (2026-12-29)

The owner was shown what 70c left and said to keep going. Cut:
- `/landscape` opening: the second paragraph, on how programs are
  tracked. The first paragraph, the finding, stays.
- `/landscape`, the regulator section: the paragraph saying Nuro's
  filings join the chart and the newest quarter is given below.
- `/landscape`, "Who is in the driver's seat": the sentence saying how
  the programs are grouped below. The columns have their own headings.
- `/`: the line under "Latest changes". The line above the scoreboard
  drops its date range (every cell carries its date), "Each date links to
  its source" and "Tap a number for details". It keeps "A figure is the
  company's own unless marked." and the count of old figures.

Kept: the regulator comparison, the Tesla box and the China passage.
They are sourced findings.

The landscape passages are fallback drafts. Text the owner has saved in
Admin is not touched.

One test re-pointed with its reason beside it: `test-home-latest` (the
line under "Latest changes").

