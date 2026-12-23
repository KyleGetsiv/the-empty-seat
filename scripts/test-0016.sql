-- scripts/test-0016.sql
-- Database-level acceptance tests for migrations 0016 and 0017
-- (plans/schema-0016-approve-proposal.md).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0016.sql
-- One transaction, rolled back: no test row is left behind either way.

begin;

do $$
declare
  v_company uuid;
  v_other   uuid;
  v_source  uuid;
  v_p       uuid;
  v_p2      uuid;
  v_id      uuid;
  v_row     disclosed_metrics%rowtype;
  v_prop    proposed_changes%rowtype;
  v_stamp   timestamptz;
  v_count   int;
  v_good    jsonb := '{"metric":"test_0016_metric","value":"123","as_of":"2026-11-05","attribution":"company","source_tier":"company_disclosed","notes":""}';
  v_refused boolean;
begin
  select id into v_company from companies order by slug limit 1;
  select id into v_other from companies where id <> v_company order by slug limit 1;
  if v_company is null or v_other is null then
    raise exception 'test-0016 needs at least two rows in companies (is the database seeded?)';
  end if;
  insert into sources (url, publisher, title)
    values ('https://example.com/test-0016', 'test-0016', 'test-0016') returning id into v_source;

  -- Test 1: approving an insert publishes one figure and settles the proposal.
  insert into proposed_changes (target_table, operation, payload, company_id, source_id, origin, quote_text)
    values ('disclosed_metrics', 'insert', v_good, v_company, v_source, 'test-0016', 'a quote for test-0016') returning id into v_p;
  -- The caller tries to smuggle another company and source in; both are ignored.
  v_id := approve_proposed_metric(v_p, v_good || jsonb_build_object('company_id', v_other, 'source_id', gen_random_uuid()));
  select * into v_row from disclosed_metrics where id = v_id;
  if v_row.company_id <> v_company or v_row.source_id <> v_source or v_row.value <> 123
     or v_row.as_of <> date '2026-11-05' or v_row.source_tier <> 'company_disclosed'
     or v_row.notes is not null or v_row.scope <> 'worldwide' then
    raise exception 'test 1 failed: published row is wrong: %', row_to_json(v_row);
  end if;
  select * into v_prop from proposed_changes where id = v_p;
  if v_prop.status <> 'approved' or v_prop.applied_record_id <> v_id or v_prop.reviewed_at is null then
    raise exception 'test 1 failed: proposal not settled: %', row_to_json(v_prop);
  end if;

  -- Test 2: a second approval is refused and creates nothing.
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p, v_good || '{"as_of":"2026-11-06"}');
  exception when others then
    if sqlerrm <> 'proposal_not_pending' then raise exception 'test 2 failed: wrong refusal: %', sqlerrm; end if;
    v_refused := true;
  end;
  select count(*) into v_count from disclosed_metrics where metric = 'test_0016_metric';
  if not v_refused or v_count <> 1 then raise exception 'test 2 failed: refused=%, rows=%', v_refused, v_count; end if;

  -- Test 3: a collision with a published figure is refused; the proposal stays pending.
  insert into proposed_changes (target_table, operation, payload, company_id, source_id, origin, quote_text)
    values ('disclosed_metrics', 'insert', v_good, v_company, v_source, 'test-0016', 'a quote for test-0016') returning id into v_p2;
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p2, v_good);
  exception when unique_violation then
    v_refused := true;
  end;
  select * into v_prop from proposed_changes where id = v_p2;
  if not v_refused or v_prop.status <> 'pending' or v_prop.applied_record_id is not null then
    raise exception 'test 3 failed: refused=%, proposal=%', v_refused, row_to_json(v_prop);
  end if;

  -- Test 4: an update needs the updated_at the caller read.
  update disclosed_metrics set updated_at = now() - interval '1 day' where id = v_id returning updated_at into v_stamp;
  select updated_at into v_stamp from disclosed_metrics where id = v_id;
  insert into proposed_changes (target_table, operation, target_id, payload, company_id, source_id, origin, quote_text)
    values ('disclosed_metrics', 'update', v_id, v_good, v_company, v_source, 'test-0016', 'a quote for test-0016') returning id into v_p2;
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p2, v_good || '{"value":"999"}', v_stamp - interval '1 second');
  exception when others then
    if sqlerrm <> 'target_changed' then raise exception 'test 4 failed: wrong refusal: %', sqlerrm; end if;
    v_refused := true;
  end;
  select * into v_row from disclosed_metrics where id = v_id;
  select * into v_prop from proposed_changes where id = v_p2;
  if not v_refused or v_row.value <> 123 or v_prop.status <> 'pending' then
    raise exception 'test 4 failed (stale): refused=%, value=%, status=%', v_refused, v_row.value, v_prop.status;
  end if;
  -- No expected timestamp at all is also a refusal.
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p2, v_good || '{"value":"999"}');
  exception when others then
    v_refused := (sqlerrm = 'target_changed');
  end;
  if not v_refused then raise exception 'test 4 failed: an update with no expected timestamp was not refused'; end if;
  -- The right timestamp applies it.
  perform approve_proposed_metric(v_p2, v_good || '{"value":"999"}', v_stamp);
  select * into v_row from disclosed_metrics where id = v_id;
  select * into v_prop from proposed_changes where id = v_p2;
  if v_row.value <> 999 or v_prop.status <> 'approved' or v_prop.applied_record_id <> v_id then
    raise exception 'test 4 failed (fresh): value=%, proposal=%', v_row.value, row_to_json(v_prop);
  end if;

  -- Test 5: an update whose target belongs to another company is refused.
  select updated_at into v_stamp from disclosed_metrics where id = v_id;
  insert into proposed_changes (target_table, operation, target_id, payload, company_id, source_id, origin, quote_text)
    values ('disclosed_metrics', 'update', v_id, v_good, v_other, v_source, 'test-0016', 'a quote for test-0016') returning id into v_p2;
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p2, v_good || '{"value":"5"}', v_stamp);
  exception when others then
    if sqlerrm <> 'target_changed' then raise exception 'test 5 failed: wrong refusal: %', sqlerrm; end if;
    v_refused := true;
  end;
  select * into v_row from disclosed_metrics where id = v_id;
  if not v_refused or v_row.value <> 999 or v_row.company_id <> v_company then
    raise exception 'test 5 failed: refused=%, row=%', v_refused, row_to_json(v_row);
  end if;

  -- Test 6: a proposal for another table is refused.
  insert into proposed_changes (target_table, operation, payload, company_id, source_id, origin, quote_text)
    values ('cities', 'insert', '{"name":"test-0016"}', v_company, v_source, 'test-0016', 'a quote for test-0016') returning id into v_p2;
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p2, v_good || '{"as_of":"2026-11-07"}');
  exception when others then
    if sqlerrm <> 'unsupported_table' then raise exception 'test 6 failed: wrong refusal: %', sqlerrm; end if;
    v_refused := true;
  end;
  if not v_refused then raise exception 'test 6 failed: a cities proposal was applied'; end if;

  -- An unknown id is refused.
  v_refused := false;
  begin
    perform approve_proposed_metric(gen_random_uuid(), v_good);
  exception when others then
    v_refused := (sqlerrm = 'proposal_not_found');
  end;
  if not v_refused then raise exception 'unknown proposal id was not refused'; end if;

  -- Test 8 (0017): a proposal with no quote, or a blank one, is refused.
  insert into proposed_changes (target_table, operation, payload, company_id, source_id, origin)
    values ('disclosed_metrics', 'insert', v_good || '{"as_of":"2026-11-08"}', v_company, v_source, 'test-0016') returning id into v_p2;
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p2, v_good || '{"as_of":"2026-11-08"}');
  exception when others then
    if sqlerrm <> 'quote_missing' then raise exception 'test 8 failed: wrong refusal: %', sqlerrm; end if;
    v_refused := true;
  end;
  if not v_refused then raise exception 'test 8 failed: a proposal with no quote was applied'; end if;
  update proposed_changes set quote_text = '   ' where id = v_p2;
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p2, v_good || '{"as_of":"2026-11-08"}');
  exception when others then
    v_refused := (sqlerrm = 'quote_missing');
  end;
  if not v_refused then raise exception 'test 8 failed: a blank quote was accepted'; end if;

  -- Test 9 (0017): a proposal flagged quote_unverified is refused.
  update proposed_changes set quote_text = 'a quote', gate_reasons = array['no_second_reading', 'quote_unverified'] where id = v_p2;
  v_refused := false;
  begin
    perform approve_proposed_metric(v_p2, v_good || '{"as_of":"2026-11-08"}');
  exception when others then
    if sqlerrm <> 'quote_unverified' then raise exception 'test 9 failed: wrong refusal: %', sqlerrm; end if;
    v_refused := true;
  end;
  select count(*) into v_count from disclosed_metrics where metric = 'test_0016_metric' and as_of = date '2026-11-08';
  if not v_refused or v_count <> 0 then raise exception 'test 9 failed: refused=%, rows=%', v_refused, v_count; end if;
  -- With the flag gone and a quote present, the same proposal applies.
  update proposed_changes set gate_reasons = array['no_second_reading'] where id = v_p2;
  perform approve_proposed_metric(v_p2, v_good || '{"as_of":"2026-11-08"}');

  -- Test 7: only the service role may execute it.
  if has_function_privilege('anon', 'approve_proposed_metric(uuid, jsonb, timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'approve_proposed_metric(uuid, jsonb, timestamptz)', 'execute') then
    raise exception 'test 7 failed: anon or authenticated can execute approve_proposed_metric';
  end if;
  if not has_function_privilege('service_role', 'approve_proposed_metric(uuid, jsonb, timestamptz)', 'execute') then
    raise exception 'test 7 failed: service_role cannot execute approve_proposed_metric';
  end if;

  raise notice 'test-0016: all tests passed';
end;
$$;

rollback;
