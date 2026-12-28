-- 0024_subscribers.sql
-- Lane 41 (plans/lane-41-subscribe.md), the schema half.
--
-- Two tables for the subscribe box. Nothing reads or writes them yet; the
-- form is a later pull request and stays switched off until the owner's
-- sending domain is verified.
--
-- subscribers is the first table on this site that holds personal data (an
-- email address). It is closed: row level security is on and there is NO
-- policy of any kind, so neither the public nor a signed-in user can read,
-- insert, change or delete a row through the API. Every read and write goes
-- through server code holding the service role.
--
-- What this does to existing data: nothing. It adds two tables. No existing
-- table, column, row, policy or trigger is touched.
--
-- Safe to run twice.

create table if not exists subscribers (
  id                   uuid primary key default gen_random_uuid(),
  -- Stored lowercased and trimmed, so one person is one row however they
  -- typed it. The check makes that a rule of the table, not of the caller.
  email                text not null check (email = lower(btrim(email)) and email like '%_@_%._%' and length(email) <= 254),
  status               text not null default 'pending' check (status in ('pending', 'confirmed', 'unsubscribed')),
  -- Random, single purpose. The confirm token proves the address was read;
  -- the unsubscribe token works without a login, from any email ever sent.
  confirm_token        uuid not null default gen_random_uuid(),
  unsubscribe_token    uuid not null default gen_random_uuid(),
  -- The page the form was on. No query string is stored.
  source_path          text check (source_path is null or (source_path like '/%' and length(source_path) <= 200)),
  created_at           timestamptz not null default now(),
  -- When a confirmation was last sent, so the same address is not mailed
  -- again inside a window.
  confirmation_sent_at timestamptz,
  confirmed_at         timestamptz,
  unsubscribed_at      timestamptz
);

comment on table subscribers is
  'Email subscribers (lane 41). Personal data. Closed: RLS on, no policies; service role only. Double opt-in: nothing is sent to a row that is not confirmed, other than the confirmation it asked for.';

create unique index if not exists subscribers_email_key on subscribers(email);
create unique index if not exists subscribers_confirm_token_key on subscribers(confirm_token);
create unique index if not exists subscribers_unsubscribe_token_key on subscribers(unsubscribe_token);
create index if not exists subscribers_status_idx on subscribers(status);

alter table subscribers enable row level security;
-- No policies, on purpose. See the header.

-- One row per attempt to subscribe, for the per-client rate limit. The
-- client is a salted hash of its address, never the address itself, and
-- rows are deleted once they are older than the window they serve.
create table if not exists subscribe_attempts (
  id          uuid primary key default gen_random_uuid(),
  client_hash text not null check (length(client_hash) between 16 and 128),
  created_at  timestamptz not null default now()
);

comment on table subscribe_attempts is
  'Rate-limit ledger for the subscribe form (lane 41). Holds a salted hash of the client address and a time; no email. Closed: RLS on, no policies; service role only. Rows are pruned after a day.';

create index if not exists subscribe_attempts_client_idx on subscribe_attempts(client_hash, created_at desc);

alter table subscribe_attempts enable row level security;
-- No policies, on purpose.
