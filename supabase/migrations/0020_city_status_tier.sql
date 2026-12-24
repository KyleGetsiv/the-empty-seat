-- 0020_city_status_tier.sql
-- Lanes 8 and 9 (plans/lane-8-testing-cities.md, plans/lane-9-city-pages.md).
--
-- Migration 0018 gave a city's status a source and a date. A published
-- number also needs to say what kind of evidence it rests on: the company's
-- own statement, a regulator, the press, or a community tracker. `sources`
-- carries no tier, so a count of cities by status ("Testing in 3 more",
-- "two operators carry riders in Austin") could not be labeled, and both
-- lanes stopped there in review.
--
-- Adds one nullable column with the same four values disclosed_metrics
-- uses. No backfill, no default; nothing existing is changed, narrowed or
-- removed. A status with no tier is simply not counted. RLS unchanged.
--
-- Safe to run twice.

alter table cities
  add column if not exists status_source_tier text;

alter table cities drop constraint if exists cities_status_source_tier_check;
alter table cities add constraint cities_status_source_tier_check
  check (status_source_tier is null
      or status_source_tier in ('company_disclosed', 'regulatory', 'press_reported', 'community_tracked'));

comment on column cities.status_source_tier is
  'What kind of evidence the status source is. Null: not classified; such a status is not counted in any published figure.';
