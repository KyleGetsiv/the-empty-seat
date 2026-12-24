-- 0021_mention_auto_approved.sql
-- Lane 10, part 1 (plans/lane-10-auto-review.md).
--
-- From 2026-12-24 a verified quote is approved by rule, without the owner's
-- click. Nothing on a mention said how it came to be approved, so the weekly
-- page of what published on its own could not find them, and an undo could
-- not be told from an ordinary rejection.
--
-- Adds one nullable column. Set when a mention is approved by rule; left
-- empty when the owner approves by hand. No backfill: every mention approved
-- before this was approved by hand, and empty says exactly that. Nothing
-- existing is changed, narrowed or removed. RLS unchanged.
--
-- Safe to run twice.

alter table waymo_mentions
  add column if not exists auto_approved_at timestamptz;

comment on column waymo_mentions.auto_approved_at is
  'When this mention was approved by rule (a verified quote, lane 10). Null: approved by the owner, or not approved.';

create index if not exists waymo_mentions_auto_approved_at_idx
  on waymo_mentions(auto_approved_at) where auto_approved_at is not null;
