-- 0022_city_human_driver.sql
-- Lane 17 (plans/lane-17-human-driven-cities.md).
--
-- The owner decided on 2026-12-24 that a service open to the public with a
-- human driver in every car (Tesla in the San Francisco Bay Area) stays
-- listed as public, is marked as human-driven, and is not counted as a
-- driverless city. A city row had no way to say that: the status scale is
-- about who may ride, not about who is driving.
--
-- Adds one column, false for every existing row. No backfill: no row is
-- marked until a sourced entry marks it. Nothing existing is changed,
-- narrowed or removed. RLS unchanged (the column is covered by the table's
-- existing policies).
--
-- Safe to run twice.

alter table cities
  add column if not exists human_driver boolean not null default false;

comment on column cities.human_driver is
  'True when a human driver is in every car of this service in this city. Such a city is shown with a mark and is not counted as a driverless city (lane 17).';
