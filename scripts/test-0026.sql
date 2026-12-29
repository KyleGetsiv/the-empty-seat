-- scripts/test-0026.sql
-- Database-level acceptance tests for migration 0026
-- (plans/lane-51-freshness.md).
-- Run by the CI database job against staging:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/test-0026.sql
-- One transaction, rolled back: no test row is left behind.

begin;

do $$
declare
  v_count   int;
  v_definer boolean;
  v_config  text[];
  v_cols    text;
  v_ok      timestamptz;
  v_first   timestamptz;
  v_out     text;
begin
  -- The function exists, runs with its owner's rights, and has a fixed search path.
  select p.prosecdef, p.proconfig into v_definer, v_config
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'public_source_checks' and p.pronargs = 0;
  if v_definer is null then raise exception 'test-0026: public_source_checks() does not exist'; end if;
  if not v_definer then raise exception 'test-0026: the function is not security definer, so anon would read nothing'; end if;
  if v_config is null or not ('search_path=public' = any (v_config)) then
    raise exception 'test-0026: the function has no fixed search path (%)', v_config;
  end if;

  -- It returns exactly three columns, and none of them is a run's detail or a count.
  select string_agg(a, ',' order by ord) into v_cols
    from pg_proc p, unnest(p.proargnames) with ordinality as t(a, ord)
   where p.proname = 'public_source_checks' and p.pronamespace = 'public'::regnamespace;
  if v_cols is distinct from 'job,last_success_at,first_run_at' then
    raise exception 'test-0026: the function returns (%), expected (job,last_success_at,first_run_at)', v_cols;
  end if;

  -- anon and signed-in users may call it; nobody else was granted more.
  if not has_function_privilege('anon', 'public.public_source_checks()', 'execute') then raise exception 'test-0026: anon cannot call the function'; end if;
  if not has_function_privilege('authenticated', 'public.public_source_checks()', 'execute') then raise exception 'test-0026: authenticated cannot call the function'; end if;

  -- Three jobs: one with an ok run and later failures, one that never succeeded, one still running.
  insert into job_runs (job, started_at, finished_at, status, rows_fetched, rows_changed, detail) values
    ('test-0026-a', timestamptz '2001-01-01 10:00+00', timestamptz '2001-01-01 10:05+00', 'ok',     5, 1, 'SECRET-DETAIL first ok'),
    ('test-0026-a', timestamptz '2001-01-08 10:00+00', timestamptz '2001-01-08 10:07+00', 'ok',     9, 0, 'SECRET-DETAIL second ok'),
    ('test-0026-a', timestamptz '2001-01-15 10:00+00', timestamptz '2001-01-15 10:01+00', 'failed', 0, 0, 'SECRET-DETAIL HTTP 500 from host'),
    ('test-0026-a', timestamptz '2001-01-22 10:00+00', timestamptz '2001-01-22 10:01+00', 'empty',  0, 0, 'SECRET-DETAIL nothing fetched'),
    ('test-0026-b', timestamptz '2001-02-01 10:00+00', timestamptz '2001-02-01 10:01+00', 'failed', 0, 0, 'SECRET-DETAIL never worked'),
    ('test-0026-c', timestamptz '2001-03-01 10:00+00', null,                              'running', null, null, null);

  -- One row per job.
  select count(*) into v_count from public_source_checks() where job like 'test-0026-%';
  if v_count <> 3 then raise exception 'test-0026: expected 3 rows for 3 jobs, found %', v_count; end if;
  select count(*) into v_count from (select job from public_source_checks() group by job having count(*) > 1) d;
  if v_count <> 0 then raise exception 'test-0026: a job appears more than once'; end if;

  -- Only an ok run counts as a success: the newest ok, not the later failed or empty run.
  select last_success_at, first_run_at into v_ok, v_first from public_source_checks() where job = 'test-0026-a';
  if v_ok is distinct from timestamptz '2001-01-08 10:07+00' then raise exception 'test-0026: last success is %, expected the second ok run', v_ok; end if;
  if v_first is distinct from timestamptz '2001-01-01 10:00+00' then raise exception 'test-0026: first run is %', v_first; end if;

  -- A job that never succeeded, and one still running, have no success time. They are still listed.
  select count(*) into v_count from public_source_checks() where job in ('test-0026-b', 'test-0026-c') and last_success_at is null;
  if v_count <> 2 then raise exception 'test-0026: a job with no ok run must be listed with no success time'; end if;

  -- Nothing from a run's detail reaches the output.
  select string_agg(t::text, ' ') into v_out from public_source_checks() t;
  if v_out like '%SECRET-DETAIL%' or v_out like '%HTTP 500%' then raise exception 'test-0026: a run''s detail text is in the output'; end if;

  -- As anon: the function answers, the table itself still gives nothing, and it cannot be written.
  set local role anon;
  select count(*) into v_count from public_source_checks() where job like 'test-0026-%';
  if v_count <> 3 then raise exception 'test-0026: anon gets % rows from the function, expected 3', v_count; end if;
  begin
    select count(*) into v_count from job_runs;
    if v_count <> 0 then raise exception 'test-0026: anon can read % rows of job_runs directly', v_count; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into job_runs (job, started_at, status) values ('test-0026-anon', now(), 'ok');
    raise exception 'test-0026: anon inserted into job_runs';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- The table's own policies are the two it had.
  select count(*) into v_count from pg_policies where schemaname = 'public' and tablename = 'job_runs';
  if v_count <> 2 then raise exception 'test-0026: job_runs has % policies, expected 2', v_count; end if;
end $$;

rollback;
