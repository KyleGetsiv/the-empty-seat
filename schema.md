# schema.md

Per-table detail for The Empty Seat, split out of `architecture.md` on
2026-08-19 when that file hit its 500 line ceiling. Same rule applies
here: what a table means, the convention it encodes, and its gotchas.
Column lists are in `supabase/migrations/` and `lib/supabase/types.ts`,
and are not repeated. Cross-cutting schema notes (RLS model, audit and
updated_at triggers, migration history) stay in `architecture.md`.

Updated in the same commit as any module that changes a table.

---

#### companies
Reference table, 14 rows after 4.2. Alphabet is present as an SEC filer,
not an operator. `hq_country`, `ownership`, `status_summary` from 0010.

#### operator_programs, operator_program_roles (0010)
A program is the unit on the landscape page: the thing on the road. The
roles join is composite pk (program_id, company_id, role) over
'av_developer' | 'vehicle_platform' | 'fleet_operator' | 'network', with
no audit trigger (acceptable for a pure join). Single-company programs
hold all roles; Uber's premium program is Nuro + Lucid + Uber, and Uber
also holds 'network' on Waymo One, Apollo Go, Pony, WeRide, Avride, May
Mobility, Motional. 11 seeded (`scripts/seed-operator-programs.ts`).

#### competitor_snapshots (0010)
Point-in-time readings per program, unique (program_id, snapshot_date).
Every metric column is nullable by design: sparse disclosure is the norm,
not an edge case. `supervision` ('driverless' | 'safety_operator' |
'mixed' | 'human_is_legal_driver') and `disclosure_quality`
('regulatory' | 'company_disclosed' | 'earnings_disclosed' |
'press_reported' | 'estimated') put principle 9 in the schema. 11 rows
seeded 3.2; Apollo Go and Pony Q2 rows (2026-08-18) added 2026-09-30, 13
rows. A refresh adds a row and never edits the earlier one, so the table is
the history.

#### sources
Every primary source behind a data point; scrapers and admins both
insert. `content_hash` dedupes scrapes, `storage_key` locates the raw
document in Storage.

#### cities
`human_driver` (0022, boolean, default false): a human driver is in every
car of this service in this city. Shown with a mark and not counted as a
driverless city. Set only from a sourced entry; the migration marks no row.
`status_source_tier` (0020, nullable): what kind of evidence the status
source is, one of the four tier values `disclosed_metrics.source_tier`
uses. A status is counted in a published figure only with a source, a date
and a tier.
`status_source_id` -> sources and `status_as_of` (0018, both nullable, no
backfill): where the current status comes from and when it held. A city
without both is not counted in any published figure. Deleting a source a
city relies on is refused by the foreign key.
One row per city per company. `status` (0009): 'announced', 'waitlist',
'employee' (driverless ops, employee riders only), 'public', 'paused'.
Waymo roster 18 rows as of 2026-09-30 (10 public, 5 waitlist, 0 employee,
3 announced with no launch_date, hidden from timeline and map). The 2.4
employee rows carried the employee-operations start as `launch_date`;
`scripts/update-city-roster-2026-09.ts` reset it to the first public-rider
date when they moved to 'waitlist', which is what the field means. `name` unique with
company_id (0004). `program_id` (0010) links competitor cities to
programs, 30 seeded 3.2; Waymo rows leave it null and Waymo pages filter
by company_id. `launch_date` is when a market began carrying public
riders, `public_access_date` when the waitlist dropped; the two are
equal only where a market opened without one. `service_area_geojson`
(0005) unused; `external_keys` (0006) per the convention below.

#### milestones
Dated events in Waymo's history; drafts (`is_published = false`) are
admin-only via RLS. `body` is markdown, `tags` is text[].

#### fleet_snapshots
Point-in-time vehicle counts; `city_id` null = company-wide.

#### ride_estimates
Ride volume per company/city; `city_id` null = company-wide (the CPUC
quarterly series). `rides_per_week` is normalized weekly.
`vehicle_miles_traveled` from 0007 (CPUC VMT ZEV); `program_id` and
`tier` ('deployment' | 'pilot') from 0011. Waymo's CPUC deployment
series is company_id waymo with city_id and program_id null; the pilot
series (Zoox; Nuro is configured but its Q2 2026 filing is Drivered and
non-template, so no row) sets program_id and tier 'pilot'. Pilot rows are
driverless trips only (fix(2.2) removed the fallback to Drivered data).

The mileage split (0025, lane 50): `trips_total` is the exact trip count
the weekly rate was cut from; `vmt_period_1` (waiting for a request),
`vmt_period_2` (driving to a pickup) and `vmt_period_3` (passenger on
board) are CPUC's three periods as defined in D.20-11-046 Appendix A;
`passengers_carried` and `passenger_miles` are the filing's TotalPassengersCarried
and TotalPMT. All six are nullable, null means not on file, and a check
refuses a negative. They are filled only for rows that come from a CPUC
month-level table. The scraper writes them from lane 50c on (`splitColumns`
in `lib/scrapers/cpuc.ts`): a figure is the quarter's only when all three
month rows have it, and a missing, blank or redacted cell leaves it null.
A row with `trips_total` null has not been read since the columns were
added; the scraper fetches that quarter again on its next run.

#### financial_periods
Disclosed or modeled financials by fiscal period; `is_disclosed`
separates filing-sourced from estimated.

#### disclosed_metrics
Point-in-time public disclosures (2.3), unique (company, metric, as_of).
Metric slugs 'weekly_rides', 'cumulative_trips', 'fleet_size',
'cities_count'; `attribution` 'company' | 'investor' | 'media' |
'analyst'. Seeded with Waymo's verified arc (8 weekly_rides including
Tiger Global 450K as 'investor', 4 cumulative_trips, 3 fleet_size), and
the target of metric promotion from the earnings review queue (4.1).

`source_tier` (0014): 'company_disclosed' | 'regulatory' |
'press_reported' | 'community_tracked', not null, NO default.
`attribution` says who said it; `source_tier` says how far to trust it,
in the scoreboard's vocabulary. `source_tier_for_attribution()` maps
'company' to 'company_disclosed' and 'investor', 'media', 'analyst' to
'press_reported' (not confirmed in a company or regulator document). A
before-insert-or-update trigger derives the tier when a writer omits it,
and on update re-derives it when `attribution` changes, the tier value
does not, and the old tier was the one its old attribution maps to (0015).
So writers that only know `attribution` stay correct, and a tier set on
purpose ('regulatory', 'community_tracked') survives a later attribution
change. Setting the tier explicitly is the only way a row gets those two.
One limit: a row trigger sees values, not which columns a statement named,
so a tier that was following attribution is re-derived even if the
statement repeats its old value while changing attribution; change the
tier first, in its own statement, to pin it.
There is no default because a default of 'company_disclosed' would label
a press figure as a company disclosure whenever a writer forgot the
column.

Regulator rows (lane 36). Metric `tx_authorized_vehicles` holds the Texas
DMV's count of vehicles a company has authorized under the state's
Automated Motor Vehicle Authorization Program: `scope` 'Texas',
`source_tier` 'regulatory' set explicitly, `stated_by` the regulator,
`attribution` left at its default because that column has no value for a
regulator. It is an authorization count, not vehicles in service and not a
fleet size; no reader may treat it as `fleet_size`. Written only by
`scripts/run-scraper-txdmv.ts`, one row per company per report date.
Its `sources` row holds the archived PDF (`storage_key` under `txdmv/` in
the `scraped-raw` bucket, `content_hash` its SHA-256). For these rows
`scraped_at` is set only after every figure from the report is written:
it is the reader's "finished" mark, and a row without it is read again.

#### earnings_events, waymo_mentions (0012, module 4.1)
`event_type` (0019) also accepts `6-K` and `20-F`, the forms foreign filers
(Baidu, Pony.ai, WeRide) use for results and annual reports.
`earnings_events` is one row per source document: `company_id` is the
filer (Alphabet), `subject_company_id` the subject (Waymo).
`accession_number` unique for SEC dedupe; `processing_status` 'pending' |
'extracted' | 'reviewed' | 'failed'; extraction usage columns and
`mentions_dropped` from 0013. `waymo_mentions` is one row per quote:
`mention_type` (11 values), `extracted_metric` jsonb, `review_status`
'pending' | 'approved' | 'rejected', `page_or_timestamp` holding the
extraction passage id (resolvable in the source viewer), and
`disclosed_metric_id` set when approval promotes a metric. RLS: anon
sees events and APPROVED mentions only. The v1 extracted_metrics table
is dropped; disclosed_metrics is the metrics store.

`waymo_mentions.subject_company_id` (0014): who the quote is about.
`earnings_events.company_id` is who spoke, `earnings_events
.subject_company_id` is the document's main subject, and this column is
the subject of one quote, so an Uber call can carry mentions about six
operators. The table name is historical: it holds mentions about any
operator and was not renamed, because a rename touches the review queue,
the public pages, promotion and extraction at once. Nullable for now;
existing rows were backfilled from their event. Treat null as "the event's
subject".

Two gotchas the public pages depend on (4.6a). First, anon sees EVERY
`earnings_events` row, `pending` and `failed` included, and only the
mentions are filtered; a public surface must therefore read
`processing_status` before saying anything about what a document
contains. `extraction_chunks = 0` is the separate, stronger fact that
the document holds no Waymo or Other Bets passage at all. Second,
`(company_id, fiscal_period, event_type)` is the public permalink
identity but carries no unique constraint: it holds for Alphabet, which
files one 8-K and one periodic report per quarter, and would break on an
amended filing or a second item-2.02 8-K. Add the constraint only
alongside a decision about what an amendment should do to an existing
permalink.

#### proposed_changes (0014)
Where a model-drafted change waits until the publish gate or the owner
clears it. `target_table` is a whitelist (disclosed_metrics,
waymo_mentions, cities, milestones, competitor_snapshots); `operation`
'insert' | 'update', and an update must name its `target_id` (check
constraint); `payload` jsonb holds the proposed column values;
`source_id` is required, so nothing can be proposed without a source.
`gate_decision` ('publish' | 'inbox' | 'noop') and `gate_reasons` store
what `decidePublish()` returned, so the inbox can say why a row is
waiting. `status` 'pending' | 'approved' | 'rejected' | 'auto_applied';
`applied_record_id` points at the live row once applied. `model` and
`second_model` record the two readers. RLS: no anon policy at all; admin
select, insert, update; no delete policy, a rejected proposal is kept.
Audited. Nothing writes to it yet.

#### job_runs (0014)
One row per run of a scheduled job: `job`, `started_at`, `finished_at`,
`status`, `rows_fetched`, `rows_changed`, `detail`. `status` is 'running'
| 'ok' | 'empty' | 'failed', and 'empty' is deliberately not 'ok': a run
that finished cleanly and fetched nothing is the failure this project has
had twice (16 green no-op runs, May to August 2026). RLS: no anon policy;
admin select and insert; written with the service role from GitHub
Actions. No audit trigger, since the table is itself a log. Written by
every scheduled job since lane 5 (`lib/job-runs.ts`).

`public_source_checks()` (0026, lane 51) is the only public view of this
table: a security definer function that returns, per job, `job`,
`last_success_at` (when its newest 'ok' run finished) and `first_run_at`.
`anon` may call it. It returns no detail text, no counts and no failures,
and the table's policies are unchanged. `scripts/test-0026.sql` fails if it
ever returns another column.

#### public_changes (0023)
The public log behind `/changelog` (lane 40): one row per change a reader
would name. Written only by four trigger functions, each naming the
columns it copies, so nothing a trigger does not list can reach it.
`table_name` is one of disclosed_metrics, competitor_snapshots, cities,
waymo_mentions; `record_id` the row that changed; `subject` a metric slug,
a city's name or 'mention'; `field` the column that moved; `old_value` and
`new_value` as text; `as_of`, `source_id` and `source_tier` as stored on
the row after the change; `kind` 'added' | 'updated' | 'corrected' |
'removed'. A figure with a new value and a new date is 'updated'; a new
value on the same date is 'corrected', and the date and source ride along
on that entry. Snapshot entries use the disclosed_metrics slug for the
same measure as `subject`, and `source_tier` holds the snapshot's
`disclosure_quality` unmapped. A mention writes 'added' when it becomes
approved and 'removed' when it stops being approved; the quote text is
never copied. Gotchas: there are **no foreign keys** on purpose (a log row
must never block the delete it describes), so `company_id`, `program_id`,
`source_id` and `earnings_event_id` can point at rows that are gone, and
every read must join leniently. `hidden` lets the owner take an entry out
of public view without deleting it. RLS: anon reads rows where `hidden`
is false; admin reads all; no insert, update or delete policy, so the API
cannot write it. Not audited (it is a log). The table started empty on
the day 0023 was applied; earlier history is in `audit_log` only.

#### subscribers (0024)
Email subscribers for the dispatch (lane 41). **The first table that holds
personal data.** `email` is stored lowercased and trimmed, and a check
constraint enforces that, so one person is one row; unique. `status`
'pending' | 'confirmed' | 'unsubscribed'. `confirm_token` and
`unsubscribe_token` are separate random uuids: confirming proves the
address was read, unsubscribing works from any email without a login.
`source_path` is the page the form was on (a site path, no query string).
`confirmation_sent_at` limits how often one address is mailed. Double
opt-in: a row that is not 'confirmed' is never sent anything but the
confirmation it asked for. RLS: on, with **no policy of any kind**; anon
and signed-in users can do nothing through the API, and every read and
write is server code with the service role. `scripts/check-policies.sql`
fails if a policy is ever added. Not audited: `audit_log` stores whole
rows, and addresses do not belong in it.

#### subscribe_attempts (0024)
Rate-limit ledger for the subscribe form: a salted hash of the client
address (`client_hash`, never the address) and a time. No email. Rows
older than a day are pruned by the form's own action. RLS: on, no
policies, service role only.

#### site_content
Key/value store for admin-editable editorial copy, `key` is a text pk.
No audit trigger (text pk; see CLAUDE.md audit trigger limitation).

#### audit_log
Append-only, written by `audit_trigger_fn()`, admin-read only via RLS.
`record_id` is UUID, so the trigger fires only on UUID-pk tables.

### Functions

#### approve_proposed_metric(p_id, p_row, p_expected_updated_at) (0016, 0017)
Publishes a proposed figure and settles its proposal in one transaction;
called by the review inbox with the service role, which is the only role
that may execute it. Locks the `proposed_changes` row; refuses with
`proposal_not_found`, `proposal_not_pending`, `unsupported_table` (only
`disclosed_metrics` today), `unsupported_operation`, `target_changed`, `quote_missing` or
`quote_unverified` (0017: a proposal needs a quote and must not carry
the `quote_unverified` gate reason; the word-for-word check against the
stored source is the caller's, since SQL cannot read Storage).
`company_id` and `source_id` come from the proposal row, never from
`p_row`. An update applies only when the target belongs to the proposal's
company and its `updated_at` equals `p_expected_updated_at`. A duplicate
(company, metric, as_of) raises the table's own unique violation. Any
refusal rolls back everything. Gotcha: it trusts `p_row`'s shape; the
caller validates first (`lib/review/apply-plan.ts`), and the table's own
constraints are the backstop.

## vehicles and vehicle_facts (0027, lane 66)

`vehicles` holds the vehicles a ranked operator runs with riders
(`in_service`) or has announced (`announced`). Test fleets and retired
vehicles are not stored. The row holds words only: name, maker, base
vehicle, driver system, a summary, and where those words come from
(`source_id`, `as_of`, `source_tier`). The public reads a row only when it
is published and carries all three.

`vehicle_facts` holds every number about a vehicle, one row per fact per
vehicle (`unique (vehicle_id, fact)`): seats, cameras, lidars, radars,
battery, top speed, cost. `source_id`, `as_of` and `source_tier` are NOT
NULL, so a number cannot be stored without them. `fact` is a short name and
not a fixed list: the site's code lists the facts it shows, and a name it
does not know is stored and not shown.

Gotchas:

- `is_estimate` marks a third party's estimate (the owner's choice: one
  best estimate per vehicle where the company states no cost). The table
  refuses an estimate at company or regulator tier. An estimate is shown
  with the word "estimate" and its maker's name, never as disclosed.
- `image_path` is a file under `/vehicles/` in the site's own files, not a
  Storage object. The owner sends pictures in chat; an agent adds the file.
- Facts are deleted with their vehicle (`on delete cascade`).
- Neither table is in the changelog (`public_changes` lists four tables).

