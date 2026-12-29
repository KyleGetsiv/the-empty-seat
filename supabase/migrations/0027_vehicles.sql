-- 0027_vehicles.sql
-- Lane 66 (plans/lane-66-vehicles.md), the schema half.
--
-- Two tables for the vehicles section of the deep dives: the vehicles a
-- ranked operator runs with riders or has announced, and the numbered facts
-- about each (seats, sensors, battery, cost). Nothing reads or writes them
-- yet; the entry route and the section are later pull requests.
--
-- Why two tables. A vehicle's name, maker and status are words. Its seats,
-- sensor counts and cost are numbers, and on this site a number that can
-- reach a page needs a source, an as-of date and a tier of its own
-- (AGENTS.md, Data principles). So each number is its own row with its own
-- source, and a row that lacks one cannot be stored: source_id, as_of and
-- source_tier are NOT NULL on vehicle_facts.
--
-- A cost nobody at the company has stated can still be stored, as a third
-- party's estimate: is_estimate is true, stated_by names who made it, and the
-- tier says where it was published. One row per fact per vehicle (the
-- owner's choice of 2026-12-29: "one best estimate").
--
-- What this does to existing data: nothing. It adds two tables. No existing
-- table, column, row, policy or trigger is touched.
--
-- Safe to run twice.

create table if not exists vehicles (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references companies(id),
  program_id        uuid references operator_programs(id),
  -- Short name used in addresses and file names: 'ojai', 'jaguar-i-pace'.
  slug              text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  name              text not null check (length(btrim(name)) between 2 and 80),
  -- in_service: carries riders today. announced: stated by the company, not
  -- yet carrying riders. Test fleets and retired vehicles are not stored
  -- (the owner's choice of 2026-12-29).
  status            text not null check (status in ('in_service', 'announced')),
  -- Words, not numbers. Each is what the row's source says.
  maker             text check (maker is null or length(btrim(maker)) between 2 and 120),
  base_vehicle      text check (base_vehicle is null or length(btrim(base_vehicle)) between 2 and 120),
  driver_system     text check (driver_system is null or length(btrim(driver_system)) between 2 and 120),
  summary           text check (summary is null or length(summary) <= 600),
  -- Where the status and the words above come from. A row is public only
  -- with all three (see the policy below).
  source_id         uuid references sources(id),
  as_of             date,
  source_tier       text check (source_tier is null or source_tier in ('company_disclosed', 'regulatory', 'press_reported', 'community_tracked')),
  -- The picture: a file kept with the site's own files, and who made it.
  image_path        text check (image_path is null or image_path ~ '^/vehicles/[a-z0-9-]+\.(png|webp|jpg)$'),
  image_credit      text check (image_credit is null or length(image_credit) <= 200),
  sort_order        integer not null default 0,
  is_published      boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table vehicles is
  'Vehicles a ranked operator runs with riders or has announced (lane 66). Words only; every number about a vehicle is a row in vehicle_facts with its own source. Public rows need a source, a date and a tier.';

create unique index if not exists vehicles_company_slug_key on vehicles(company_id, slug);
create index if not exists vehicles_program_idx on vehicles(program_id);

create table if not exists vehicle_facts (
  id            uuid primary key default gen_random_uuid(),
  vehicle_id    uuid not null references vehicles(id) on delete cascade,
  -- What is counted: 'seats', 'cameras', 'lidars', 'radars', 'battery_kwh',
  -- 'top_speed_mph', 'cost_usd'. The site's code lists the facts it shows; a
  -- name it does not know is stored and not shown.
  fact          text not null check (fact ~ '^[a-z][a-z0-9_]{1,40}$'),
  value         numeric not null check (value >= 0),
  bound         text not null default 'exact' check (bound in ('exact', 'at_least', 'at_most', 'approximate')),
  -- True for a figure the company did not state: a third party's estimate.
  -- It is shown as an estimate with its maker's name, and never as disclosed.
  is_estimate   boolean not null default false,
  -- Who stated or estimated it, in words a reader is shown.
  stated_by     text not null check (length(btrim(stated_by)) between 2 and 160),
  as_of         date not null,
  source_id     uuid not null references sources(id),
  source_tier   text not null check (source_tier in ('company_disclosed', 'regulatory', 'press_reported', 'community_tracked')),
  -- The source's own words for the figure, checked against the page when
  -- the row is entered.
  quote_text    text check (quote_text is null or length(quote_text) <= 1000),
  note          text check (note is null or length(note) <= 600),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- A company's own statement is never stored as an estimate.
  check (not (is_estimate and source_tier in ('company_disclosed', 'regulatory')))
);

comment on table vehicle_facts is
  'One sourced number about one vehicle (lane 66): seats, sensor counts, battery, cost. One row per fact per vehicle. source_id, as_of and source_tier are required. is_estimate marks a third party''s estimate, never a company figure.';

create unique index if not exists vehicle_facts_vehicle_fact_key on vehicle_facts(vehicle_id, fact);

-- updated_at, as on every other table.
drop trigger if exists vehicles_updated_at on vehicles;
create trigger vehicles_updated_at
  before update on vehicles
  for each row execute function set_updated_at();

drop trigger if exists vehicle_facts_updated_at on vehicle_facts;
create trigger vehicle_facts_updated_at
  before update on vehicle_facts
  for each row execute function set_updated_at();

-- Row level security. The public reads a vehicle only when it is published
-- and carries a source, a date and a tier, and reads a fact only through
-- such a vehicle. Nobody but an admin writes; the entry route uses the
-- service role, which bypasses these policies.
alter table vehicles enable row level security;
alter table vehicle_facts enable row level security;

drop policy if exists "public select published vehicles" on vehicles;
create policy "public select published vehicles"
  on vehicles for select
  using (is_published = true and source_id is not null and as_of is not null and source_tier is not null);

drop policy if exists "admin select all vehicles" on vehicles;
create policy "admin select all vehicles" on vehicles for select using (is_admin());
drop policy if exists "admin insert vehicles" on vehicles;
create policy "admin insert vehicles" on vehicles for insert with check (is_admin());
drop policy if exists "admin update vehicles" on vehicles;
create policy "admin update vehicles" on vehicles for update using (is_admin());
drop policy if exists "admin delete vehicles" on vehicles;
create policy "admin delete vehicles" on vehicles for delete using (is_admin());

drop policy if exists "public select facts of published vehicles" on vehicle_facts;
create policy "public select facts of published vehicles"
  on vehicle_facts for select
  using (exists (
    select 1 from vehicles v
    where v.id = vehicle_facts.vehicle_id
      and v.is_published = true and v.source_id is not null and v.as_of is not null and v.source_tier is not null
  ));

drop policy if exists "admin select all vehicle_facts" on vehicle_facts;
create policy "admin select all vehicle_facts" on vehicle_facts for select using (is_admin());
drop policy if exists "admin insert vehicle_facts" on vehicle_facts;
create policy "admin insert vehicle_facts" on vehicle_facts for insert with check (is_admin());
drop policy if exists "admin update vehicle_facts" on vehicle_facts;
create policy "admin update vehicle_facts" on vehicle_facts for update using (is_admin());
drop policy if exists "admin delete vehicle_facts" on vehicle_facts;
create policy "admin delete vehicle_facts" on vehicle_facts for delete using (is_admin());
