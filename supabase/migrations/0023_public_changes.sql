-- 0023_public_changes.sql
-- Lane 40 (plans/lane-40-changelog.md), the schema half.
--
-- A public record of what changed on the site: a figure added, corrected or
-- withdrawn, a city's status moved, an earnings quote approved. The page
-- that reads it (/changelog) is a later pull request; nothing reads this
-- table yet.
--
-- Why a new table and not a view over audit_log: audit_log holds whole rows
-- as JSON, including fields that were never public, and is admin-read only.
-- It stays that way. This table holds only the columns listed below, written
-- by triggers that name each column they copy, so a field nobody listed
-- cannot reach the public.
--
-- What this does to existing data: nothing. It adds one table, four trigger
-- functions and four triggers. No existing column, row, policy or trigger is
-- changed, narrowed or removed. The table starts empty; history before today
-- is not backfilled here.
--
-- The triggers cannot make a write to a watched table fail for a reason that
-- is not already true of that write: the log has no foreign keys (a deleted
-- company or source must not block its own deletion), and every value it
-- stores is copied or cast from the row being written.
--
-- Safe to run twice.

create table if not exists public_changes (
  id                uuid primary key default gen_random_uuid(),
  changed_at        timestamptz not null default now(),
  table_name        text not null check (table_name in ('disclosed_metrics', 'competitor_snapshots', 'cities', 'waymo_mentions')),
  record_id         uuid not null,
  -- Plain ids, no foreign keys: this is a log, and a log row outlives what
  -- it describes.
  company_id        uuid,
  program_id        uuid,
  earnings_event_id uuid,
  -- What changed: a metric slug, a city's name, or 'mention'.
  subject           text not null,
  -- Which column of the watched row moved.
  field             text not null,
  old_value         text,
  new_value         text,
  -- The date the figure or status describes, as stored on the row after the
  -- change (before it, for a removal).
  as_of             date,
  source_id         uuid,
  source_tier       text,
  kind              text not null check (kind in ('added', 'updated', 'corrected', 'removed')),
  -- The owner can hide an entry (a test row, a slip corrected within the
  -- minute) without deleting it.
  hidden            boolean not null default false
);

comment on table public_changes is
  'Public log of changes to published figures, city statuses and approved earnings mentions. Written only by triggers on the watched tables (lane 40). Holds no column that is not already public.';

create index if not exists public_changes_changed_at_idx on public_changes(changed_at desc);
create index if not exists public_changes_record_idx on public_changes(table_name, record_id);

alter table public_changes enable row level security;

-- Anyone may read entries that are not hidden. Nobody may write through the
-- API: there is no insert, update or delete policy, so with RLS on those are
-- refused for anon and for a signed-in user alike. Rows arrive only from the
-- triggers below, which run as the table's owner. The service role, which
-- bypasses RLS, is how the owner hides an entry.
drop policy if exists "public select visible public_changes" on public_changes;
create policy "public select visible public_changes"
  on public_changes for select using (not hidden);
drop policy if exists "admin select all public_changes" on public_changes;
create policy "admin select all public_changes"
  on public_changes for select using (is_admin());

-- A number as text without trailing zeros: 7000, not 7000.000.
create or replace function public_change_number(v numeric)
returns text language sql immutable as $$
  select case when v is null then null else trim_scale(v)::text end
$$;

-- ---------------------------------------------------------------------------
-- disclosed_metrics: value, as_of, source_id, source_tier. Not notes.
-- ---------------------------------------------------------------------------
create or replace function log_public_change_disclosed_metrics()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (TG_OP = 'INSERT') then
    insert into public_changes (table_name, record_id, company_id, subject, field, new_value, as_of, source_id, source_tier, kind)
    values ('disclosed_metrics', NEW.id, NEW.company_id, NEW.metric, 'value', public_change_number(NEW.value), NEW.as_of, NEW.source_id, NEW.source_tier, 'added');
    return NEW;
  elsif (TG_OP = 'DELETE') then
    insert into public_changes (table_name, record_id, company_id, subject, field, old_value, as_of, source_id, source_tier, kind)
    values ('disclosed_metrics', OLD.id, OLD.company_id, OLD.metric, 'value', public_change_number(OLD.value), OLD.as_of, OLD.source_id, OLD.source_tier, 'removed');
    return OLD;
  end if;

  if NEW.value is distinct from OLD.value then
    -- A new number for a new date is an update. A new number for the same
    -- date is a correction. The date and source ride along on this entry.
    insert into public_changes (table_name, record_id, company_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
    values ('disclosed_metrics', NEW.id, NEW.company_id, NEW.metric, 'value', public_change_number(OLD.value), public_change_number(NEW.value), NEW.as_of, NEW.source_id, NEW.source_tier,
            case when NEW.as_of is distinct from OLD.as_of then 'updated' else 'corrected' end);
    return NEW;
  end if;
  if NEW.as_of is distinct from OLD.as_of then
    insert into public_changes (table_name, record_id, company_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
    values ('disclosed_metrics', NEW.id, NEW.company_id, NEW.metric, 'as_of', OLD.as_of::text, NEW.as_of::text, NEW.as_of, NEW.source_id, NEW.source_tier, 'corrected');
  end if;
  if NEW.source_id is distinct from OLD.source_id then
    insert into public_changes (table_name, record_id, company_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
    values ('disclosed_metrics', NEW.id, NEW.company_id, NEW.metric, 'source_id', OLD.source_id::text, NEW.source_id::text, NEW.as_of, NEW.source_id, NEW.source_tier, 'corrected');
  end if;
  if NEW.source_tier is distinct from OLD.source_tier then
    insert into public_changes (table_name, record_id, company_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
    values ('disclosed_metrics', NEW.id, NEW.company_id, NEW.metric, 'source_tier', OLD.source_tier, NEW.source_tier, NEW.as_of, NEW.source_id, NEW.source_tier, 'corrected');
  end if;
  return NEW;
end;
$$;

drop trigger if exists public_changes_disclosed_metrics on disclosed_metrics;
create trigger public_changes_disclosed_metrics
  after insert or update or delete on disclosed_metrics
  for each row execute function log_public_change_disclosed_metrics();

-- ---------------------------------------------------------------------------
-- competitor_snapshots: the four scoreboard figures, the date and the source.
-- A new dated reading is an insert; the admin editor corrects a row in place,
-- and the scoreboard reads the corrected row, so an update is recorded too.
-- One entry per figure that moved. The subject is the disclosed_metrics slug
-- for the same measure, so the two tables read alike on the page.
-- ---------------------------------------------------------------------------
create or replace function log_public_change_competitor_snapshots()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r          record;
  v_program  uuid;
  v_company  uuid;
  v_logged   boolean := false;
  v_kind     text;
begin
  v_program := case when TG_OP = 'DELETE' then OLD.program_id else NEW.program_id end;
  select lead_company_id into v_company from operator_programs where id = v_program;

  for r in
    select * from (values
      ('fleet_size', 'vehicle_count',
        case when TG_OP = 'INSERT' then null else public_change_number(OLD.vehicle_count::numeric) end,
        case when TG_OP = 'DELETE' then null else public_change_number(NEW.vehicle_count::numeric) end),
      ('cities_count', 'cities_serving_public',
        case when TG_OP = 'INSERT' then null else public_change_number(OLD.cities_serving_public::numeric) end,
        case when TG_OP = 'DELETE' then null else public_change_number(NEW.cities_serving_public::numeric) end),
      ('autonomous_miles_cumulative', 'autonomous_miles_cumulative',
        case when TG_OP = 'INSERT' then null else public_change_number(OLD.autonomous_miles_cumulative::numeric) end,
        case when TG_OP = 'DELETE' then null else public_change_number(NEW.autonomous_miles_cumulative::numeric) end),
      ('weekly_rides', 'weekly_rides',
        case when TG_OP = 'INSERT' then null else public_change_number(OLD.weekly_rides::numeric) end,
        case when TG_OP = 'DELETE' then null else public_change_number(NEW.weekly_rides::numeric) end)
    ) as t(subject, field, old_v, new_v)
  loop
    if r.old_v is not distinct from r.new_v then continue; end if;
    v_kind := case
      when r.old_v is null then 'added'
      when r.new_v is null then 'removed'
      when TG_OP = 'UPDATE' and NEW.snapshot_date is distinct from OLD.snapshot_date then 'updated'
      else 'corrected'
    end;
    insert into public_changes (table_name, record_id, company_id, program_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
    values ('competitor_snapshots',
            case when TG_OP = 'DELETE' then OLD.id else NEW.id end,
            v_company, v_program, r.subject, r.field, r.old_v, r.new_v,
            case when TG_OP = 'DELETE' then OLD.snapshot_date else NEW.snapshot_date end,
            case when TG_OP = 'DELETE' then OLD.source_id else NEW.source_id end,
            case when TG_OP = 'DELETE' then OLD.disclosure_quality else NEW.disclosure_quality end,
            v_kind);
    v_logged := true;
  end loop;

  -- No figure moved, but the date or the source of the figures did.
  if TG_OP = 'UPDATE' and not v_logged then
    if NEW.snapshot_date is distinct from OLD.snapshot_date then
      insert into public_changes (table_name, record_id, company_id, program_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
      values ('competitor_snapshots', NEW.id, v_company, v_program, 'snapshot', 'snapshot_date', OLD.snapshot_date::text, NEW.snapshot_date::text, NEW.snapshot_date, NEW.source_id, NEW.disclosure_quality, 'corrected');
    end if;
    if NEW.source_id is distinct from OLD.source_id then
      insert into public_changes (table_name, record_id, company_id, program_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
      values ('competitor_snapshots', NEW.id, v_company, v_program, 'snapshot', 'source_id', OLD.source_id::text, NEW.source_id::text, NEW.snapshot_date, NEW.source_id, NEW.disclosure_quality, 'corrected');
    end if;
  end if;

  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end;
$$;

drop trigger if exists public_changes_competitor_snapshots on competitor_snapshots;
create trigger public_changes_competitor_snapshots
  after insert or update or delete on competitor_snapshots
  for each row execute function log_public_change_competitor_snapshots();

-- ---------------------------------------------------------------------------
-- cities: status, status_as_of, status_source_id.
-- ---------------------------------------------------------------------------
create or replace function log_public_change_cities()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (TG_OP = 'INSERT') then
    insert into public_changes (table_name, record_id, company_id, program_id, subject, field, new_value, as_of, source_id, source_tier, kind)
    values ('cities', NEW.id, NEW.company_id, NEW.program_id, NEW.name, 'status', NEW.status, NEW.status_as_of, NEW.status_source_id, NEW.status_source_tier, 'added');
    return NEW;
  elsif (TG_OP = 'DELETE') then
    insert into public_changes (table_name, record_id, company_id, program_id, subject, field, old_value, as_of, source_id, source_tier, kind)
    values ('cities', OLD.id, OLD.company_id, OLD.program_id, OLD.name, 'status', OLD.status, OLD.status_as_of, OLD.status_source_id, OLD.status_source_tier, 'removed');
    return OLD;
  end if;

  if NEW.status is distinct from OLD.status then
    insert into public_changes (table_name, record_id, company_id, program_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
    values ('cities', NEW.id, NEW.company_id, NEW.program_id, NEW.name, 'status', OLD.status, NEW.status, NEW.status_as_of, NEW.status_source_id, NEW.status_source_tier, 'updated');
    return NEW;
  end if;
  if NEW.status_as_of is distinct from OLD.status_as_of then
    insert into public_changes (table_name, record_id, company_id, program_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
    values ('cities', NEW.id, NEW.company_id, NEW.program_id, NEW.name, 'status_as_of', OLD.status_as_of::text, NEW.status_as_of::text, NEW.status_as_of, NEW.status_source_id, NEW.status_source_tier, 'corrected');
  end if;
  if NEW.status_source_id is distinct from OLD.status_source_id then
    insert into public_changes (table_name, record_id, company_id, program_id, subject, field, old_value, new_value, as_of, source_id, source_tier, kind)
    values ('cities', NEW.id, NEW.company_id, NEW.program_id, NEW.name, 'status_source_id', OLD.status_source_id::text, NEW.status_source_id::text, NEW.status_as_of, NEW.status_source_id, NEW.status_source_tier, 'corrected');
  end if;
  return NEW;
end;
$$;

drop trigger if exists public_changes_cities on cities;
create trigger public_changes_cities
  after insert or update or delete on cities
  for each row execute function log_public_change_cities();

-- ---------------------------------------------------------------------------
-- waymo_mentions: the moment a mention becomes public, and the moment it
-- stops being public. The table has no approval timestamp of its own; this
-- records it. The quote text is not copied: the page reads it from the
-- mention by id, where RLS already shows anon approved mentions only.
-- ---------------------------------------------------------------------------
create or replace function log_public_change_waymo_mentions()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_was boolean := TG_OP <> 'INSERT' and OLD.review_status = 'approved';
  v_is  boolean := TG_OP <> 'DELETE' and NEW.review_status = 'approved';
begin
  if v_is and not v_was then
    insert into public_changes (table_name, record_id, company_id, earnings_event_id, subject, field, new_value, kind)
    values ('waymo_mentions', NEW.id, NEW.subject_company_id, NEW.earnings_event_id, 'mention', 'review_status', 'approved', 'added');
  elsif v_was and not v_is then
    insert into public_changes (table_name, record_id, company_id, earnings_event_id, subject, field, old_value, kind)
    values ('waymo_mentions', OLD.id, OLD.subject_company_id, OLD.earnings_event_id, 'mention', 'review_status', 'approved', 'removed');
  end if;
  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end;
$$;

drop trigger if exists public_changes_waymo_mentions on waymo_mentions;
create trigger public_changes_waymo_mentions
  after insert or update or delete on waymo_mentions
  for each row execute function log_public_change_waymo_mentions();
