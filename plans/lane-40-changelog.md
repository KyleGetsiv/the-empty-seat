# Lane 40: public changelog

From `plans/roadmap-2027-01.md`, launch addition A. Needs a migration, which the owner merges. Schema lane first, then a front-end lane.

## Goal

A reader sees what changed on the site, when, and from which source. A reader who saw a figure last month can tell whether it moved.

## What the owner should see

- `/changelog`, newest first. Each entry: the date, the operator, what the figure or city is, the old value, the new value, the as-of date, the source tier and a source link. A changed value on a row that was already public is labeled "Correction" when the as-of date did not move, and "Update" when it did.
- A "Changelog" link in the footer.
- On the homepage, a cell whose figure was added or changed in the last 30 days carries a small "changed" mark, and a line above the table says how many and links here. (The first draft said "new". A correction to an old figure is not new, so the word is "changed".) A cell is marked only when the log holds the very figure it shows, same number and same date: an older reading entered late does not mark it.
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

## Two pull requests

**40a: the table and its triggers** (migration 0023, `scripts/test-0023.sql`, the RLS test). The owner merges it. Nothing reads the table yet.

Decided while writing 40b:
- Quotes are grouped per document, per company they are about, per day. The line's subject is the company quoted about; the document's label names who filed it.
- The page states the day the log began (2026-12-28 UTC, when 0023 reached production) and that nothing earlier is listed, so a short log is not read as "nothing ever changed". An empty log says so in a sentence.
- Days are UTC, and the page says so.
- The homepage reads the last 30 days of the log on each render. A failed read throws, like every other read on that page, and the last good render keeps serving.
- **A figure with no source is listed and its numbers are withheld.** The admin snapshot editor allows an empty source, the trigger logs the change either way, and the scoreboard already refuses to show such a figure. The page says a figure changed and that it has no source on file; it prints no number. A city's status is not a figure and is still shown, marked "source not on file", as on the city pages. (Codex, on the first draft, which printed the numbers.)
- **The scoreboard's mark has its own read**, of every figure change in the last 30 days, paged until a short page. The first draft took a slice of the page's newest 400 entries, so a quote backfill of 400 lines would have wiped the marks. If the window ever holds more than 50,000 figure changes the read throws and the last good render keeps serving. (Codex.)
- The methodology version list lives in code (`lib/methodology-versions.ts`), not in the editable page text: a rule change is a code change, and its entry ships in the same pull request.

**40b: the page.** `/changelog`, the footer link, the 30-day mark on the scoreboard and the methodology version line. Built after 40a is merged and applied, and it adds the table to `lib/supabase/types.ts`.

Decided while writing 40a:
- **No foreign keys on the log.** A log row must never block the write it describes. With a foreign key to `companies`, deleting a company would cascade to its figures, the trigger would write "removed" entries pointing at the company being deleted, and the delete would fail. The ids are plain columns and the page joins leniently.
- **A `hidden` column.** The owner can hide an entry (a test row, a slip corrected within the minute) without deleting it. Anon reads only entries that are not hidden. This is the one thing in the table that is not a copy of a watched row.
- **One entry per change a reader would name.** When a figure's value changes, its date and source ride along on that entry and do not add their own. A date or a source that changes alone gets its own entry.
- **Snapshot subjects use the `disclosed_metrics` slugs** (`fleet_size`, `cities_count`, `autonomous_miles_cumulative`, `weekly_rides`), so the page reads both tables alike.
- The migration was run, with all 22 before it and the tests below, against an in-memory Postgres before it went to staging. That is where two mistakes in the first draft of the test were caught.

## Needs the owner's yes

The migration adds a table and a trigger; it drops, renames and loosens nothing. It still goes to the owner because he merges every migration. The pull request shows the SQL and one plain line on what it does to existing data: nothing.

## Must not change

RLS on `audit_log`. Any existing trigger. Any published figure.

**40c: the feed** (added 2026-12-27; roadmap week 1, brought forward). `/changelog/feed.xml`, an Atom feed of the newest 100 entries.

- Built from the same read (`getChangelog`) and the same builder (`buildChangelog`) as the page, so the two cannot disagree. A figure the page withholds for lack of a source is withheld in the feed. Quotes the page groups into one line are one entry.
- Each entry: a permanent id, a title ("Update: Waymo One, Fleet size"), the moment the change was recorded, one line of text worded as the page words it, a link to that day on `/changelog` (each day gets an anchor), and a link to the source where the page links one.
- A line that gathers several rows (quotes approved for one document on one day) is identified by what it gathers, not by a row: a quote approved later that day updates the entry a reader already has (Codex review, pull request 135).
- Ids are fixed for good: tag URIs and the log row's own id, never an address built from the site's current domain. Moving to a custom domain must not make every entry look new to every reader.
- Text from the database is escaped, and a source that is not a web address is never made a link.
- An empty log is a valid, empty feed dated the day the log began.
- Found from: a "feed" link in the page's introduction, a feed link in the page's head (so a reader given the page address finds it), and `llms.txt`.
- The site check reads it by name on every run: an Atom document, with its own id, title, date and address, and an id, title and date on every entry, no id repeated.
- No migration, no package, no secret. Tests: `scripts/test-changelog-feed.ts`.

## Acceptance tests

`scripts/test-0023.sql` against staging, and `scripts/test-rls.ts` extended:
1. Inserting a `disclosed_metrics` row writes one 'added' entry with the value, as-of date, tier and source.
2. Updating `value` with the same `as_of` writes a 'corrected' entry with old and new values; with a new `as_of`, 'updated'.
3. Updating only `notes` writes nothing.
4. As the `anon` role, against a visible and a hidden entry the test creates: anon reads exactly the visible one, is refused an insert, changes nothing with an update or a delete, and reads no row of `audit_log` (which the test first shows is not empty). Exercised on real rows, because a policy written the wrong way round would pass a check that only reads the catalog.
5. Deleting a watched row writes a 'removed' entry.
5b. Updating `weekly_rides` on an existing `competitor_snapshots` row writes one 'corrected' entry with the old and new values; updating its `source_id` alone writes one entry for the source; updating a column that is not watched writes nothing.
6. A mention moving from pending to approved writes one 'added' entry with its event and subject company and no quote text; an edit to an approved mention that leaves it approved writes nothing; moving it to rejected writes 'removed'.

`scripts/test-changelog.ts`, no database:
7. Entries render newest first with old value, new value, date, tier word and source link; an entry with no source renders "source not on file" and no link.
8. The 30-day mark shows for a change 29 days old and not for one 31 days old.
9. Mention entries for one document on one day render as one line with a count and a link to the permalink.
10. Page text has no em dash.
11. `/changelog` is in the sitemap list, the site check's start pages, the footer and the refresh helper.
12. The methodology version list is newest first, each entry with a version, a date and at least one change, and the page renders the current version, the log and a link to `/changelog`.
7b. An unsourced figure entry, a figure whose source row is gone and an unsourced snapshot correction each render the withheld sentence and none of their numbers; the same figure with its source renders in full.
8c. The paging helper reads until a short page, reads one more after a page that is exactly full, and throws past its cap; the homepage calls the complete read and that read has no limit.
8b. The cell renders "changed" only when told to; the scoreboard passes the key through; an undisclosed cell is never marked.
