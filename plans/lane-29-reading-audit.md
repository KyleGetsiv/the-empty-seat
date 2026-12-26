# Lane 29: check that a table figure's period matches its column

Found on the second pass, 2026-12-26. The owner's standing answer is "fix and report"; this lane builds the report, and changes no stored row.

## Problem

WeRide's profile and its Q3 2026 filing page show "$99,539,000 revenue · Three Months Ended September 30, 2026". The row it was read from is

    667,356  99,539  370,597  321,499  47,953  170,982

under the headers nine months 2026 (RMB, US$), nine months 2025, three months 2026 (RMB, US$), three months 2025. 99,539 is the nine-month figure in dollars. The three-month figure is 47,953, which matches the release's own text (RMB321.5 million, US$48.0 million). The model read the right row and the wrong column, the quote verified because the row is verbatim, and the reading was approved.

`verifyQuote` proves the row is in the filing. Nothing checks that the number sits under the period the reading claims.

## Goal

A report names every table reading, published or waiting, whose figure sits in a column group for a different period than its label says.

## How

- `lib/review/reading-audit.ts`, pure: `readingColumnProblem({ quote_text, value, period })`.
  - Parses the row with `parseTableReading`.
  - Reads the period kinds the headers name, in order ("three months ended", "nine months ended", "year ended").
  - Splits the row's values into that many equal groups, finds which group holds the figure (at a scale of 1, a thousand, a million or a billion), and compares that group's period kind with the kind in the reading's own period label.
  - Says nothing unless it is sure: fewer than two period kinds, a kind that returns after another (the same kind twice side by side is one group), an empty cell, a row that does not divide evenly, a figure found in no group or in two, or a label that names no kind or a kind the headers do not have, all return null.
- `scripts/report-review-inbox.ts` (reads only) gains a section: every approved table reading is checked, and each problem is printed with the mention's id, the filing, the figure, its label and the period of the column it sits in. The count goes in the Slack summary.
- `recommendMention` returns "Needs your eye" with the same sentence for a waiting reading, ahead of any approve.
- `groupValues` in `lib/earnings-table.ts`: a negative written "(49,645 )" lost its closing bracket on the filing page ("(49,645"). The audit reads the same values, so this is fixed here.

## What the owner should see

Actions, "Report the review inbox": a new block "Published table readings" that names WeRide's 99,539 row. Nothing on the site changes except closing brackets on negative table cells on filing pages.

## Not done here

The mislabeled reading is not changed or withdrawn. Rejecting an approved mention is the owner's decision; the report tells him which one. The publish gate is not changed: no money figure is a scoreboard measure, so a mislabeled reading cannot reach the scoreboard.

## Must not change

Stored mentions, quotes, verification, what publishes without review, the script's read-only status (its test pins that it contains no write call).

## Acceptance tests

`scripts/test-reading-audit.ts`:
1. The WeRide row with value 99,539,000 and the label "Three Months Ended September 30, 2026" is a problem, and the sentence names "nine months".
2. The same row with value 47,953,000 is not a problem; nor is the operating loss row with 49,645,000.
3. An Alphabet row ("Three Months Ended Six Months Ended", four values) with a six-month value labeled "Q2 2026" is a problem; with the three-month value it is not.
4. No answer when: one period kind; a kind that returns after another; a dash cell; five values for two groups; the value absent; the value in both groups; a label with no period kind; an ordinary quote.
5. `recommendMention` returns `look` for a waiting reading with the problem.
6. "(49,645 )" is grouped as "(49,645)".
