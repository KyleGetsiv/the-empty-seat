-- 0014_multi_operator.sql
-- Schema lane for the December 2026 rebuild. Spec:
-- plans/schema-0014-multi-operator.md.
--
-- Additive only: no drop, rename, retype or delete. Four things:
--   1. waymo_mentions.subject_company_id: who a quote is about.
--   2. disclosed_metrics.source_tier: how far to trust a figure, kept in
--      step with attribution by a trigger.
--   3. proposed_changes: where model-drafted changes wait for the gate.
--   4. job_runs: a heartbeat for scheduled jobs.
--
-- No code reads or writes any of this yet.

-- ---------------------------------------------------------------------------
-- 1. waymo_mentions.subject_company_id
-- ---------------------------------------------------------------------------
-- earnings_events.company_id is who spoke (the filer). This column is who
-- the quote is about: an Uber call can carry mentions about six operators.
-- The table name is historical; it holds mentions about any operator.
-- Nullable here. A follow-up makes it not null once extraction writes it.

alter table waymo_mentions
  add column if not exists subject_company_id uuid references companies(id);

update waymo_mentions m
   set subject_company_id = e.subject_company_id
  from earnings_events e
 where e.id = m.earnings_event_id
   and m.subject_company_id is null;

create index if not exists waymo_mentions_subject_review_idx
  on waymo_mentions(subject_company_id, review_status);

-- ---------------------------------------------------------------------------
-- 2. disclosed_metrics.source_tier
-- ---------------------------------------------------------------------------
-- attribution records who said it; source_tier records how far to trust it,
-- in the scoreboard's vocabulary. One function holds the mapping so the
-- backfill and the trigger cannot disagree. An investor letter, an analyst
-- note and a press report are all "not confirmed in a company or regulator
-- document", which is what press_reported means.

create or replace function source_tier_for_attribution(p_attribution text)
returns text language sql immutable as $$
  select case p_attribution
    when 'company' then 'company_disclosed'
    else 'press_reported'
  end;
$$;

alter table disclosed_metrics
  add column if not exists source_tier text;

update disclosed_metrics
   set source_tier = source_tier_for_attribution(attribution)
 where source_tier is null;

-- No default, on purpose. A default of company_disclosed would silently
-- label a press or investor figure as a company disclosure whenever a writer
-- omitted the column, and the admin form and promotion both omit it today.
alter table disclosed_metrics
  alter column source_tier set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'disclosed_metrics_source_tier_check'
  ) then
    alter table disclosed_metrics
      add constraint disclosed_metrics_source_tier_check
      check (source_tier in ('company_disclosed', 'regulatory', 'press_reported', 'community_tracked'));
  end if;
end $$;

-- Keeps the tier honest while writers still set only attribution.
-- Insert: derive when the writer did not give one.
-- Update: re-derive when attribution changed and the tier was not changed in
-- the same statement. A writer that sets source_tier explicitly always wins,
-- which is how a regulator figure gets 'regulatory'.
create or replace function disclosed_metrics_set_source_tier()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.source_tier is null then
      new.source_tier := source_tier_for_attribution(new.attribution);
    end if;
  elsif new.attribution is distinct from old.attribution
        and new.source_tier is not distinct from old.source_tier then
    new.source_tier := source_tier_for_attribution(new.attribution);
  end if;
  return new;
end;
$$;

drop trigger if exists disclosed_metrics_source_tier on disclosed_metrics;
create trigger disclosed_metrics_source_tier
  before insert or update on disclosed_metrics
  for each row execute function disclosed_metrics_set_source_tier();

-- ---------------------------------------------------------------------------
-- 3. proposed_changes
-- ---------------------------------------------------------------------------
-- Model-drafted changes wait here until the publish gate or the owner
-- clears them. gate_decision and gate_reasons store what decidePublish
-- (lib/publish-gate.ts) returned, so the inbox can say why something waits.

create table if not exists proposed_changes (
  id                uuid primary key default gen_random_uuid(),
  target_table      text not null check (target_table in
                      ('disclosed_metrics', 'waymo_mentions', 'cities', 'milestones', 'competitor_snapshots')),
  operation         text not null check (operation in ('insert', 'update')),
  target_id         uuid,
  payload           jsonb not null,
  company_id        uuid not null references companies(id),
  source_id         uuid not null references sources(id),
  quote_text        text,
  origin            text not null,
  gate_decision     text check (gate_decision in ('publish', 'inbox', 'noop')),
  gate_reasons      text[] not null default '{}',
  status            text not null default 'pending' check (status in
                      ('pending', 'approved', 'rejected', 'auto_applied')),
  applied_record_id uuid,
  model             text,
  second_model      text,
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint proposed_changes_update_needs_target
    check (operation <> 'update' or target_id is not null)
);

create index if not exists proposed_changes_status_created_idx
  on proposed_changes(status, created_at);

drop trigger if exists proposed_changes_updated_at on proposed_changes;
create trigger proposed_changes_updated_at
  before update on proposed_changes
  for each row execute function set_updated_at();

drop trigger if exists audit_proposed_changes on proposed_changes;
create trigger audit_proposed_changes
  after insert or update or delete on proposed_changes
  for each row execute function audit_trigger_fn();

-- No anon access at all, and no delete policy: a rejected proposal is kept.
alter table proposed_changes enable row level security;

drop policy if exists "admin select proposed_changes" on proposed_changes;
create policy "admin select proposed_changes"
  on proposed_changes for select using (is_admin());
drop policy if exists "admin insert proposed_changes" on proposed_changes;
create policy "admin insert proposed_changes"
  on proposed_changes for insert with check (is_admin());
drop policy if exists "admin update proposed_changes" on proposed_changes;
create policy "admin update proposed_changes"
  on proposed_changes for update using (is_admin());

-- ---------------------------------------------------------------------------
-- 4. job_runs
-- ---------------------------------------------------------------------------
-- One row per run of a scheduled job. 'empty' is its own status: a run that
-- finished without error and fetched nothing is not 'ok'. (Reference: 16
-- green no-op runs, May to August 2026.) No audit trigger: this is a log.

create table if not exists job_runs (
  id           uuid primary key default gen_random_uuid(),
  job          text not null,
  started_at   timestamptz not null,
  finished_at  timestamptz,
  status       text not null check (status in ('running', 'ok', 'empty', 'failed')),
  rows_fetched int,
  rows_changed int,
  detail       text,
  created_at   timestamptz not null default now()
);

create index if not exists job_runs_job_started_idx
  on job_runs(job, started_at desc);

-- No anon access. Rows are written with the service role from GitHub Actions.
alter table job_runs enable row level security;

drop policy if exists "admin select job_runs" on job_runs;
create policy "admin select job_runs"
  on job_runs for select using (is_admin());
drop policy if exists "admin insert job_runs" on job_runs;
create policy "admin insert job_runs"
  on job_runs for insert with check (is_admin());
