-- scripts/test-0020.sql
-- Database-level acceptance tests for migration 0020
-- (plans/lane-8-testing-cities.md, plans/lane-9-city-pages.md).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0020.sql
-- One transaction, rolled back: no test row is left behind.

begin;

do $$
declare
  v_company uuid;
  v_tier    text;
  v_count   int;
  v_refused boolean;
begin
  select id into v_company from companies order by slug limit 1;
  if v_company is null then
    raise exception 'test-0020 needs a row in companies (is the database seeded?)';
  end if;

  select count(*) into v_count from information_schema.columns
   where table_schema = 'public' and table_name = 'cities'
     and column_name = 'status_source_tier' and data_type = 'text' and is_nullable = 'YES';
  if v_count <> 1 then raise exception 'test-0020: cities.status_source_tier is missing or not a nullable text column'; end if;

  -- A city saves with no tier, exactly as before.
  insert into cities (company_id, name, status) values (v_company, 'test-0020 none', 'employee');

  -- Each of the four tiers is accepted.
  foreach v_tier in array array['company_disclosed', 'regulatory', 'press_reported', 'community_tracked'] loop
    insert into cities (company_id, name, status, status_source_tier) values (v_company, 'test-0020 ' || v_tier, 'employee', v_tier);
  end loop;

  -- Anything else is refused.
  foreach v_tier in array array['company', 'press', 'Regulatory', ''] loop
    v_refused := false;
    begin
      insert into cities (company_id, name, status, status_source_tier) values (v_company, 'test-0020 bad', 'employee', v_tier);
    exception when check_violation then
      v_refused := true;
    end;
    if not v_refused then raise exception 'test-0020: tier "%" was accepted', v_tier; end if;
  end loop;

  raise notice 'test-0020: all checks passed';
end $$;

rollback;
