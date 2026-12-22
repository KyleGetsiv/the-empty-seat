-- 0017_approve_requires_quote.sql
-- Plan: plans/schema-0016-approve-proposal.md
--
-- Replaces approve_proposed_metric (0016) so it refuses a proposal with no
-- quote, or one already flagged quote_unverified (Codex review, pull
-- request 21). A new file because 0016 was already applied to staging by
-- CI. Changes no table, column, row or policy. Grants carry over: create
-- or replace keeps a function's privileges.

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

  -- The evidence must be there. The database cannot read the stored source
  -- document, so the word-for-word check itself is the caller's job
  -- (lib/review/inbox.ts runs verifyQuote against the stored source before
  -- calling). What can be enforced here is: a quote exists, and whoever
  -- drafted the proposal did not already find it unverifiable.
  if v_proposal.quote_text is null or btrim(v_proposal.quote_text) = '' then
    raise exception 'quote_missing' using errcode = 'P0001';
  end if;
  if 'quote_unverified' = any(v_proposal.gate_reasons) then
    raise exception 'quote_unverified' using errcode = 'P0001';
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
