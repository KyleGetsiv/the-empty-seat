-- 0015_source_tier_follows_attribution.sql
-- Corrects the update rule of the trigger added in 0014. A new file, not an
-- edit: 0014 had already been applied to staging.
--
-- 0014 re-derived source_tier whenever attribution changed and the tier's
-- value did not. That overwrote a tier someone had set on purpose: a row at
-- attribution 'media', source_tier 'community_tracked', updated to
-- attribution 'company', silently became 'company_disclosed' (Codex review,
-- pull request 12).
--
-- New rule on update: re-derive only when the tier was following
-- attribution to begin with, that is, when the old tier equals what the old
-- attribution maps to. A tier that had been set to something else
-- ('regulatory', 'community_tracked', or 'press_reported' on a company
-- figure) is a deliberate choice and is left alone.
--
-- Known limit, inherent to a row trigger: it cannot see whether a statement
-- named source_tier, only the before and after values. So one case is still
-- re-derived: a row whose tier was following attribution, updated with a new
-- attribution and the same tier value written explicitly. To keep the old
-- tier there, change the tier and attribution in separate statements, tier
-- first.

create or replace function disclosed_metrics_set_source_tier()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.source_tier is null then
      new.source_tier := source_tier_for_attribution(new.attribution);
    end if;
  elsif new.attribution is distinct from old.attribution
        and new.source_tier is not distinct from old.source_tier
        and old.source_tier = source_tier_for_attribution(old.attribution) then
    new.source_tier := source_tier_for_attribution(new.attribution);
  end if;
  return new;
end;
$$;
