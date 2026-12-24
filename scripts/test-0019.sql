-- scripts/test-0019.sql
-- Database-level acceptance tests for migration 0019
-- (plans/lane-3-earnings-eight-companies.md, part B).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0019.sql
-- One transaction, rolled back: no test row is left behind.

begin;

do $$
declare
  v_company uuid;
  v_type    text;
  v_refused boolean;
begin
  select id into v_company from companies order by slug limit 1;
  if v_company is null then
    raise exception 'test-0019 needs a row in companies (is the database seeded?)';
  end if;

  -- The two foreign forms are accepted, and so is every type accepted before.
  foreach v_type in array array['6-K', '20-F', '10-K', '10-Q', '8-K', 'earnings_call', 'shareholder_letter', 'investor_day', 'press_release'] loop
    insert into earnings_events (company_id, subject_company_id, fiscal_period, event_type, event_date)
      values (v_company, v_company, 'test-0019', v_type, date '2026-11-16');
  end loop;

  -- Anything else is still refused: the list was widened, not removed.
  foreach v_type in array array['6K', '8-K/A', 'blog_post', ''] loop
    v_refused := false;
    begin
      insert into earnings_events (company_id, subject_company_id, fiscal_period, event_type, event_date)
        values (v_company, v_company, 'test-0019', v_type, date '2026-11-16');
    exception when check_violation then
      v_refused := true;
    end;
    if not v_refused then raise exception 'test-0019: event type "%" was accepted', v_type; end if;
  end loop;

  raise notice 'test-0019: all checks passed';
end $$;

rollback;
