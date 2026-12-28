-- scripts/check-policies.sql
-- Fails unless the tables that must be closed to the public have RLS on and
-- exactly the policies they are meant to have. Run by the CI database job:
--   psql "$STAGING_DB_URL" -v ON_ERROR_STOP=1 -f scripts/check-policies.sql
--
-- Why this exists: with RLS on and no policies, Postgres denies everything.
-- A test that only checks "anon is refused" therefore passes even when every
-- admin policy is missing. This reads the catalog and compares it to the
-- list below, so a dropped policy, an extra policy, or RLS switched off all
-- fail. Add a table here when it must not be readable by anon.

do $$
declare
  expected jsonb := '{
    "proposed_changes": ["admin insert proposed_changes:INSERT", "admin select proposed_changes:SELECT", "admin update proposed_changes:UPDATE"],
    "job_runs": ["admin insert job_runs:INSERT", "admin select job_runs:SELECT"],
    "subscribers": [],
    "subscribe_attempts": []
  }';
  tbl text;
  want text[];
  have text[];
  rls boolean;
  problems text[] := '{}';
  bad text;
begin
  for tbl in select jsonb_object_keys(expected) loop
    select c.relrowsecurity into rls
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = tbl;
    if rls is null then
      problems := problems || format('%s: table does not exist', tbl);
      continue;
    end if;
    if not rls then
      problems := problems || format('%s: row level security is OFF', tbl);
    end if;

    -- coalesce: a table expected to have no policies at all (subscribers,
    -- 0024) yields no rows here, and null would never equal the empty list.
    select coalesce(array_agg(x order by x), '{}') into want
      from jsonb_array_elements_text(expected -> tbl) as t(x);
    select coalesce(array_agg(policyname || ':' || cmd order by policyname || ':' || cmd), '{}') into have
      from pg_policies where schemaname = 'public' and tablename = tbl;

    if have is distinct from want then
      problems := problems || format('%s: policies are %s, expected %s', tbl, have, want);
    end if;

    -- Every policy on these tables must go through is_admin(). A policy with
    -- "using (true)" would open the table to anon.
    select string_agg(policyname, ', ') into bad
      from pg_policies
     where schemaname = 'public' and tablename = tbl
       and coalesce(qual, with_check) not like '%is_admin()%';
    if bad is not null then
      problems := problems || format('%s: policies not gated on is_admin(): %s', tbl, bad);
    end if;
  end loop;

  if array_length(problems, 1) > 0 then
    raise exception E'policy check failed:\n  %', array_to_string(problems, E'\n  ');
  end if;
  raise notice 'policy check passed for: %', (select string_agg(k, ', ') from jsonb_object_keys(expected) k);
end $$;
