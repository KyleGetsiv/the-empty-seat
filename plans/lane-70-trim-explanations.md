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

## 70b (next)

The same rule applied to the rest of the site: the one-line "how to read"
sentences under page headings, the paragraph above the Texas table and
the deep dive maps, the notes under the miles table, the data and
freshness pages.
