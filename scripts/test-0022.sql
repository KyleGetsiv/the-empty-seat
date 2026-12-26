-- scripts/test-0022.sql
-- Database-level acceptance tests for migration 0022
-- (plans/lane-17-human-driven-cities.md).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0022.sql
-- One transaction, rolled back: no test row is left behind.

begin;

do $$
declare
  v_company uuid;
  v_city    uuid;
  v_count   int;
begin
  select id into v_company from companies order by slug limit 1;
  if v_company is null then
    raise exception 'test-0022 needs a row in companies (is the database seeded?)';
  end if;

  select count(*) into v_count from information_schema.columns
   where table_schema = 'public' and table_name = 'cities'
     and column_name = 'human_driver' and data_type = 'boolean' and is_nullable = 'NO';
  if v_count <> 1 then raise exception 'test-0022: cities.human_driver is missing or not a non-null boolean'; end if;

  -- No existing row is marked.
  select count(*) into v_count from cities where human_driver;
  if v_count <> 0 then raise exception 'test-0022: % existing city row(s) are marked human-driven; none should be', v_count; end if;

  -- A new row saves without the column, exactly as before, and reads false.
  insert into cities (company_id, name, status)
    values (v_company, 'test-0022 city', 'public') returning id into v_city;
  select count(*) into v_count from cities where id = v_city and human_driver = false;
  if v_count <> 1 then raise exception 'test-0022: a new city is not unmarked by default'; end if;

  -- The mark can be set and cleared.
  update cities set human_driver = true where id = v_city;
  select count(*) into v_count from cities where id = v_city and human_driver;
  if v_count <> 1 then raise exception 'test-0022: the mark did not save'; end if;
  update cities set human_driver = false where id = v_city;

  -- It cannot be null.
  begin
    update cities set human_driver = null where id = v_city;
    raise exception 'test-0022: human_driver accepted null';
  exception when not_null_violation then null;
  end;
end $$;

rollback;
