-- 0018_city_status_source.sql
-- Lane 8, part 1 (plans/lane-8-testing-cities.md).
--
-- A city's status ('public', 'employee', ...) had no record of where it came
-- from or when it was true. The scoreboard's "Testing in N more" line counts
-- employee-only cities, and a published count needs a source and a date.
--
-- Adds two nullable columns. No backfill, no default, nothing existing is
-- changed, narrowed or removed: every current row keeps both empty until
-- the owner fills them in the admin. RLS is unchanged; the existing cities
-- policies and audit trigger cover the new columns.
--
-- Safe to run twice.

alter table cities
  add column if not exists status_source_id uuid references sources(id),
  add column if not exists status_as_of date;

comment on column cities.status_source_id is
  'The source that supports this city''s current status. Null: not yet sourced; such a city is not counted in any published figure.';
comment on column cities.status_as_of is
  'The date the source says the status held. Null: not dated.';

create index if not exists cities_status_source_id_idx on cities(status_source_id);
