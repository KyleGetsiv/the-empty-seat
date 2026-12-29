# Lane 60: what Alphabet reports, above the Waymo model

Date: 2026-12-28

Kyle's choice on 2026-12-28: "Other Bets line. Reported Alphabet Other Bets
revenue above the Waymo model, marked 'segment, not Waymo alone'." It
reverses his earlier "Revenue build only" for this one line. The cold read
had found that a page named Waymo financials held no reported financial
figure at all.

## What is shown

A section "Reported by Alphabet" above the revenue build on
`/waymo/financials`: one line, Other Bets revenue by quarter, in millions,
each figure a link to the page of the filing it was read from. Its first
sentence names the newest quarter. It says plainly that Alphabet reports no
revenue for Waymo alone.

## Where the figures come from

Nothing is typed in. Every figure is a table reading that is already an
approved quote on the earnings pages. `otherBetsRevenue`
(`lib/other-bets.ts`) picks a quarter's figure only when the document is
Alphabet's, the row is "Other Bets" and not under the operating loss
section, it was read as revenue for the document's own quarter, the column
check passes, and the figure is the cell under the document's own year (the
heading must name one year per cell, or the table is not used). Where the earnings
release and the 10-Q agree, the release is cited. Where they differ, the
quarter is withheld and named, and it stays named even when it is the only
quarter on file.

So each figure has a source (the filing), a period (the quarter) and a tier
(company). Only quarters with such a reading on file appear. How many that
is will be known when the page is first seen live.

## Kept apart from the models

The line is disclosed, never bold, and no model reads it: a test fails if
the revenue build or the rides-per-vehicle files import it. It is not put
beside the model's revenue row inside the model's table, so the two cannot
be read as one statement.

## Not done

Operating loss, annual totals, any split of Other Bets into Waymo and the
rest, the build's CSV.

## Status

Built on 2026-12-28. Held back a night because Vercel's daily deployment
limit had been reached. Pushed on 2026-12-29 in one push.
