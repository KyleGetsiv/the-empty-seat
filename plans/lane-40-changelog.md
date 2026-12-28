# Lane 40: public changelog

From `plans/roadmap-2027-01.md`, launch addition A. Needs a migration, which the owner merges. Schema lane first, then a front-end lane.

## Goal

A reader sees what changed on the site, when, and from which source. A reader who saw a figure last month can tell whether it moved.

## What the owner should see

- `/changelog`, newest first. Each entry: the date, the operator, what the figure or city is, the old value, the new value, the as-of date, the source tier and a source link. A changed value on a row that was already public is labeled "Correction" when the as-of date did not move, and "Update" when it did.
- A "Changelog" link in the footer.
- On the homepage, a cell whose figure changed in the last 30 days carries a small "new" mark.
- `/methodology` opens with a version number, a date and a short log of rule changes.

## The design question, and the answer proposed

`audit_log` is admin-read only under RLS and holds whole rows, including fields that were never public. It must stay closed.

Proposed: a new table, `public_changes`, that holds only what a reader may see. A trigger function writes to it when a row in `disclosed_metrics`, `competitor_snapshots` or `cities` is inserted or when one of a short list of public columns changes. Anon may read it. Nobody but the trigger writes it.

Why a table and not a view over `audit_log`: a view would have to parse whole-row JSON on every read and would expose whatever the JSON holds if a filter were missed. A table written by a whitelist cannot leak a column nobody listed.

Columns: `id`, `changed_at`, `table_name`, `record_id`, `company_id`, `program_id`, `subject` (the metric slug, or the city name), `field`, `old_value` text, `new_value` text, `as_of` date, `source_id`, `source_tier`, `kind` ('added', 'updated', 'corrected', 'removed').

Watched columns:
- `disclosed_metrics`: `value`, `as_of`, `source_id`, `source_tier`. Not `notes`.
- `competitor_snapshots`: `vehicle_count`, `cities_serving_public`, `autonomous_miles_cumulative`, `weekly_rides`, `snapshot_date` and `source_id`, on insert and on update. A new dated reading arrives as an insert; the admin snapshot editor corrects a row in place, and the scoreboard reads the corrected row, so an update is a change to a published figure and is recorded. One entry per figure column that changed.
- `cities`: `status`, `status_as_of`, `status_source_id`.
- `waymo_mentions`: `review_status`. An entry is written when a mention becomes approved ('added') and when an approved mention stops being approved ('removed'). The entry carries the mention id, the earnings event and the subject company, never the quote text; the page reads the quote from the public mention by id. This is the separate read of approval time the roadmap asks for: the table has no approval timestamp of its own, so the trigger records the moment.

History: the table starts empty on the day the migration lands. A one-time backfill from `audit_log` for the same watched columns is a second, separate step, run through the production database workflow after the owner has seen its dry-run count. No backfill is better than a wrong one.

On the page, mention entries are grouped by document and day ("Alphabet Q3 2026 call: 6 quotes published", linking to the document's permalink), so an earnings backfill does not bury the figure changes.

## Needs the owner's yes

The migration adds a table and a trigger; it drops, renames and loosens nothing. It still goes to the owner because he merges every migration. The pull request shows the SQL and one plain line on what it does to existing data: nothing.

## Must not change

RLS on `audit_log`. Any existing trigger. Any published figure.

## Acceptance tests

A SQL test named for the migration (`scripts/test-00NN.sql`, the next free number) against staging, and `scripts/test-rls.ts` extended:
1. Inserting a `disclosed_metrics` row writes one 'added' entry with the value, as-of date, tier and source.
2. Updating `value` with the same `as_of` writes a 'corrected' entry with old and new values; with a new `as_of`, 'updated'.
3. Updating only `notes` writes nothing.
4. Anon can read `public_changes` and cannot read `audit_log`. Anon cannot insert, update or delete in `public_changes`.
5. Deleting a watched row writes a 'removed' entry.
5b. Updating `weekly_rides` on an existing `competitor_snapshots` row writes one 'corrected' entry with the old and new values; updating its `source_id` alone writes one entry for the source; updating a column that is not watched writes nothing.
6. A mention moving from pending to approved writes one 'added' entry with its event and subject company and no quote text; an edit to an approved mention that leaves it approved writes nothing; moving it to rejected writes 'removed'.

`scripts/test-changelog.ts`, no database:
7. Entries render newest first with old value, new value, date, tier word and source link; an entry with no source renders "source not on file" and no link.
8. The 30-day mark shows for a change 29 days old and not for one 31 days old.
9. Mention entries for one document on one day render as one line with a count and a link to the permalink.
10. Page text has no em dash.
