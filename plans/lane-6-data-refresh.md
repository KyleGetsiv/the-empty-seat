# Lane 6: data refresh to December 2026

Written 2026-12-22. Not in the original lane list. Added because lane 1 shows it is needed: the scoreboard reads `competitor_snapshots`, and those rows date from August 2026 or earlier. A launch with a four-month-old scoreboard fails the first launch criterion.

## Goal

Every ranked operator has a snapshot dated within the last quarter, each figure traced to a primary source, entered through review and never typed in from memory or from a research summary.

## How

- The planner drafts, per operator, a proposed new snapshot row with each figure, its source URL and the verbatim sentence it comes from, as `proposed_changes` rows (insert into `competitor_snapshots`). Sources are company releases, filings, earnings materials and regulator pages. Press is allowed only where nothing better exists, and is labeled `press_reported`.
- Every quote is checked against the fetched page before the proposal is written. A figure that cannot be tied to a page the planner actually opened is left out and listed as a gap.
- The owner approves each proposal in the review inbox (lane 5, part C). Until that page exists, the proposals can be approved through the existing `/admin/snapshots` form by copying them in, which is slower.
- Earlier snapshots are never edited: a refresh adds a row, so the table stays the history.

## Needs the owner

About 20 to 30 minutes of review for six operators. Disagreements between sources (Tesla's mileage figures in particular) are shown side by side, and the owner picks which, if any, is published.

## Acceptance

Each ranked operator has a snapshot within 100 days of launch day, or an explicit, visible "no disclosure since" note. No figure on the scoreboard lacks a source link.
