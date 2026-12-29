-- 0026_public_source_checks.sql
-- Lane 51 (plans/lane-51-freshness.md).
--
-- A public data-freshness page needs one fact per scheduled job: when it
-- last ran successfully. job_runs holds that, and job_runs is closed to the
-- public on purpose: its detail column carries error text and internal
-- messages. The table stays closed. This adds one function that returns,
-- per job, two timestamps and nothing else, and lets anyone call it.
--
-- What becomes public: the names of the scheduled jobs (they are the
-- workflow file names) and, for each, when its last run with status 'ok'
-- finished and when its first run on record started.
-- What does not: any run's detail, its row counts, its failures, or any
-- row of job_runs. The table's policies are not touched.
--
-- Security definer, so it reads the table with its owner's rights. The
-- search path is fixed so a caller cannot put another job_runs in front of
-- the real one. Stable: it writes nothing.
--
-- No existing data is changed. Safe to run twice.

create or replace function public_source_checks()
returns table (job text, last_success_at timestamptz, first_run_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select r.job,
         max(r.finished_at) filter (where r.status = 'ok') as last_success_at,
         min(r.started_at) as first_run_at
    from public.job_runs r
   group by r.job
   order by r.job
$$;

comment on function public_source_checks() is
  'Per scheduled job: when its last successful run finished and when its first run started. The only public view of job_runs (lane 51). Returns no detail text, counts or failures.';

revoke all on function public_source_checks() from public;
grant execute on function public_source_checks() to anon, authenticated, service_role;
