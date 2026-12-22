# Lane 6: data refresh to December 2026

Written 2026-12-22. Depends on: lane 5 part C (review inbox) to publish; drafting can start earlier. Not in the original lane list. Added because lane 1 shows it is needed: the scoreboard reads `competitor_snapshots`, and those rows date from August 2026 or earlier. A launch with a four-month-old scoreboard fails the first launch criterion.

## Goal

Every ranked operator's figures are dated within the last quarter by their own disclosure date, each figure traced to a primary source, entered through review and never typed in from memory or from a research summary.

## How

- The planner drafts, per operator and per measure, a proposed `disclosed_metrics` row: the figure, the date the figure is as of (not the date it was entered), its source URL, its tier, and the verbatim sentence it comes from, as `proposed_changes` rows. One row per figure is the point: `competitor_snapshots` has one date and one quality for a whole row, so it cannot say that a fleet count is from November and a miles figure from February. The scoreboard reads these per-figure rows in preference to a snapshot column (a small follow-up to lane 1, built with this lane), and the metric slugs for the four measures are fixed in that pull request. Sources are company releases, filings, earnings materials and regulator pages. Press is allowed only where nothing better exists, and is labeled `press_reported`.
- Every quote is checked against the fetched page before the proposal is written. A figure that cannot be tied to a page the planner actually opened is left out and listed as a gap.
- The owner approves each proposal in the review inbox (lane 5, part C), which applies it as a `disclosed_metrics` row and settles the proposal. **Lane 5 part C is a prerequisite.** There is no fallback through the existing `/admin/snapshots` form: it writes only `competitor_snapshots`, so it would neither create the per-figure rows this lane exists for nor settle the proposals (Codex review, pull request 14). The drafting half of this lane (finding and verifying sources, writing proposals) can run before the inbox exists; nothing is published until it does.
- Earlier snapshots are never edited: a refresh adds a row, so the table stays the history.

## Needs the owner

About 20 to 30 minutes of review for six operators. Disagreements between sources (Tesla's mileage figures in particular) are shown side by side, and the owner picks which, if any, is published.

## Acceptance

Each ranked operator's four measures each have a `disclosed_metrics` row whose `as_of` is the disclosure's own date, within 100 days of launch day, or an explicit, visible "no disclosure since" note for that measure. No figure on the scoreboard lacks a source link.
