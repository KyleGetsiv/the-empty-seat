# Schema 0016 and 0017: approve a proposed figure in one transaction

Written 2026-12-22. Schema lane. Prerequisite for lane 5 part C (review inbox). Came out of Codex's review of pull request 20.

## Goal

When the owner approves a proposed figure, the figure is published and the proposal is settled together or not at all. Done as separate statements from the app, an approval interrupted halfway leaves a proposal marked approved with nothing published, hidden from the inbox.

## What changes

One new database function, `approve_proposed_metric(p_id, p_row, p_expected_updated_at)`. No table, column, row or policy changes.

- Locks the proposal. Refuses unless it is `pending` and targets `disclosed_metrics`.
- Refuses a proposal with no quote, or one flagged `quote_unverified` (added as 0017 after review). The database cannot read the stored source document, so the word-for-word check is done by the app before it calls; the function enforces that the evidence exists and was not already found wanting.
- Insert: writes the figure with the proposal's own `company_id` and `source_id`. The caller cannot supply either.
- Update: changes the target only if it belongs to the proposal's company and its `updated_at` is the one the caller read. Otherwise refuses.
- Marks the proposal `approved`, stores what was applied and the id of the published row.
- Any refusal or error rolls back everything.
- Callable by the service role only.

## What it does to existing data

Nothing. It adds a function.

## Must not change

Tables, policies, existing functions and triggers. `scripts/check-policies.sql` still passes.

## Acceptance tests (`scripts/test-0016.sql`, run in CI against staging, one rolled-back transaction)

1. Approving an insert proposal creates one figure with the proposal's company and source, and leaves the proposal `approved` with `applied_record_id` set.
2. Approving it a second time is refused and creates nothing.
3. An insert that collides with a published figure (same company, measure, date) is refused, and the proposal stays `pending`.
4. An update with the right `updated_at` changes the figure; with a stale one it is refused and the figure is unchanged.
5. An update whose target belongs to another company is refused.
6. A proposal for another table is refused.
7. `anon` and `authenticated` cannot execute the function.
8. A proposal with no quote, or a blank one, is refused.
9. A proposal flagged `quote_unverified` is refused; with the flag removed it applies.

## What to click

Nothing changes on the site. In the database, under Functions, `approve_proposed_metric` exists after the production workflow runs.
