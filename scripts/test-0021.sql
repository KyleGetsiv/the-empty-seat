-- scripts/test-0021.sql
-- Database-level acceptance tests for migration 0021
-- (plans/lane-10-auto-review.md, part 1).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0021.sql
-- One transaction, rolled back: no test row is left behind.

begin;

do $$
declare
  v_company uuid;
  v_event   uuid;
  v_mention uuid;
  v_count   int;
begin
  select id into v_company from companies order by slug limit 1;
  if v_company is null then
    raise exception 'test-0021 needs a row in companies (is the database seeded?)';
  end if;

  select count(*) into v_count from information_schema.columns
   where table_schema = 'public' and table_name = 'waymo_mentions'
     and column_name = 'auto_approved_at' and data_type = 'timestamp with time zone' and is_nullable = 'YES';
  if v_count <> 1 then raise exception 'test-0021: waymo_mentions.auto_approved_at is missing or not a nullable timestamptz'; end if;

  insert into earnings_events (company_id, subject_company_id, fiscal_period, event_type, event_date)
    values (v_company, v_company, 'test-0021', '8-K', date '2026-12-01') returning id into v_event;

  -- A mention saves without the mark, exactly as before, and reads as not auto-approved.
  insert into waymo_mentions (earnings_event_id, quote_text, mention_type, confidence)
    values (v_event, 'test-0021 a quote long enough', 'other', 'high') returning id into v_mention;
  select count(*) into v_count from waymo_mentions where id = v_mention and auto_approved_at is null;
  if v_count <> 1 then raise exception 'test-0021: a new mention is not unmarked by default'; end if;

  -- The mark can be set and cleared.
  update waymo_mentions set review_status = 'approved', auto_approved_at = now() where id = v_mention;
  select count(*) into v_count from waymo_mentions where id = v_mention and auto_approved_at is not null;
  if v_count <> 1 then raise exception 'test-0021: the mark did not save'; end if;
  update waymo_mentions set review_status = 'rejected', auto_approved_at = null where id = v_mention;
  select count(*) into v_count from waymo_mentions where id = v_mention and auto_approved_at is null;
  if v_count <> 1 then raise exception 'test-0021: the mark did not clear'; end if;

  raise notice 'test-0021: all checks passed';
end $$;

rollback;
