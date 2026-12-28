-- scripts/test-0024.sql
-- Database-level acceptance tests for migration 0024
-- (plans/lane-41-subscribe.md, the schema half).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0024.sql
-- One transaction, rolled back: no test address is left behind.

begin;

do $$
declare
  v_id    uuid;
  v_row   subscribers%rowtype;
  v_count int;
  tbl     text;
begin
  -- Both tables: RLS on, and no policy at all. A policy of any kind would
  -- be a way in through the API.
  foreach tbl in array array['subscribers', 'subscribe_attempts'] loop
    select count(*) into v_count from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = tbl and c.relrowsecurity;
    if v_count <> 1 then raise exception 'test-0024: % is missing or has RLS off', tbl; end if;
    select count(*) into v_count from pg_policies where schemaname = 'public' and tablename = tbl;
    if v_count <> 0 then raise exception 'test-0024: % has % policy(ies); it must have none', tbl, v_count; end if;
  end loop;

  -- A new row: pending, with two different random tokens, nothing sent or confirmed.
  insert into subscribers (email, source_path) values ('test-0024@example.test', '/data') returning id into v_id;
  select * into v_row from subscribers where id = v_id;
  if v_row.status <> 'pending' or v_row.confirm_token is null or v_row.unsubscribe_token is null or v_row.confirm_token = v_row.unsubscribe_token
     or v_row.confirmed_at is not null or v_row.unsubscribed_at is not null or v_row.confirmation_sent_at is not null then
    raise exception 'test-0024: a new subscriber row has the wrong defaults: %', row_to_json(v_row);
  end if;

  -- One person, one row: the same address again is refused.
  begin
    insert into subscribers (email) values ('test-0024@example.test');
    raise exception 'test-0024: a duplicate address was accepted';
  exception when unique_violation then null;
  end;

  -- The table itself refuses an address that is not lowercased and trimmed,
  -- and anything that is not shaped like an address.
  begin
    insert into subscribers (email) values ('Test-0024b@Example.test');
    raise exception 'test-0024: a mixed-case address was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into subscribers (email) values (' test-0024c@example.test');
    raise exception 'test-0024: an untrimmed address was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into subscribers (email) values ('not-an-address');
    raise exception 'test-0024: text that is not an address was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into subscribers (email, status) values ('test-0024d@example.test', 'active');
    raise exception 'test-0024: an unknown status was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into subscribers (email, source_path) values ('test-0024e@example.test', 'https://evil.test/x');
    raise exception 'test-0024: a source_path that is not a site path was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into subscribe_attempts (client_hash) values ('short');
    raise exception 'test-0024: a client_hash that is not a hash was accepted';
  exception when check_violation then null;
  end;
  insert into subscribe_attempts (client_hash) values (repeat('a', 64));

  -- What the public can do, exercised as the anon role on real rows: nothing.
  set local role anon;
  select count(*) into v_count from subscribers;
  if v_count <> 0 then raise exception 'test-0024: anon can read % subscriber row(s)', v_count; end if;
  select count(*) into v_count from subscribe_attempts;
  if v_count <> 0 then raise exception 'test-0024: anon can read % attempt row(s)', v_count; end if;
  begin
    insert into subscribers (email) values ('anon-0024@example.test');
    raise exception 'test-0024: anon inserted a subscriber';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into subscribe_attempts (client_hash) values (repeat('b', 64));
    raise exception 'test-0024: anon inserted an attempt';
  exception when insufficient_privilege then null;
  end;
  update subscribers set status = 'confirmed' where email = 'test-0024@example.test';
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'test-0024: anon confirmed a subscriber'; end if;
  delete from subscribers where email = 'test-0024@example.test';
  get diagnostics v_count = row_count;
  if v_count <> 0 then raise exception 'test-0024: anon deleted a subscriber'; end if;
  reset role;

  -- The same as a signed-in user who is not the service role.
  set local role authenticated;
  select count(*) into v_count from subscribers;
  if v_count <> 0 then raise exception 'test-0024: a signed-in user can read % subscriber row(s)', v_count; end if;
  begin
    insert into subscribers (email) values ('authed-0024@example.test');
    raise exception 'test-0024: a signed-in user inserted a subscriber';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Back as the owner: the row is there and unchanged, so "sees none" above was not an empty table.
  select count(*) into v_count from subscribers where email = 'test-0024@example.test' and status = 'pending';
  if v_count <> 1 then raise exception 'test-0024: the fixture row was changed or is gone'; end if;

  raise notice 'test-0024: all checks passed';
end $$;

rollback;
