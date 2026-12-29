-- 0025_ride_estimates_mileage_split.sql
-- Lane 50 (plans/lane-50-utilization.md).
--
-- California's regulator (CPUC) has every permitted carrier file a monthly
-- table that splits its miles three ways: waiting for a request (Period 1),
-- driving to a pickup (Period 2) and carrying a passenger (Period 3). It
-- also gives the exact trip count, the passengers carried and the passenger
-- miles. The scraper has read that table since module 2.2 and kept two
-- numbers from it: trips, stored only as a weekly rate, and total miles.
--
-- Adds six columns to ride_estimates so the rest can be kept. All are
-- nullable and null for every existing row. No backfill here: the scraper
-- fills them the next time it reads each quarter (lane 50c). Nothing
-- existing is changed, narrowed or removed. RLS unchanged (the columns are
-- covered by the table's existing policies: public read, admin write).
--
-- A null means "not on file", never zero. The checks only refuse a negative
-- number, which no filing can mean.
--
-- Safe to run twice.

alter table ride_estimates
  add column if not exists trips_total        numeric,
  add column if not exists vmt_period_1       numeric,
  add column if not exists vmt_period_2       numeric,
  add column if not exists vmt_period_3       numeric,
  add column if not exists passengers_carried numeric,
  add column if not exists passenger_miles    numeric;

do $$
declare
  c text;
begin
  foreach c in array array[
    'trips_total', 'vmt_period_1', 'vmt_period_2', 'vmt_period_3',
    'passengers_carried', 'passenger_miles'
  ] loop
    if not exists (
      select 1 from pg_constraint
       where conrelid = 'public.ride_estimates'::regclass
         and conname = 'ride_estimates_' || c || '_not_negative'
    ) then
      execute format(
        'alter table ride_estimates add constraint %I check (%I is null or %I >= 0)',
        'ride_estimates_' || c || '_not_negative', c, c
      );
    end if;
  end loop;
end $$;

comment on column ride_estimates.trips_total is
  'Trips in the period as filed (CPUC TotalTrips, summed over the months of the quarter). rides_per_week is this divided by 13 and rounded down; this is the exact count (lane 50).';
comment on column ride_estimates.vmt_period_1 is
  'Vehicle miles with no passenger and no pickup under way: waiting for a request (CPUC TotalVMTPeriod1, D.20-11-046 Appendix A). Lane 50.';
comment on column ride_estimates.vmt_period_2 is
  'Vehicle miles from where the vehicle accepted a trip to the pickup point (CPUC TotalVMTPeriod2). Lane 50.';
comment on column ride_estimates.vmt_period_3 is
  'Vehicle miles from pickup to drop-off, a passenger on board (CPUC TotalVMTPeriod3). Lane 50.';
comment on column ride_estimates.passengers_carried is
  'Passengers carried in the period (CPUC TotalPassengersCarried). Lane 50.';
comment on column ride_estimates.passenger_miles is
  'Passenger miles: passengers times the miles traveled with them on board (CPUC TotalPMT). Lane 50.';
