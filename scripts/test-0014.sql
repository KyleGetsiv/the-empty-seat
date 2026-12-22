-- scripts/test-0014.sql
-- Database-level acceptance tests for migrations 0014 and 0015
-- (plans/schema-0014-multi-operator.md, tests 3, 6, 7 and 8).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0014.sql
-- Everything happens in one transaction that is rolled back, so no test row
-- is left behind whether the tests pass or fail.

begin;

do $$
declare
  v_company uuid;
  v_other   uuid;
  v_source  uuid;
  v_event   uuid;
  v_id      uuid;
  v_tier    text;
  v_subject uuid;
begin
  select id into v_company from companies order by slug limit 1;
  select id into v_other from companies where id <> v_company order by slug limit 1;
  if v_company is null or v_other is null then
    raise exception 'test-0014 needs at least two rows in companies (is the database seeded?)';
  end if;
  insert into sources (url, publisher, title)
    values ('https://example.com/test-0014', 'test-0014', 'test-0014') returning id into v_source;

  -- Test 3a: the mapping the backfill used.
  if source_tier_for_attribution('company') <> 'company_disclosed'
     or source_tier_for_attribution('media') <> 'press_reported'
     or source_tier_for_attribution('investor') <> 'press_reported'
     or source_tier_for_attribution('analyst') <> 'press_reported' then
    raise exception 'source_tier_for_attribution mapping is wrong';
  end if;

  -- Test 6: writers that set only attribution get the right tier.
  insert into disclosed_metrics (company_id, metric, value, as_of, attribution)
    values (v_company, 'test_0014_a', 1, '1999-01-01', 'media') returning source_tier into v_tier;
  if v_tier <> 'press_reported' then raise exception 'media insert got tier %', v_tier; end if;

  insert into disclosed_metrics (company_id, metric, value, as_of, attribution)
    values (v_company, 'test_0014_b', 1, '1999-01-01', 'investor') returning source_tier into v_tier;
  if v_tier <> 'press_reported' then raise exception 'investor insert got tier %', v_tier; end if;

  insert into disclosed_metrics (company_id, metric, value, as_of, attribution)
    values (v_company, 'test_0014_c', 1, '1999-01-01', 'analyst') returning source_tier into v_tier;
  if v_tier <> 'press_reported' then raise exception 'analyst insert got tier %', v_tier; end if;

  insert into disclosed_metrics (company_id, metric, value, as_of, attribution)
    values (v_company, 'test_0014_d', 1, '1999-01-01', 'company') returning id, source_tier into v_id, v_tier;
  if v_tier <> 'company_disclosed' then raise exception 'company insert got tier %', v_tier; end if;

  -- The default attribution ('company') with no tier given.
  insert into disclosed_metrics (company_id, metric, value, as_of)
    values (v_company, 'test_0014_e', 1, '1999-01-01') returning source_tier into v_tier;
  if v_tier <> 'company_disclosed' then raise exception 'default-attribution insert got tier %', v_tier; end if;

  -- Changing attribution without touching the tier re-derives it.
  update disclosed_metrics set attribution = 'investor' where id = v_id returning source_tier into v_tier;
  if v_tier <> 'press_reported' then raise exception 'attribution update left tier %', v_tier; end if;

  -- An unrelated update leaves the tier alone.
  update disclosed_metrics set source_tier = 'community_tracked' where id = v_id;
  update disclosed_metrics set notes = 'x' where id = v_id returning source_tier into v_tier;
  if v_tier <> 'community_tracked' then raise exception 'unrelated update changed tier to %', v_tier; end if;

  -- An explicit tier wins, on insert and when set together with attribution.
  insert into disclosed_metrics (company_id, metric, value, as_of, attribution, source_tier)
    values (v_company, 'test_0014_f', 1, '1999-01-01', 'company', 'regulatory') returning id, source_tier into v_id, v_tier;
  if v_tier <> 'regulatory' then raise exception 'explicit regulatory insert got tier %', v_tier; end if;
  update disclosed_metrics set attribution = 'media', source_tier = 'community_tracked' where id = v_id returning source_tier into v_tier;
  if v_tier <> 'community_tracked' then raise exception 'explicit tier on update got %', v_tier; end if;

  -- A tier set on purpose survives an attribution change that leaves it
  -- alone (0015). v_id is at attribution 'media', tier 'community_tracked'.
  update disclosed_metrics set attribution = 'company' where id = v_id returning source_tier into v_tier;
  if v_tier <> 'community_tracked' then raise exception 'a deliberate tier was overwritten: %', v_tier; end if;
  update disclosed_metrics set attribution = 'media', source_tier = 'community_tracked' where id = v_id returning source_tier into v_tier;
  if v_tier <> 'community_tracked' then raise exception 'an explicitly retained tier was overwritten: %', v_tier; end if;
  -- Same for a regulator figure whose attribution is corrected.
  insert into disclosed_metrics (company_id, metric, value, as_of, attribution, source_tier)
    values (v_company, 'test_0014_h', 1, '1999-01-01', 'company', 'regulatory') returning id into v_id;
  update disclosed_metrics set attribution = 'analyst' where id = v_id returning source_tier into v_tier;
  if v_tier <> 'regulatory' then raise exception 'regulatory tier lost on attribution change: %', v_tier; end if;
  -- A tier that was following attribution still follows it.
  insert into disclosed_metrics (company_id, metric, value, as_of, attribution)
    values (v_company, 'test_0014_i', 1, '1999-01-01', 'media') returning id into v_id;
  update disclosed_metrics set attribution = 'company' where id = v_id returning source_tier into v_tier;
  if v_tier <> 'company_disclosed' then raise exception 'a following tier did not follow: %', v_tier; end if;

  -- An unknown tier is refused.
  begin
    insert into disclosed_metrics (company_id, metric, value, as_of, source_tier)
      values (v_company, 'test_0014_g', 1, '1999-01-01', 'estimated');
    raise exception 'an unknown source_tier was accepted';
  exception when check_violation then null;
  end;

  -- Test 3b: a mention can name its own subject, and the column takes a
  -- company other than the event's.
  insert into earnings_events (company_id, subject_company_id, event_type, fiscal_period, event_date)
    values (v_company, v_company, 'earnings_call', 'Q1 1999', '1999-01-01') returning id into v_event;
  insert into waymo_mentions (earnings_event_id, mention_type, quote_text, confidence, subject_company_id)
    values (v_event, 'other', 'test-0014', 'low', v_other) returning subject_company_id into v_subject;
  if v_subject <> v_other then raise exception 'subject_company_id did not hold'; end if;

  -- Test 7: an update proposal needs a target.
  insert into proposed_changes (target_table, operation, payload, company_id, source_id, origin)
    values ('disclosed_metrics', 'insert', '{}', v_company, v_source, 'test-0014');
  begin
    insert into proposed_changes (target_table, operation, payload, company_id, source_id, origin)
      values ('disclosed_metrics', 'update', '{}', v_company, v_source, 'test-0014');
    raise exception 'an update proposal with no target_id was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into proposed_changes (target_table, operation, payload, company_id, source_id, origin)
      values ('audit_log', 'insert', '{}', v_company, v_source, 'test-0014');
    raise exception 'a proposal against a table outside the whitelist was accepted';
  exception when check_violation then null;
  end;

  -- Test 8: job_runs takes its four statuses and nothing else.
  insert into job_runs (job, started_at, status) values ('test-0014', now(), 'empty');
  begin
    insert into job_runs (job, started_at, status) values ('test-0014', now(), 'done');
    raise exception 'job_runs accepted status done';
  exception when check_violation then null;
  end;

  raise notice 'test-0014: all database acceptance tests passed';
end $$;

rollback;
