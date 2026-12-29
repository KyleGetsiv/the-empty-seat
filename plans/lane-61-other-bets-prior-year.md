# Lane 61: a 10-Q row with no year in its heading

Date: 2026-12-29

## What was seen live

Lane 60 went live with ten quarters of Other Bets revenue, Q3 2023 to
Q3 2026. Three quarters in that span are absent: Q2 2024, Q1 2026 and
Q2 2026. A reader sees the line jump from Q4 2025 to Q3 2026.

Looked at on the earnings pages:

- Q2 2026: the 10-Q's reading is on file and approved, "Other Bets 373 382
  823 793", read as revenue of $382 million for the three months ended
  June 30, 2026. Its heading as stored is "Three Months Ended Six Months
  Ended", with no year, so lane 60's rule could not place the column and
  left it out. The release for that quarter has nothing published.
- Q1 2026: no revenue reading is on file at all, in the release or the
  10-Q. Only the operating loss row was read.
- Q2 2024: not looked at closely. No year-earlier quarter is on file to
  place it by in any case.

## The rule

A row whose heading names no year is used only when:

- every other test of lane 60 passes (Alphabet's document, the row label,
  read as revenue for the document's own quarter, the column check, whole
  millions, not in brackets);
- the figure appears exactly once in the row, and not in the first cell;
- the cell just before it equals the same quarter one year earlier, as
  that quarter's own filing reported it under a heading with years, with
  no disagreement on file.

Alphabet prints last year beside this year. A match on last year's figure,
taken from a different filing, places the figure in this year's column. A
row placed this way never places another: the year-earlier figure must
have been placed by a heading with years.

A year-earlier quarter with any no-year reading on file that gives another
figure is in dispute and anchors nothing, whether or not that reading could
itself be placed (Codex review, pull request 173).

It still has to agree with any other filing for its own quarter, or the
quarter is withheld and named, as before.

## What this does not do

- It does not work out a quarter from a six-month total. Q1 2026 would be
  793 less 382, and that is arithmetic, not a reported figure. Q1 2026
  stays absent until a reading of it is on file.
- It types in nothing.

## Test changed

`scripts/test-other-bets.ts`: the case "a heading that does not name one
year per cell" still holds when no year-earlier quarter is on file, and its
comment now says so. A new test covers the placed case and each way it is
refused.

## Expected on the page

Q2 2026 appears as 382, linked to the 10-Q's page. Eleven quarters.
