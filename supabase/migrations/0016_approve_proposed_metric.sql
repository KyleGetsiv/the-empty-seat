-- 0016_approve_proposed_metric.sql
-- Plan: plans/schema-0016-approve-proposal.md
--
-- Publishes a proposed figure and settles its proposal in one transaction.
-- Adds one function. Changes no table, column, row or policy.
--
-- Why a function: the review inbox used to claim the proposal, write the
-- figure and record the link as three statements from the app. Interrupted
-- after the first, a proposal was left approved with nothing published and
-- gone from the inbox (Codex review, pull request 20). A function call is
-- one statement, so it is all or nothing.
--
-- company_id and source_id are taken from the proposal row here, never from
-- the caller, so an approval cannot move a figure to another company or
-- detach it from its source.

create or replace function approve_proposed_metric(
  p_id uuid,
  p_row jsonb,
  p_expected_updated_at timestamptz default null
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_proposal proposed_changes%rowtype;
  v_id uuid;
begin
  select * into v_proposal from proposed_changes where id = p_id for update;
  if not found then
    raise exception 'proposal_not_found' using errcode = 'P0001';
  end if;
  if v_proposal.status <> 'pending' then
    raise exception 'proposal_not_pending' using errcode = 'P0001';
  end if;
  if v_proposal.target_table <> 'disclosed_metrics' then
    raise exception 'unsupported_table' using errcode = 'P0001';
  end if;

  if v_proposal.operation = 'insert' then
    insert into disclosed_metrics
      (company_id, metric, value, as_of, scope, attribution, source_tier, source_id, stated_by, notes)
    values (
      v_proposal.company_id,
      p_row->>'metric',
      (p_row->>'value')::numeric,
      (p_row->>'as_of')::date,
      coalesce(nullif(p_row->>'scope', ''), 'worldwide'),
      p_row->>'attribution',
      p_row->>'source_tier',
      v_proposal.source_id,
      nullif(p_row->>'stated_by', ''),
      nullif(p_row->>'notes', '')
    )
    returning id into v_id;
  elsif v_proposal.operation = 'update' then
    if p_expected_updated_at is null then
      raise exception 'target_changed' using errcode = 'P0001';
    end if;
    update disclosed_metrics
       set metric      = p_row->>'metric',
           value       = (p_row->>'value')::numeric,
           as_of       = (p_row->>'as_of')::date,
           scope       = coalesce(nullif(p_row->>'scope', ''), 'worldwide'),
           attribution = p_row->>'attribution',
           source_tier = p_row->>'source_tier',
           source_id   = v_proposal.source_id,
           stated_by   = nullif(p_row->>'stated_by', ''),
           notes       = nullif(p_row->>'notes', '')
     where id = v_proposal.target_id
       and company_id = v_proposal.company_id
       and updated_at = p_expected_updated_at
    returning id into v_id;
    if v_id is null then
      -- Gone, another company's row, or changed since the caller read it.
      raise exception 'target_changed' using errcode = 'P0001';
    end if;
  else
    raise exception 'unsupported_operation' using errcode = 'P0001';
  end if;

  update proposed_changes
     set status = 'approved',
         reviewed_at = now(),
         payload = p_row,
         applied_record_id = v_id
   where id = p_id;

  return v_id;
end;
$$;

-- Service role only. Functions are executable by everyone by default.
revoke all on function approve_proposed_metric(uuid, jsonb, timestamptz) from public;
revoke all on function approve_proposed_metric(uuid, jsonb, timestamptz) from anon, authenticated;
grant execute on function approve_proposed_metric(uuid, jsonb, timestamptz) to service_role;
