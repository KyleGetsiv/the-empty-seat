-- scripts/test-0018.sql
-- Database-level acceptance tests for migration 0018
-- (plans/lane-8-testing-cities.md, part 1).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0018.sql
-- One transaction, rolled back: no test row is left behind.

begin;

do $$
declare
  v_company uuid;
  v_source  uuid;
  v_city    uuid;
  v_count   int;
  v_refused boolean := false;
begin
  select id into v_company from companies order by slug limit 1;
  if v_company is null then
    raise exception 'test-0018 needs a row in companies (is the database seeded?)';
  end if;

  -- Both columns exist, are nullable, and have the intended types.
  select count(*) into v_count from information_schema.columns
   where table_schema = 'public' and table_name = 'cities'
     and ((column_name = 'status_source_id' and data_type = 'uuid' and is_nullable = 'YES')
       or (column_name = 'status_as_of' and data_type = 'date' and is_nullable = 'YES'));
  if v_count <> 2 then
    raise exception 'test-0018: expected two nullable columns on cities, found %', v_count;
  end if;

  -- A city saves without either field, exactly as before the migration.
  insert into cities (company_id, name, status) values (v_company, 'test-0018 plain', 'employee') returning id into v_city;
  select count(*) into v_count from cities where id = v_city and status_source_id is null and status_as_of is null;
  if v_count <> 1 then raise exception 'test-0018: a city without the new fields did not save empty'; end if;

  -- A city saves with both.
  insert into sources (url, publisher, title) values ('https://example.com/test-0018', 'test-0018', 'test-0018') returning id into v_source;
  insert into cities (company_id, name, status, status_source_id, status_as_of)
    values (v_company, 'test-0018 sourced', 'employee', v_source, date '2026-12-01') returning id into v_city;
  select count(*) into v_count from cities where id = v_city and status_source_id = v_source and status_as_of = date '2026-12-01';
  if v_count <> 1 then raise exception 'test-0018: a city with the new fields did not save them'; end if;

  -- The fields can be cleared again.
  update cities set status_source_id = null, status_as_of = null where id = v_city;

  -- A source that does not exist is refused.
  begin
    insert into cities (company_id, name, status, status_source_id)
      values (v_company, 'test-0018 bad source', 'employee', gen_random_uuid());
  exception when foreign_key_violation then
    v_refused := true;
  end;
  if not v_refused then raise exception 'test-0018: a status source that is not in sources was accepted'; end if;

  -- A source in use by a city cannot be deleted out from under it.
  update cities set status_source_id = v_source where id = v_city;
  v_refused := false;
  begin
    delete from sources where id = v_source;
  exception when foreign_key_violation then
    v_refused := true;
  end;
  if not v_refused then raise exception 'test-0018: a source a city relies on was deleted'; end if;

  raise notice 'test-0018: all checks passed';
end $$;

rollback;
