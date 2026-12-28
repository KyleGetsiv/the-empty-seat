-- scripts/test-0023.sql
-- Database-level acceptance tests for migration 0023
-- (plans/lane-40-changelog.md, the schema half).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0023.sql
-- One transaction, rolled back: no test row and no log entry is left behind.

begin;

do $$
declare
  v_company  uuid;
  v_company2 uuid;
  v_program  uuid;
  v_source   uuid;
  v_source2  uuid;
  v_metric   uuid;
  v_snap     uuid;
  v_city     uuid;
  v_event    uuid;
  v_mention  uuid;
  v_count    int;
  v_row      public_changes%rowtype;
  v_audit    int;
  v_visible  uuid;
  v_hidden   uuid;
begin
  select id into v_company from companies order by slug limit 1;
  if v_company is null then
    raise exception 'test-0023 needs a row in companies (is the database seeded?)';
  end if;

  -- The table is a log: RLS on, exactly two select policies, no way to write
  -- through the API, and no foreign keys that could block a watched write.
  select count(*) into v_count from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'public_changes' and c.relrowsecurity;
  if v_count <> 1 then raise exception 'test-0023: public_changes is missing or has RLS off'; end if;
  select count(*) into v_count from pg_policies where schemaname = 'public' and tablename = 'public_changes';
  if v_count <> 2 then raise exception 'test-0023: public_changes has % policies, expected 2', v_count; end if;
  select count(*) into v_count from pg_policies where schemaname = 'public' and tablename = 'public_changes' and cmd <> 'SELECT';
  if v_count <> 0 then raise exception 'test-0023: public_changes has a policy that allows a write'; end if;
  select count(*) into v_count from pg_policies where schemaname = 'public' and tablename = 'public_changes'
     and policyname = 'public select visible public_changes' and qual like '%hidden%';
  if v_count <> 1 then raise exception 'test-0023: the public policy does not exclude hidden entries'; end if;
  select count(*) into v_count from pg_constraint where conrelid = 'public.public_changes'::regclass and contype = 'f';
  if v_count <> 0 then raise exception 'test-0023: public_changes has a foreign key; a log row must never block a write'; end if;
  -- audit_log is untouched: still closed to the public.
  select count(*) into v_count from pg_policies where schemaname = 'public' and tablename = 'audit_log' and coalesce(qual, with_check) not like '%is_admin()%';
  if v_count <> 0 then raise exception 'test-0023: audit_log has a policy not gated on is_admin()'; end if;

  insert into sources (url, title, publisher) values ('https://example.test/test-0023-a', 'test-0023 a', 'test') returning id into v_source;
  insert into sources (url, title, publisher) values ('https://example.test/test-0023-b', 'test-0023 b', 'test') returning id into v_source2;

  -- 1. A new figure writes one 'added' entry with value, date, tier and source.
  insert into disclosed_metrics (company_id, metric, value, as_of, source_id, source_tier)
    values (v_company, 'test_0023_metric', 7000, date '2026-12-01', v_source, 'company_disclosed') returning id into v_metric;
  select count(*) into v_count from public_changes where record_id = v_metric;
  if v_count <> 1 then raise exception 'test-0023 (1): insert wrote % entries, expected 1', v_count; end if;
  select * into v_row from public_changes where record_id = v_metric;
  if v_row.kind <> 'added' or v_row.subject <> 'test_0023_metric' or v_row.field <> 'value' or v_row.new_value <> '7000' or v_row.old_value is not null
     or v_row.as_of <> date '2026-12-01' or v_row.source_id <> v_source or v_row.source_tier <> 'company_disclosed' or v_row.company_id <> v_company or v_row.hidden then
    raise exception 'test-0023 (1): the added entry is wrong: %', row_to_json(v_row);
  end if;

  -- 2. Same date, new number: a correction. New date, new number: an update.
  update disclosed_metrics set value = 7100.50 where id = v_metric;
  select * into v_row from public_changes where record_id = v_metric order by changed_at desc, id desc limit 1;
  select count(*) into v_count from public_changes where record_id = v_metric and kind = 'corrected' and old_value = '7000' and new_value = '7100.5';
  if v_count <> 1 then raise exception 'test-0023 (2): a same-date change is not one corrected entry with old and new values'; end if;
  update disclosed_metrics set value = 8000, as_of = date '2026-12-20', source_id = v_source2 where id = v_metric;
  select count(*) into v_count from public_changes where record_id = v_metric and kind = 'updated' and old_value = '7100.5' and new_value = '8000' and as_of = date '2026-12-20' and source_id = v_source2;
  if v_count <> 1 then raise exception 'test-0023 (2): a new-date change is not one updated entry carrying the new date and source'; end if;
  select count(*) into v_count from public_changes where record_id = v_metric;
  if v_count <> 3 then raise exception 'test-0023 (2): % entries after two value changes, expected 3 (a date or source that moved with the value must not add its own)', v_count; end if;

  -- 3. A note is not public change: nothing is written.
  update disclosed_metrics set notes = 'A floor: test-0023' where id = v_metric;
  select count(*) into v_count from public_changes where record_id = v_metric;
  if v_count <> 3 then raise exception 'test-0023 (3): a notes-only edit wrote an entry'; end if;
  -- A source swap alone is recorded, once.
  update disclosed_metrics set source_id = v_source where id = v_metric;
  select count(*) into v_count from public_changes where record_id = v_metric and field = 'source_id' and kind = 'corrected' and new_value = v_source::text;
  if v_count <> 1 then raise exception 'test-0023 (3): a source-only change is not one corrected entry'; end if;

  -- 5. Deleting a watched row writes 'removed' with the last value.
  delete from disclosed_metrics where id = v_metric;
  select count(*) into v_count from public_changes where record_id = v_metric and kind = 'removed' and old_value = '8000' and new_value is null;
  if v_count <> 1 then raise exception 'test-0023 (5): a delete did not write one removed entry'; end if;

  -- Snapshots. A new reading logs one entry per figure it holds.
  -- Its own program, so the test does not depend on what staging holds.
  v_company2 := v_company;
  insert into operator_programs (slug, display_name, lead_company_id)
    values ('test-0023-program', 'Test 0023 program', v_company2) returning id into v_program;
  insert into competitor_snapshots (program_id, snapshot_date, vehicle_count, weekly_rides, disclosure_quality, source_id)
    values (v_program, date '2031-01-01', 100, 5000, 'company_disclosed', v_source) returning id into v_snap;
  select count(*) into v_count from public_changes where record_id = v_snap and kind = 'added';
  if v_count <> 2 then raise exception 'test-0023 (snapshot): insert wrote % added entries, expected 2 (one per figure present)', v_count; end if;
  select count(*) into v_count from public_changes where record_id = v_snap and subject = 'fleet_size' and field = 'vehicle_count' and new_value = '100'
     and program_id = v_program and company_id is not distinct from v_company2 and as_of = date '2031-01-01' and source_tier = 'company_disclosed';
  if v_count <> 1 then raise exception 'test-0023 (snapshot): the fleet entry is wrong'; end if;

  -- 5b. An in-place correction, as the admin editor makes: one 'corrected' entry.
  update competitor_snapshots set weekly_rides = 6000 where id = v_snap;
  select count(*) into v_count from public_changes where record_id = v_snap and subject = 'weekly_rides' and kind = 'corrected' and old_value = '5000' and new_value = '6000';
  if v_count <> 1 then raise exception 'test-0023 (5b): an in-place figure change is not one corrected entry'; end if;
  -- The source alone.
  update competitor_snapshots set source_id = v_source2 where id = v_snap;
  select count(*) into v_count from public_changes where record_id = v_snap and field = 'source_id' and new_value = v_source2::text;
  if v_count <> 1 then raise exception 'test-0023 (5b): a source-only change is not one entry'; end if;
  -- A column that is not watched.
  select count(*) into v_count from public_changes where record_id = v_snap;
  update competitor_snapshots set notes = 'test-0023', cumulative_rides = 1 where id = v_snap;
  if (select count(*) from public_changes where record_id = v_snap) <> v_count then raise exception 'test-0023 (5b): an unwatched column wrote an entry'; end if;
  -- A figure filled in later is 'added'; one blanked is 'removed'.
  update competitor_snapshots set cities_serving_public = 3, vehicle_count = null where id = v_snap;
  select count(*) into v_count from public_changes where record_id = v_snap
     and ((subject = 'cities_count' and kind = 'added' and new_value = '3') or (subject = 'fleet_size' and kind = 'removed' and old_value = '100'));
  if v_count <> 2 then raise exception 'test-0023 (5b): filling one figure and blanking another did not write added and removed'; end if;

  -- Cities: a status change is an update; a date fix alone is a correction.
  insert into cities (company_id, name, country, status, status_as_of, status_source_id, status_source_tier)
    values (v_company, 'Test-0023 City', 'US', 'announced', date '2026-11-01', v_source, 'company_disclosed') returning id into v_city;
  update cities set status = 'public', status_as_of = date '2026-12-01' where id = v_city;
  update cities set status_as_of = date '2026-12-02' where id = v_city;
  update cities set notes = 'test-0023' where id = v_city;
  select count(*) into v_count from public_changes where record_id = v_city;
  if v_count <> 3 then raise exception 'test-0023 (cities): % entries, expected 3 (added, status updated, date corrected; the note writes none)', v_count; end if;
  select count(*) into v_count from public_changes where record_id = v_city and subject = 'Test-0023 City' and field = 'status' and kind = 'updated' and old_value = 'announced' and new_value = 'public' and as_of = date '2026-12-01';
  if v_count <> 1 then raise exception 'test-0023 (cities): the status change entry is wrong'; end if;

  -- 6. Mentions: approved is public, anything else is not.
  insert into earnings_events (company_id, subject_company_id, fiscal_period, event_type, event_date)
    values (v_company, v_company, 'test-0023', '8-K', date '2026-12-01') returning id into v_event;
  insert into waymo_mentions (earnings_event_id, subject_company_id, quote_text, mention_type, confidence)
    values (v_event, v_company, 'test-0023 a quote long enough to keep', 'other', 'high') returning id into v_mention;
  select count(*) into v_count from public_changes where record_id = v_mention;
  if v_count <> 0 then raise exception 'test-0023 (6): a pending mention wrote an entry'; end if;
  update waymo_mentions set review_status = 'approved' where id = v_mention;
  select * into v_row from public_changes where record_id = v_mention;
  if v_row.kind <> 'added' or v_row.earnings_event_id <> v_event or v_row.company_id <> v_company or v_row.subject <> 'mention' then
    raise exception 'test-0023 (6): the approval entry is wrong: %', row_to_json(v_row);
  end if;
  -- No quote text anywhere in the log.
  select count(*) into v_count from public_changes where record_id = v_mention and (coalesce(old_value, '') like '%quote%' or coalesce(new_value, '') like '%quote%');
  if v_count <> 0 then raise exception 'test-0023 (6): quote text reached the log'; end if;
  -- An edit that leaves it approved writes nothing.
  update waymo_mentions set kyle_annotation = 'test-0023' where id = v_mention;
  select count(*) into v_count from public_changes where record_id = v_mention;
  if v_count <> 1 then raise exception 'test-0023 (6): an edit to an approved mention wrote an entry'; end if;
  update waymo_mentions set review_status = 'rejected' where id = v_mention;
  select count(*) into v_count from public_changes where record_id = v_mention and kind = 'removed';
  if v_count <> 1 then raise exception 'test-0023 (6): withdrawing an approved mention did not write removed'; end if;

  -- A log row must never block the write it describes: delete the things it points at.
  delete from waymo_mentions where id = v_mention;
  delete from earnings_events where id = v_event;
  delete from cities where id = v_city;
  delete from competitor_snapshots where id = v_snap;
  delete from operator_programs where id = v_program;
  delete from sources where id in (v_source, v_source2);
  select count(*) into v_count from public_changes where record_id in (v_city, v_snap) and kind = 'removed';
  if v_count < 2 then raise exception 'test-0023: deleting a city and a snapshot did not log removals'; end if;

  -- 4. What the public can do, exercised as the anon role and not read from
  -- the catalog: a policy written the wrong way round (using (hidden)) would
  -- pass a check that only looks for the word.
  insert into public_changes (table_name, record_id, subject, field, new_value, kind)
    values ('cities', gen_random_uuid(), 'test-0023 visible', 'status', 'public', 'added') returning id into v_visible;
  insert into public_changes (table_name, record_id, subject, field, new_value, kind, hidden)
    values ('cities', gen_random_uuid(), 'test-0023 hidden', 'status', 'public', 'added', true) returning id into v_hidden;

  set local role anon;
  select count(*) into v_count from public_changes where id = v_visible;
  if v_count <> 1 then raise exception 'test-0023 (4): anon cannot read a visible entry'; end if;
  select count(*) into v_count from public_changes where id = v_hidden;
  if v_count <> 0 then raise exception 'test-0023 (4): anon can read a hidden entry'; end if;
  select count(*) into v_count from public_changes where subject like 'test-0023 %';
  if v_count <> 1 then raise exception 'test-0023 (4): anon sees % of the two fixture entries, expected exactly the visible one', v_count; end if;
  begin
    insert into public_changes (table_name, record_id, subject, field, kind)
      values ('cities', gen_random_uuid(), 'test-0023 forged', 'status', 'added');
    raise exception 'test-0023 (4): anon inserted a changelog entry';
  exception when insufficient_privilege then
    null; -- refused by RLS, as it must be
  end;
  update public_changes set hidden = false where id = v_hidden;
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'test-0023 (4): anon unhid an entry'; end if;
  update public_changes set hidden = true where id = v_visible;
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'test-0023 (4): anon hid an entry'; end if;
  delete from public_changes where id = v_visible;
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'test-0023 (4): anon deleted an entry'; end if;
  -- audit_log holds rows by now (this test has written dozens) and anon sees none.
  select count(*) into v_count from audit_log;
  if v_count <> 0 then raise exception 'test-0023 (4): anon can read % row(s) of audit_log', v_count; end if;
  reset role;

  -- Back as the owner: both fixtures are as they were, and audit_log is not empty.
  select count(*) into v_count from public_changes where (id = v_visible and not hidden) or (id = v_hidden and hidden);
  if v_count <> 2 then raise exception 'test-0023 (4): a fixture entry was changed by anon'; end if;
  select count(*) into v_count from audit_log;
  if v_count = 0 then raise exception 'test-0023 (4): audit_log is empty, so "anon sees none" proved nothing'; end if;

  -- The existing audit trigger still fires beside the new one.
  select count(*) into v_audit from audit_log where record_id = v_metric;
  if v_audit < 3 then raise exception 'test-0023: audit_log has % rows for the test metric; the audit trigger stopped firing', v_audit; end if;

  raise notice 'test-0023: all checks passed';
end $$;

rollback;
