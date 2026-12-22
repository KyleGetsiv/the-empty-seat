# Schema lane: migration 0014, multi-operator foundations

Written 2026-12-22. The one serial step of the rebuild: every feature lane waits on it. Schema lane, one migration, additive only.

## Goal

Give the feature lanes the four things they need from the database, without renaming or dropping anything:

1. Earnings mentions that can be about any operator, not only Waymo.
2. A source tier on every disclosed metric, in the four-tier vocabulary the scoreboard uses.
3. A place for model-drafted changes to wait (`proposed_changes`), so the publish gate has an inbox to send things to.
4. A heartbeat table (`job_runs`), so a scheduled job that stops or fetches nothing is visible.

## A deliberate departure from the research brief

The December research proposed renaming `waymo_mentions` to `earnings_mentions`, folding `competitor_snapshots` and `fleet_snapshots` into one metrics table, and adding an effective-dated `operator_city_status` table. This plan does none of those, and the owner should confirm that before merge:

- **No rename.** `waymo_mentions` is read by the review queue, the public earnings pages, promotion and extraction. A rename touches all of them at once for no reader-visible gain, and a rename is on the owner-yes list. Instead the table gains a `subject_company_id` column. The name becomes historical; `schema.md` says so.
- **No snapshot merge.** `competitor_snapshots` already holds per-program readings with a disclosure quality. The scoreboard can read it as is.
- **No `operator_city_status` yet.** `cities` already has one row per city per company with a status. "Cities live" is a count over it. Effective-dated history is worth having and can follow launch.

The trade: less tidy names, in exchange for a migration that cannot lose data and feature lanes that start a day sooner.

## The migration (`supabase/migrations/0014_multi_operator.sql`)

All statements additive. No drop, rename, retype or delete. RLS enabled on both new tables.

### 1. `waymo_mentions.subject_company_id`

- Add `subject_company_id uuid references companies(id)`, nullable.
- Backfill every existing row from its event: `earnings_events.subject_company_id`.
- Index on `(subject_company_id, review_status)`.
- Stays nullable in this migration. A follow-up makes it `not null` once extraction writes it for every new row.

Meaning: `earnings_events.company_id` is who spoke (the filer), `waymo_mentions.subject_company_id` is who the quote is about. An Uber call can carry mentions about six operators.

### 2. `disclosed_metrics.source_tier`

- Add `source_tier text not null` with a check: `company_disclosed`, `regulatory`, `press_reported`, `community_tracked`. No default: a default of `company_disclosed` would silently label a press or investor figure as a company disclosure whenever a writer omitted the column (Codex review, pull request 11).
- A `before insert or update` trigger keeps the tier honest while existing writers (the admin form, promotion) still write only `attribution`: on insert, when `source_tier` is null it is derived from `attribution`; on update, when `attribution` changes, the tier value does not, and the old tier was the one its old attribution maps to, it is re-derived. A tier set on purpose (`regulatory`, `community_tracked`) is therefore left alone by a later attribution change. (Amended during the build, after review: the first rule re-derived whenever the tier value was unchanged, which overwrote deliberate tiers. Shipped as `0015` because `0014` was already on staging.)
- Backfill from the existing `attribution` column: `company` to `company_disclosed`; `media`, `investor` and `analyst` to `press_reported`.
- `attribution` stays. It records who said it; `source_tier` records how far to trust it. An investor letter and a press report are both "not confirmed in a company or regulator document", which is what `press_reported` means on the scoreboard.

### 3. `proposed_changes`

Columns: `id` uuid pk; `target_table` text with a check limited to `disclosed_metrics`, `waymo_mentions`, `cities`, `milestones`, `competitor_snapshots`; `operation` text check `insert` or `update`; `target_id` uuid null; `payload` jsonb not null; `company_id` uuid not null references companies; `source_id` uuid not null references sources; `quote_text` text; `origin` text not null; `gate_decision` text check `publish`, `inbox`, `noop`; `gate_reasons` text[] not null default '{}'; `status` text not null default `pending` check `pending`, `approved`, `rejected`, `auto_applied`; `applied_record_id` uuid null; `model` text; `second_model` text; `reviewed_at` timestamptz; `created_at`, `updated_at`.

- Check constraint: `operation = 'update'` requires `target_id`.
- RLS: no anon access at all. Admin select, insert, update. No delete policy.
- Audit trigger and `updated_at` trigger, as on other uuid tables.
- Index on `(status, created_at)`.

`gate_decision` and `gate_reasons` store what `decidePublish` (bake-off B) returned, so the inbox can show the owner why something is waiting.

### 4. `job_runs`

Columns: `id` uuid pk; `job` text not null; `started_at` timestamptz not null; `finished_at` timestamptz; `status` text not null check `running`, `ok`, `empty`, `failed`; `rows_fetched` int; `rows_changed` int; `detail` text; `created_at`.

- `empty` is its own status: a run that finished without error and fetched nothing. It is not `ok`. (Reference: 16 green no-op runs, May to August 2026.)
- RLS: no anon access. Admin select and insert. Rows are written with the service role from GitHub Actions.
- No audit trigger: this table is itself a log.
- Index on `(job, started_at desc)`.

## Also in this pull request

- `lib/supabase/types.ts` regenerated, or hand-extended for the new columns and tables if the generator needs production credentials (say which in the pull request).
- `schema.md`: entries for the two new tables and the two new columns, including the note that `waymo_mentions` now holds mentions about any operator.
- `architecture.md`: migration history line; debt item for making `subject_company_id` not null.
- `scripts/test-rls.ts` extended: anon cannot select from `proposed_changes` or `job_runs`, and cannot insert into either.
- A policy check that can tell "locked down on purpose" from "no policies at all". With RLS on and no policies, Postgres denies everything, so anon-denial tests alone would pass even if every admin policy were missing (Codex review, pull request 11). Add `scripts/check-policies.sql`, run by the CI database job with `psql` against staging, which fails unless: RLS is enabled on both new tables; `proposed_changes` has admin select, insert and update policies and no anon-visible policy and no delete policy; `job_runs` has admin select and insert policies and no anon-visible policy. It reads `pg_class.relrowsecurity` and `pg_policies` and raises an exception naming what is missing.

## Not in this pull request

No code reads or writes the new columns or tables yet. Extraction, the review queue, promotion and every page behave exactly as before. Those changes belong to the feature lanes.

## Acceptance tests

1. The migration applies cleanly to staging on top of 0013 (the CI database job).
2. Applied twice, the second run is a no-op (the CLI's migration table already guarantees this; the SQL must not depend on it by using `if not exists` where cheap).
3. On staging, after applying: every `waymo_mentions` row whose event has a subject has a non-null `subject_company_id` equal to it; every `disclosed_metrics` row has a `source_tier` consistent with its `attribution` per the mapping above. Staging has no rows in either table, so also show the two backfill statements are correct by a seeded check in the pull request description: insert one row of each attribution on staging before the migration in a scratch run, or state plainly that the backfill was verified by reading and not by execution.
4. `scripts/test-rls.ts` passes on staging (anon is denied on both new tables), and `scripts/check-policies.sql` passes on staging and fails when any one expected policy is dropped or RLS is disabled on either table. Show the failing run for one dropped policy in the pull request description, then restore it.
5. `npm run typecheck` passes with the updated types.
6. On staging, through the same path the admin form uses (an insert that sets `attribution` and omits `source_tier`): `media`, `investor` and `analyst` rows come back `press_reported`, a `company` row comes back `company_disclosed`. Updating a row's `attribution` from `company` to `investor` without touching the tier moves it to `press_reported`. An insert with `attribution = 'company'` and an explicit `source_tier = 'regulatory'` keeps `regulatory`. Test rows are deleted afterwards.
7. A `proposed_changes` row with `operation = 'update'` and no `target_id` is rejected by the database.
8. A `job_runs` row with `status = 'done'` is rejected by the database.

## Production

Merging this pull request does not change the production database. Applying 0014 to production is a separate step through a named GitHub Actions job, after merge. It is additive, so it is not on the owner-yes list, but it is the first production schema change under the new process: tell the owner before it runs and after it lands, with the row counts of the two backfilled tables before and after.

## What to click

Nothing on the site changes. In the `empty-seat-staging` Supabase project, the Table Editor should show two new tables, `proposed_changes` and `job_runs`, both empty, and a new `source_tier` column on `disclosed_metrics`.
