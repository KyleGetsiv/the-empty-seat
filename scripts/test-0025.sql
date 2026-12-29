-- scripts/test-0025.sql
-- Database-level acceptance tests for migration 0025
-- (plans/lane-50-utilization.md).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0025.sql
-- One transaction, rolled back: no test row is left behind.

begin;

do $$
declare
  v_company uuid;
  v_row     uuid;
  v_count   int;
  c         text;
  v_cols    text[] := array[
    'trips_total', 'vmt_period_1', 'vmt_period_2', 'vmt_period_3',
    'passengers_carried', 'passenger_miles'
  ];
begin
  select id into v_company from companies order by slug limit 1;
  if v_company is null then
    raise exception 'test-0025 needs a row in companies (is the database seeded?)';
  end if;

  -- All six columns exist, are numeric and may be null.
  select count(*) into v_count from information_schema.columns
   where table_schema = 'public' and table_name = 'ride_estimates'
     and column_name = any (v_cols) and data_type = 'numeric' and is_nullable = 'YES';
  if v_count <> 6 then raise exception 'test-0025: expected 6 nullable numeric columns, found %', v_count; end if;

  -- Each has exactly its own not-negative check.
  select count(*) into v_count from pg_constraint
   where conrelid = 'public.ride_estimates'::regclass and contype = 'c'
     and conname like 'ride\_estimates\_%\_not\_negative';
  if v_count <> 6 then raise exception 'test-0025: expected 6 not-negative checks, found %', v_count; end if;

  -- The columns that were there before are still there.
  select count(*) into v_count from information_schema.columns
   where table_schema = 'public' and table_name = 'ride_estimates'
     and column_name in ('rides_per_week', 'vehicle_miles_traveled', 'program_id', 'tier',
                         'period_start', 'period_end', 'company_id', 'city_id', 'source_id');
  if v_count <> 9 then raise exception 'test-0025: an existing ride_estimates column is missing (% of 9 found)', v_count; end if;

  -- A row saves without the new columns, exactly as before, and reads null.
  insert into ride_estimates (company_id, period_start, period_end, rides_per_week, confidence)
    values (v_company, date '1999-01-01', date '1999-03-31', 10, 'high') returning id into v_row;
  select count(*) into v_count from ride_estimates
   where id = v_row and trips_total is null and vmt_period_1 is null and vmt_period_2 is null
     and vmt_period_3 is null and passengers_carried is null and passenger_miles is null;
  if v_count <> 1 then raise exception 'test-0025: a row written the old way does not read null in the new columns'; end if;

  -- The split saves, decimals kept, and zero is allowed.
  update ride_estimates
     set trips_total = 3905934, vmt_period_1 = 7598817.87, vmt_period_2 = 3765605.39,
         vmt_period_3 = 15025144.01, passengers_carried = 4905478, passenger_miles = 0
   where id = v_row;
  select count(*) into v_count from ride_estimates
   where id = v_row and vmt_period_1 = 7598817.87 and passenger_miles = 0 and trips_total = 3905934;
  if v_count <> 1 then raise exception 'test-0025: the split did not save as written'; end if;

  -- A negative number is refused in every one of the six.
  foreach c in array v_cols loop
    begin
      execute format('update ride_estimates set %I = -1 where id = $1', c) using v_row;
      raise exception 'test-0025: % accepted a negative number', c;
    exception when check_violation then null;
    end;
  end loop;

  -- The table's policies are the four it had: public read, admin write.
  select count(*) into v_count from pg_policies
   where schemaname = 'public' and tablename = 'ride_estimates';
  if v_count <> 4 then raise exception 'test-0025: ride_estimates has % policies, expected 4', v_count; end if;
end $$;

rollback;
