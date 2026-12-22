# Schema 0016: approve a proposed figure in one transaction

Written 2026-12-22. Schema lane. Prerequisite for lane 5 part C (review inbox). Came out of Codex's review of pull request 20.

## Goal

When the owner approves a proposed figure, the figure is published and the proposal is settled together or not at all. Done as separate statements from the app, an approval interrupted halfway leaves a proposal marked approved with nothing published, hidden from the inbox.

## What changes

One new database function, `approve_proposed_metric(p_id, p_row, p_expected_updated_at)`. No table, column, row or policy changes.

- Locks the proposal. Refuses unless it is `pending` and targets `disclosed_metrics`.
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

## What to click

Nothing changes on the site. In the database, under Functions, `approve_proposed_metric` exists after the production workflow runs.
