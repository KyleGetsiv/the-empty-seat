# build-log.md

How each finished module got built, and why it looks the way it does. Split
out of `dev-plan.md` on 2026-09-20 (dev plan v3), when the plan had become
half specification and half build narrative.

Rules for this file:

- It is append-only history. Each module's entry is added in the same commit
  as the module work. Entries are never tidied for length: a reason cannot be
  re-derived from the repo, and losing one is how a fixed bug gets
  reintroduced by someone cleaning up for consistency.
- `dev-plan.md` says what gets built next. `architecture.md` says what exists
  and holds the debt ledger. This file says how it got that way. When they
  disagree about current state, `architecture.md` wins.
- Read the relevant entry before changing anything a finished module built.

Everything below the next rule, through the end of the v2 sections, is the v2
plan text for completed modules, VERBATIM: the original spec ("Do",
"Acceptance") followed by its "(Built ...)" notes. Module numbers are v2
numbers, which v3 keeps for Phases 2 through 4. Cross-references inside the
text to "Phase 5" (launch) and "5.1", "5.2", "5.4" mean v3 Phase 7 and
modules 7.1, 6.1 and 7.3 respectively.

New entries (v3 onward) go at the end, under "Entries from v3 onward".

---

## Phase 2: Re-entry and freshness

**Ships publicly**: yes (deploys to the live but unannounced site).

**Goal**: nothing on the site is stale or broken. The scraper pipeline is verified healthy. The database reflects August 2026 reality. This phase is deliberately unglamorous; it is the precondition for everything else.

### 2.1 Repo, pipeline, and database audit

**Background**: the August 2026 planning session could not reach the Supabase project or GitHub Actions history from its sandbox, so the actual state of the data pipeline is unknown. The scraper has theoretically been running weekly since May.

**Do**:
- Run the repo locally: `npm install`, `npm run build`, `npm run lint`. Note any dependency warnings; do not upgrade majors without surfacing.
- Check GitHub Actions history for `scrape-cpuc.yml`: has it run weekly since May? Any failures? Did failures reach Slack?
- Query the database and record: which CPUC quarters exist in `ride_estimates` (specifically, did Q1 2026 land after its ~May publication?), latest `milestones` entry, current `cities` rows and statuses, content of `latest_weekly_rides_disclosed`, row counts per table.
- Verify the Robotaxi Tracker JSON mirror (`/data/cpuc-waymo-deployment-YYYY.json`) still exists and serves 2026 data; the CPUC scraper depends on it. If the mirror is gone or stale, this becomes the first surfaced decision of the resumption (fallback: scrape CPUC's published spreadsheets directly; that is a bigger lift and needs its own module).
- Verify Supabase project health (not paused; magic link login still works locally), Slack webhook fires, Vercel deployment still builds from main.
- Write findings into a short dated section in `architecture.md` under Known gaps and debt, then propose the fix list for the rest of Phase 2 based on what is actually broken vs. the assumptions in this plan.

**Acceptance**: a written audit summary exists; the user has approved the adjusted Phase 2 scope. (Completed 2026-08-15; findings recorded in architecture.md. Modules 2.2, 2.3, and 2.6 reflect the audit results.)

### 2.2 CPUC scraper rebuild (direct) and catch-up

**Background, from the 2026-08-15 audit**: Robotaxi Tracker's JSON mirror is gone; its `/data/*.json` paths now serve the site homepage. The scraper treated the resulting 404s as routine skips, so all 16 GitHub Actions runs since May reported success while ingesting nothing. The database holds Q1-Q4 2025 only; Q1 2026 (published by CPUC in May) never landed. Decision made 2026-08-15: keep the CPUC series and rebuild the scraper against CPUC's own published files.

**Do**:
- Investigate what CPUC actually publishes (file format, URL stability, per-quarter vs cumulative structure) and propose the parsing approach before writing code.
- Rewrite `lib/scrapers/cpuc.ts` to fetch from cpuc.ca.gov directly. Keep the existing upsert/restatement logic, source rows, and etiquette (robots.txt, `SCRAPER_USER_AGENT`, 2s delays). Store raw fetched files in Supabase Storage per the scraper rules.
- Fix the failure semantics that made the outage silent: once a quarter is more than ~6 weeks overdue relative to CPUC's publication calendar (May 1 / Aug 1 / Nov 1 / Feb 1 deadlines), a run that finds nothing new posts a Slack WARN, not a quiet success. Success messages include which quarters exist in the database.
- Wire `/api/cron/scraper-health` to do its actual job: it still says "no scrapers configured yet". It should report the age of the latest CPUC quarter and the last successful scrape run.
- Delete the stray `ride_estimates` row (period 2026-03-21 to 2026-03-27, rides_per_week 500000): it is a disclosed-metrics value mis-entered as a CPUC-style row, and it corrupts the quarterly chart (bogus 6.5M "Q1 2026" point) and the KeyStats cumulative tiles.
- Backfill Q1 2026 and, once published, Q2 2026 (due 2026-08-01, expected imminently).
- `QuarterlyTripsChart` renders multi-year data correctly (X-axis labels, QoQ across the year boundary) and its as-of footnote derives from data rather than hardcoded copy.

**Acceptance**: scraper runs green in GitHub Actions against the real CPUC source; Q1 2026 (and Q2 if available) in the database and on the chart; the stray row is gone; a simulated missing-quarter scenario produces a Slack WARN; health cron reports real scraper state.

### 2.3 National disclosed-metrics series

**Background**: decision made 2026-08-15. The site's headline quantitative story should be national/global, not CA-only. Waymo's disclosed worldwide weekly-rides arc (100K -> 250K -> 500K -> the stated 1M end-2026 target) becomes a first-class time series now, rather than waiting for the Phase 4 extraction pipeline. Phase 4 later feeds this table automatically; Waymo's own blog/newsroom is where most disclosures actually break, so a lightweight monitor for it is part of Phase 4's scope.

**Do**:
- New migration (show SQL before applying): `disclosed_metrics` table. Proposed shape: `id` uuid pk, `company_id` fk, `metric` text (e.g. 'weekly_rides', 'cumulative_trips', 'fleet_size', 'cities_count'), `value` numeric, `as_of` date, `scope` text default 'worldwide', `source_id` fk (required in practice), `stated_by` text nullable (e.g. 'Waymo blog', 'Alphabet Q1 2026 call'), `notes` text, `created_at`. UUID pk keeps the audit trigger compatible.
- Migrate the `latest_weekly_rides_disclosed` site_content row into the table; rewrite `lib/disclosed-metrics.ts` to query the table (latest row per metric) instead of parsing YAML-ish site_content text; retire the fragile text format and its fix-up scripts. ThesisHero and KeyStats keep their current prefer-disclosed behavior unchanged.
- Seed the weekly-rides disclosure arc by hand with source rows (the ~100K, 250K, 500K disclosures and dates; re-verify each against its primary source at entry).
- Build the headline national chart on the landing page: disclosed weekly rides over time (stepped line or dot-per-disclosure; disclosures are episodic, and the chart should be honest about that), with the 1M end-2026 target rendered as an annotation, not a data point. Editorial framing paragraph; the flat-500K observation belongs here if the user approves that copy.
- Admin CRUD for `disclosed_metrics` following the existing pattern.

**Acceptance**: migration reviewed and applied; table seeded with sourced arc; national chart renders on the landing page above the CA section; hero and KeyStats read from the new table; admin can add a future disclosure end to end.

### 2.4 Waymo city roster and status refresh

**Background**: the `cities` table has 11 rows with statuses as of ~April 2026. Reality as of August: see the briefing above. New cities exist in every status, and the current status enum ('announced' | 'waitlist' | 'public' | 'paused') has no value for "driverless operations, employee-only, public soon" (Las Vegas, Denver, San Diego, Tampa).

**Do**:
- Surface the status-modeling decision before any migration: either (a) add an 'employee' status value via migration, or (b) map employee-only cities to 'announced' with a note. Recommendation: (a); the distinction is analytically meaningful (driverless ops running vs. paper announcement) and the timeline UI can style it. User decides.
- Update all existing city rows to August 2026 statuses (Dallas open, Miami/Orlando open, Nashville public, Houston/San Antonio waitlist, etc.) with source rows for each change.
- Add new rows: the four employee-only cities, Sacramento, Detroit, Washington DC, and (decision to surface) whether to include the full announced list and international testing cities (Tokyo, London) or hold those for a milestone-only treatment. Recommendation: include announced cities sparingly (only where Waymo has named a timeframe or begun operations) so the map and timeline stay signal-dense.
- Update `service_area_sq_mi` where new figures are disclosed (CPUC's 2026-08-14 territory expansion is a source for CA).
- Verify the coverage map and city timeline render the updated roster well at the new city count (~15-18 rows; the accordion and map were designed at 11).

**Acceptance**: cities table matches verified August 2026 reality with sources; timeline and map render cleanly; status decision documented in `architecture.md`.

### 2.5 Milestones backfill

**Do**:
- Backfill milestones for May through August 2026, each with a source row and (optionally) a `kyle_annotation`. Candidates from the briefing: freeway suspension (May) and resumption (2026-07-29); sixth recall (June); Uber-Waymo Phoenix pilot ending (May/June); Austin/Atlanta exclusivity unwind announcement (2026-07-24); Dallas open access (2026-08-04); CPUC Sacramento/San Diego approval (2026-08-14); Las Vegas Raiders partnership (2026-08-13); the four-city employee-driverless announcement (2026-07-08). The $16B raise (2026-02-02) and the 500K milestone are already present from the earlier seed (verified in the 2026-08-15 audit).
- Editorial note for the thesis/hero copy: the flat-500K-across-disclosures observation (rides held steady while cities grew from 10 to 15) is exactly the kind of insight this site exists to surface. Draft a short thesis-section update for user review; do not publish without approval since it is an analytical claim.
- Add a `fleet_snapshots` row for the ~3,500-4,000 figure only if a citable primary source is found; the current sources conflict.

**Acceptance**: milestones feed reads as current through August 2026; no UNVERIFIED briefing item entered the database.

### 2.6 Debt paydown (announce-visible only)

**Do**, from the `architecture.md` debt list plus the 2026-08-15 audit findings, only the items a visitor or admin would hit:
- Fix the KeyStats year-scoping bug: the "Trips in 2025 (CA)" and "Miles driven 2025 (CA)" tiles sum every quarter in the table regardless of year. Scope the sums to the most recent complete calendar year and derive the label from data. Same fix for the QuarterlyTripsChart framing sentence ("completed X trips in California in 2025" currently sums all points).
- Remove hardcoded staleness-prone copy: "filed February 2026" (KeyStats tooltip and chart footnote), "2026 figures expected May 2026 onward". Derive from data or drop.
- Fix status badges: `CityLaunchTimeline` and the CoverageMap popup collapse 'waitlist' into "Announced". Render all statuses distinctly (matters more once the status model expands in 2.4).
- Fix the broken delete confirmation on `companies/[id]` (server-form `confirm()` bug); apply the same pattern check to all other delete forms.
- Add missing `revalidatePath` calls to fleet-snapshots, ride-estimates, and financial-periods mutations (they will matter once landscape and financials pages read those tables).
- Regenerate `lib/supabase/types.ts` properly for the migrations landed in 2.3/2.4 (and retire the manual patches).
- Magic-link login click-through retest against prod (deferred from 1.6).
- Explicitly deferred: `site_content` YAML textarea hardening, audit trigger generalization, city detail pages, `service_area_geojson` polygons.

**Acceptance**: listed fixes verified (delete confirm in a real browser per the working agreement); deferred list re-recorded in `architecture.md`.

### 2.7 CLAUDE.md and architecture.md revision

**Do**:
- Propose a `CLAUDE.md` edit set for user approval: amend the "multi-company data, Waymo-only frontend" architecture principle to the v2 principle 7 wording; add a "Phase 2 status" section on completion; note the extraction-model decision as pending Phase 4; update the First session section to point at this plan.
- Update `architecture.md` per the standard maintenance block (this phase touched schema, data, and components).

**Acceptance**: user approved the CLAUDE.md diff; both files committed with the module work.

---

## Phase 3: Competitive landscape

**Ships publicly**: yes (deployed; announcement still held for Phase 5).

**Goal**: `/landscape` becomes the best sourced, most honest single page on the internet about who is actually operating robotaxis, at what scale, with what disclosure quality. This is the phase that makes the site match its "AV deployment tracking" ambition.

### 3.1 Operator data model

**Do**:
- Show migration SQL before applying (working agreement). Proposed additions:

```
competitor_snapshots
  id uuid pk
  company_id uuid fk -> companies
  snapshot_date date
  cities_served int                    nullable
  vehicle_count int                    nullable
  weekly_rides int                     nullable
  cumulative_rides numeric             nullable
  autonomous_miles_cumulative numeric  nullable
  funding_total_usd numeric            nullable
  implied_valuation_usd numeric        nullable
  supervision text                     'driverless' | 'safety_operator' | 'mixed' | 'safety_driver_legal_driver'
  disclosure_quality text              'regulatory' | 'company_disclosed' | 'earnings_disclosed' | 'press_reported' | 'estimated'
  source_id uuid fk -> sources         required in practice; enforce in admin UI
  notes text
  created_at
```

- Every column nullable by design (principle 7: sparse data is normal). `disclosure_quality` implements principle 9 at the schema level.
- **Operator roles (added 2026-08-15 for Nuro/Lucid/Uber).** A "deployment" is not always one company. Nuro (driver), Lucid (vehicle), and Uber (fleet owner and network) jointly form one operator; Waymo rides in Austin run on Uber's network; Apollo Go rides in Dubai run on Uber's app. Model this with an `operator_programs` table (one row per deployment program, e.g. 'Uber premium robotaxi', 'Waymo One', 'Zoox') and an `operator_program_roles` join (program_id, company_id, role in 'av_developer' | 'vehicle_platform' | 'fleet_operator' | 'network'). `competitor_snapshots` and competitor `cities` rows key on the program, not the company, so the landscape table has one row per thing-on-the-road. Single-company programs (Waymo, Zoox, Tesla, Apollo Go) simply hold all roles. Show the SQL for approval; this supersedes the company-only shape above.
- Extend `companies` with `hq_country text`, `ownership text` (e.g., 'Amazon subsidiary', 'Nasdaq: PONY'), `status_summary text` (one editorial sentence, admin-maintained). Add company rows: Nuro, Lucid, Uber, Avride, May Mobility, Motional, Didi (decision 2026-08-15: include the minor operators; rows are cheap and the table filters).
- The `cities` table already supports non-Waymo rows via `company_id`; add a nullable `program_id` for the same reason. Enter competitor cities (Zoox Las Vegas/SF/Austin, Tesla's seven metros, Nuro/Lucid/Uber Bay Area and Houston, Apollo Go Dubai, WeRide Abu Dhabi/Dubai, Pony Zagreb, etc.) with correct statuses; the Waymo-only queries on existing pages already filter by company and are unaffected (verify).
- Admin CRUD for programs, roles, and `competitor_snapshots` following the existing admin page pattern.

**Acceptance**: migration reviewed and applied; admin can enter a full competitor snapshot with source; existing Waymo pages unaffected (verified in browser).

### 3.2 Sourced data entry

**Do**:
- Enter initial snapshots for Waymo, Zoox, Tesla, Nuro/Lucid/Uber, Baidu Apollo Go, Pony.ai, WeRide, plus the minor US operators, using the State of the world briefing as the checklist but re-verifying each figure against its primary source at entry time. UNVERIFIED items stay out.
- Timing note: Baidu and Pony.ai report Q2 2026 earnings on 2026-08-18. Module 3.2 ran 2026-08-15 with Q1 2026 figures for both. **TODO after 2026-08-18: add a fresh snapshot row for `apollo-go` and `pony-ai` via /admin/snapshots (or extend the seed script) with Q2 numbers, and check whether the Wuhan outage and permit freeze dented Apollo Go's Q2 ride volume.**
- Every snapshot row carries `disclosure_quality` honestly: Tesla's "7 metros" is company_disclosed; its ~21-car unsupervised fleet is press_reported (derived from Tesla's own chart by analysts); Waymo CPUC trips are regulatory.

**Acceptance**: at least one complete, sourced snapshot per major operator; spot-check that every row's source URL resolves. (Done 2026-08-15: 11 snapshots, 30 competitor city rows via `scripts/seed-competitor-snapshots.ts`.)

### 3.3 Landscape page

**Do**:
- Build `/app/(public)/landscape/page.tsx` inside the existing `(public)` layout pattern. Structure, top to bottom:
  1. **Editorial opening** (site_content key `landscape_intro`, admin-editable): the state of the race in three paragraphs. Draft placeholder copy marked `// TODO: user to replace with final copy`.
  2. **The comparison table** (`components/sections/OperatorTable.tsx`): operators as rows (not columns; the operator count now exceeds the horizontal budget). Columns: operator, ownership, cities serving riders, supervision status, fleet, weekly or cumulative rides, latest disclosed valuation/funding, disclosure quality badge. Every cell an as-of date; empty cells render as "not disclosed" rather than blank (the emptiness is information).
  3. **Supervision-status framing module**: a visual strip separating "driverless, paid, public" (Waymo, Zoox Vegas, Apollo Go, Pony, WeRide in specific cities) from "supervised or legally-a-driver" (Tesla Bay Area, Riyadh operators, etc.). This is the page's core editorial argument rendered as UI.
  4. **US deployment map**: extend `CoverageMap` with a landscape variant showing multi-operator city markers (distinct marker style per operator, no service-area polygons for non-Waymo operators since areas are mostly undisclosed). Surface before building if this should instead be a separate lighter component; reuse is preferred but not at the cost of complicating the Waymo map.
  5. **China and international section**: prose plus a compact static table (the v1 5.4 module, upgraded with the now-substantial international expansion: Dubai, Abu Dhabi, Zagreb, Switzerland). Editorial framing: what Apollo Go's 350K weekly rides at ~$28K vehicle cost implies for the US cost curve.
  6. **Methodology footnote**: disclosure-quality taxonomy explained; links to CPUC, SEC, earnings sources; explicit statement of what the site refuses to guess.
- Add Landscape to the global nav (it exists in the v1 nav spec but verify it is present and points here).
- Tooltips and `<Term>` usage throughout; add glossary entries as needed (candidate terms: supervision levels, TCP permit, NHTSA exemption, Standing General Order).

**Acceptance**: page renders with real entered data; sparse cells degrade gracefully; mobile responsive; nav link live; browser-verified.

### 3.4 Disclosed-data comparison: Waymo vs. Zoox (and Nuro) via CPUC

**Background**: v1 planned a Waymo vs. Tesla disclosed-data comparison and told us to re-investigate at planning time. Investigated: Tesla still files no California AV data (TCP permit, not an AV deployment permit), so no honest disclosed-data comparison with Tesla exists. Zoox files in the CPUC Pilot Program, and Nuro joins it from Q2 2026 (Drivered Pilot permit 2026-05-08): same regulator, same cadence as the site's primary Waymo source. Confirmed in 2.2 that CPUC's pilot zips (`av-pilot-YYYYqQ.zip`) use the same CSV layout as the deployment zips, so the 2.2 parser applies.

**Do**:
- Extend `lib/scrapers/cpuc.ts` to also fetch the Pilot Program zip each quarter and ingest per-carrier monthly rollups for Zoox and Nuro (and Waymo's own pilot-tier data if present) into `ride_estimates` keyed by program, `confidence 'high'`, with a methodology note distinguishing pilot from deployment tiers.
- Build a modest comparison chart on the landscape page: Waymo deployment trips vs. Zoox pilot trips, CA only, log scale or dual annotation (the gap is orders of magnitude; the chart's honesty about that gap is the point).
- Tesla gets a prose treatment instead: a short sourced sidebar on why Tesla does not appear in disclosed-data comparisons (no CPUC AV filings; the CPUC "is the driver" statement). This is more credible than a mixed-confidence chart, and more interesting.

**Acceptance**: comparison renders from disclosed data only; Tesla sidebar sourced; methodology tooltip complete. (Built 2026-08-15: migration 0011, pilot ingestion with xlsx reader, CpucComparisonChart, regulatory section with Tesla sidebar. Zoox Q1 2026 pilot: 23,068 driverless trips, doubling month over month.)

### 3.5 Ship checkpoint

**Do**: deploy, verify all Phase 3 acceptance criteria, update `architecture.md` and `pre-launch.md`, notify user for review. No announcement.

(Done 2026-08-15: nav trimmed to routes that exist (Trajectory added, five unbuilt sections removed until they ship); pre-launch.md gains placeholder-copy sweep, snapshot freshness, and types regeneration items. Phase 3 is code-complete pending the user's local steps: push, `supabase db push` for 0010 and 0011, run the three seed scripts and the scraper (which now also backfills Zoox pilot quarters), regenerate types.)

---

## Phase 4: Financials and the extraction engine

**Ships publicly**: yes (deployed; announcement held for Phase 5).

**Goal**: the implied Waymo P&L (the artifact an investor screenshots for an IC memo) built on top of an automated earnings-extraction pipeline, so the financial picture refreshes itself each quarter instead of rotting between sessions. This merges v1 Phases 3 and 4 and reverses their order: pipeline first, P&L on top.

**Sequencing note**: v1 derived implied-P&L COGS from the unit economics assumptions table, which now ships post-announce (Phase 6). The v2 implied P&L therefore ships as v1: revenue build from disclosed rides and modeled fare, opex allocated from Other Bets, capex modeled, with gross-margin decomposition explicitly marked "arrives with the unit economics module." When Phase 6 ships, the P&L upgrades in place. This dependency is deliberate and documented in the P&L's methodology tooltip from day one.

### 4.1 Data model

As specified in v1 4.1 with two changes: `earnings_events.event_type` gains 'shareholder_letter', and the v1 `extracted_metrics` table is dropped in favor of the existing `disclosed_metrics` table (2.3): approving a metric-type mention in the review queue promotes it to a `disclosed_metrics` row with `attribution 'company'` and links back via `waymo_mentions.disclosed_metric_id`. Show full migration SQL before applying.

(Built 2026-08-15: migration 0012, types, `/admin/earnings` events list and `/admin/earnings/[id]` review queue with approve/reject/edit, bulk approve, and metric promotion for ride_count -> weekly_rides, city_count -> cities_count, fleet_size -> fleet_size. Model decision recorded in CLAUDE.md.)

### 4.2 SEC EDGAR scraper

As specified in v1 4.2 (`lib/scrapers/sec-edgar.ts`, daily GitHub Action, Alphabet CIK 0001652044, 10-K/10-Q/8-K detection by accession number, raw filings to Supabase Storage, `pending` status rows, SEC fair-use etiquette).

(Built 2026-08-15. Design notes from investigating the live API: 8-Ks are filtered to item 2.02 (earnings releases) since Alphabet files many governance 8-Ks; the EX-99.1 press-release exhibit is fetched alongside the primary doc because that is where the numbers live; 8-K fiscal period is the quarter before the release date. Verified at the primary source that Alphabet's Q2 2026 earnings release contains zero Waymo mentions (Other Bets revenue $382M, operating loss $1.8B), so the pipeline's honest output for that event is "0 mentions". Alphabet added as a companies row (filer). Daily action `scrape-edgar.yml`, 6 fixture tests.)

### 4.3 Earnings call transcript scraper

As specified in v1 4.3, with a pre-build check: verify Motley Fool transcripts remain accessible and robots.txt-permitted in August 2026; if not, surface alternatives (Seeking Alpha is generally paywalled; Alphabet's own IR site posts webcast transcripts/prepared remarks) before writing any scraper.

(Built 2026-08-15. Pre-build check passed: fool.com robots.txt permits `/earnings/call-transcripts/` and the Q1 2026 Alphabet transcript renders as plain HTML. Discovery reads Fool's monthly sitemaps (listed in robots.txt) for the two months after each quarter end and matches `/earnings/call-transcripts/YYYY/MM/DD/alphabet-{googl|goog}-qN-YYYY-earnings-call-transcript/`, skipping quarters already in `earnings_events`. (First version probed candidate dates directly; the first live run on 2026-08-15 tripped Fool's rate limiter with a 429 and blocked page, so that approach was replaced the same day. Also found on that run: pre-2025 transcripts use the classic layout with bold speaker header paragraphs, and some quarters are filed under the GOOG ticker; both handled.) Body parsing handles both layouts and groups paragraphs into speaker turns. Raw page plus turns.json to Storage; weekly action `scrape-transcripts.yml`; 9 parser tests. If Fool changes its URL pattern or moves transcripts behind a wall, the weekly run reports 0 found and the health check will surface the staleness.)

### 4.4 Extraction pipeline

As specified in v1 4.4 (chunking, structured extraction to the `waymo_mentions` schema, Zod validation, `extraction_version`, hourly cron), with two updates:
- Model: use the model chosen in the Phase 4 model decision (see Tech stack section above), not the hardcoded April 2026 string.
- Add per-event cost logging (tokens in/out) to the Slack success notification, so pipeline economics are visible from the first run.

(Built 2026-08-15: `lib/extraction/` (schema, text, extract, run), migration 0013 (per-event tokens, chunk count, dropped-quote count), `scripts/run-extraction.ts`, hourly action `extract-earnings.yml`, 9 offline tests with an injected fake model. Design notes: passages are labelled and pre-filtered to those mentioning Waymo or Other Bets plus one neighbour, so a filing with no Waymo text (Q2 2026 8-K) is marked extracted with 0 mentions and 0 model calls; the model returns quotes via forced tool use and every quote is verified verbatim (normalised for curly quotes and dashes) against the passage it cites before it is stored, unverifiable ones are counted and dropped; speaker names come from the transcript turn, not the model. Runs on GitHub Actions rather than Vercel Cron because Hobby crons are daily-only and a 10-K may need many model calls. Cost shown as an estimate from configurable per-token prices; the first real run is the calibration. Follow-up the same day after the first dry run: financial table rows are prefixed with the table caption, header rows, and section label so "Other Bets 450 411" reads as "[Segment results (in millions) Quarter Ended March 31, 2025 2026 | Revenues:] Other Bets 450 411"; quote minimum lowered to 10 characters so a table row can be quoted whole. First live results, Q1 2026 8-K and call: 6 and 5 mentions, 0 unverified, about $0.03 and $0.06; the 8-K repeats its segment table so identical metric/value/period mentions are now deduplicated within an event. Backfill of the other 31 events: 26 clean, about $1.30 total; the 5 failures were all-or-nothing validation on one malformed mention (stringified array, invented metric slug, sub-10-char quote), so validation is now per mention with shape repair (`coerceExtractionOutput`) and individual drops.)

### 4.5 Admin review queue

As specified in v1 4.5. Nothing extracted is public until approved; this is the existing `pending_review` etiquette applied to LLM output.

(Built 2026-08-15, scope agreed at the end of the 4.4 session: filters and a next-unreviewed jump on the events list, a mention status filter on the review page, a needs-a-number prompt, a link from each mention to the stored source at its cited passage, a per-event dropped-quotes log, and a reprocess button. No migration. Design notes: the drop log needed somewhere to live, because 4.4 stored only a count and discarded the quotes themselves. Extraction now writes `scraped-raw/extraction-logs/{event_id}/v{version}.json` holding each dropped quote with its reason ('invalid_schema' or 'unverified', which 4.4 conflated under one counter), chunk, and cited locator; Storage rather than a column keeps the module migration-free, and the log is written even when nothing was dropped, so a missing log means "extracted before 4.5" rather than "lost nothing". The 33 backfilled events therefore have counts but no quotes, the 5 on the Q3 2025 call among them; reprocessing produces a log, but the model is not deterministic and a re-run may drop a different set. The needs-a-number guard disables Approve on a metric-type mention with no value until a number is entered or "approve without promoting a number" is ticked, and bulk approve leaves those mentions pending rather than approving something that can never promote; bulk approve also promotes metrics now, which it previously skipped silently. Reprocess dispatches extract-earnings.yml through a new `event` input rather than calling the model inside a Vercel function, which a multi-chunk 10-K would outrun: it needs GITHUB_DISPATCH_TOKEN and renders disabled without one. The stored-source viewer re-derives passages with the extraction parser, so ids match stored locators as long as text.ts does not change. architecture.md hit its 500-line ceiling during this module; the scraper and extraction bullets in Libraries were compressed to what exists, with the how-it-got-built detail left here.)

### 4.6 Public earnings section

As specified in v1 4.6 (`/earnings` timeline of events with approved mentions, metrics-evolution view, full-text search, per-event permalinks with OG images).

**Split into 4.6a and 4.6b** (agreed 2026-08-16): five deliverables is too large for one browser-verifiable commit.

- **4.6a**: `/earnings` timeline, per-event permalinks, extraction methodology copy, nav link, revalidation wiring.
- **4.6b**: metrics-evolution view, verbatim search, shared OG route.

Scope decisions taken at planning time:
- **Search is a client-side filter**, not a Postgres tsvector migration. The corpus is 33 events and 162 approved mentions, all of which fit in one ISR payload. Revisit past a few thousand mentions.
- **Permalinks derive their slug** from `fiscal_period` + `event_type` (`alphabet-q1-2026-earnings-call`) and resolve by lookup on those columns. No slug column, no migration. Assumes uniqueness per (period, type).
- **Events with zero approved mentions render as thin muted rows** ("no Waymo mentions") rather than being hidden. A quarter where Alphabet said nothing about Waymo is a finding, and showing them proves the pipeline is not cherry-picking. The Q2 2026 8-K is the honest example.
- **The metrics-evolution view must not redraw the homepage arc.** `NationalTrajectory` already plots `disclosed_metrics` weekly rides. The earnings view reads `waymo_mentions` instead, including mentions that never promoted: it answers "when was this said, by whom, in what words", not "how many rides".
- **Multi-source citation uses the existing `waymo_mentions.disclosed_metric_id` back-link**, queried from the mentions side. One `disclosed_metrics` row keeps one primary `source_id`; no join table, no migration.
- **The shared `/api/og` route is built in 4.6b**, not deferred to Phase 5.1. Permalinks are the shareable artifact, so 4.6 needs it and 5.1 extends it to the other five surfaces.

**Blocked by**: `fix(4.5)`. The 4.5 review pass promoted six `disclosed_metrics` rows, four of which were wrong (see that commit). 4.6a publishes those figures beside named-executive quotes, so it starts from corrected data.

(4.6a built 2026-08-20, commit `be4752a`. Slugs are generated for every event and compared rather than parsed, because company slugs, event types and periods all contain hyphens so no unique split exists; a collision 404s and logs instead of serving one of two documents. Silent events render with which silence applies, since anon sees every `earnings_events` row whatever its `processing_status` and the daily EDGAR action means an unreviewed filing usually exists: "nobody has looked yet" is not "Alphabet said nothing". Public reads moved to a new cookieless anon client, `lib/supabase/public.ts`, because `server.ts` reads cookies and an admin browsing the page would authenticate against RLS and see unapproved model output as published.

The one real defect, found in browser verification: table rows were rendering as quotations. `annotateTableRows` prefixes every table row with its caption and headers so the model can read a bare row of numbers, and `verifyQuote` matches that prefixed text, so `quote_text` correctly stores scaffolding Alphabet never wrote. Published as a quote it read "[Three Months Ended Six Months Ended | Revenues:] Other Bets 373 382 823 793" under a heading saying what Alphabet said. Fixed by classifying before rendering (`lib/earnings-table.ts`): prose is quoted, table rows are readings led by the figure already parsed into `extracted_metric`, with the row kept visible as an audit line. Stored quotes are never rewritten to read better, because a smoothed quote is indistinguishable from an invented one; the review queue keeps `quote_text` read-only for the same reason.)

(4.6b page work built 2026-08-20. **The metrics-evolution view was replaced during the build.** The plan assumed a corpus of figures; the corpus is 162 approved statements carrying 4 published figures, overwhelmingly strategy commentary. Four points is not an evolution, and `NationalTrajectory` already charts the disclosed arc with more points than this pipeline has produced. Built instead: a disclosure-posture matrix, mention register by fiscal quarter across all 162 mentions, answering how Alphabet's willingness to talk about Waymo changed rather than how fast Waymo grew. It satisfies the standing "must not redraw the homepage arc" constraint more cleanly than the original, because it is not about rides. Rendered as an accessible table rather than a chart: the counts are small enough that a stacked bar would be slivers, and an empty quarter has to read as empty rather than as a short bar.

The filter indexes presented text, never raw `quote_text`. Indexing the latter would let a phrase search match across the synthetic bracket-and-pipe boundary that `annotateTableRows` introduced, returning hits on strings no filing contains, on a feature whose promise is the word verbatim. `?q=` is read through `useSearchParams`, which forces a Suspense boundary on this ISR route; the fallback is the full unfiltered timeline rendered on the server, so the static HTML still carries the whole record.

The shared OG route completes 4.6b, built as `/api/og/[kind]/[id]`: it takes an id and derives every string from the database, because `/api/og?title=...` is one line shorter and hands anyone an endpoint for stamping arbitrary words onto the site's branding, which cannot be withdrawn once permalink URLs circulate. 5.1 extends it by adding a `kind`, not a caller.

Two things the route forced. Fonts are vendored as woff under `app/api/og/_fonts/` (53KB, latin subset): satori parses ttf, otf and woff but not woff2, and `next/font/google` never exposes a binary. Both faces were verified offline to produce distinct real glyph outlines rather than silently falling back, which is the failure that would otherwise only show up as an ugly card in someone else's feed. And `metadataBase` was missing from the root layout, so relative card URLs would have been dropped by every crawler; it now derives from `NEXT_PUBLIC_SITE_URL`, then Vercel's production host, then localhost.

Card headline selection lives in `lib/earnings-card.ts` rather than the route, so the rule that a table row never becomes a card quote is unit tested. A card travels into other people's feeds with no page around it, so the 4.6a mistake would have been worse there than it was on the page.)

### 4.7 Backfill

Run the backfill script for the last 8 quarters of Alphabet filings and calls (Q3 2024 through Q2 2026). This closes the UNVERIFIED item from the briefing (what was said about Waymo on the Q2 2026 call) and seeds the metrics-evolution view with the 100K -> 250K -> 500K weekly-rides disclosure arc.

(Run 2026-08-15, ahead of order, as the first live use of 4.4: 26 SEC filings (Q2 2023 through Q2 2026) and 7 Motley Fool transcripts (Q1 2024, Q2 2024, Q4 2024, Q2 2025 through Q1 2026) extracted, 33 events total, about $1.50 in model cost. Fool did not publish Alphabet transcripts for Q3 2024 or Q2 2026; the Q2 2026 call is available from Alphabet IR (abc.xyz) and is the remaining gap for the UNVERIFIED item. All mentions are pending review; the highest-value approvals are the metric mentions in the 8-Ks and calls, which promote to disclosed_metrics.)

### 4.12 Mention vocabulary and the cumulative_trips promotion path

**Background**: surfaced by the fix(4.5) spot-check on 2026-08-16. `mention_type` `ride_count` conflates two different claims: "now providing more than 400,000 rides every week" and "safely serving more than 4 million passenger trips" are both `ride_count`, and `METRIC_PROMOTION` maps that type to `weekly_rides`, forcing the weekly reading on both. That single ambiguity produced both bad rows fix(4.5) corrected: a full-year 2024 total filed as a cumulative figure, and a cumulative sentence left sourcing a weekly figure under Pichai's name.

Note that the model was right in both cases. `extracted_metric.metric` correctly read `cumulative_trips` on both quotes; only the promotion map overrode it.

**Do**:
- Key promotion off `extracted_metric.metric` rather than `mention_type`, with `mention_type` as the fallback when the model returned no slug.
- Give `cumulative_trips` a promotion path, and audit the other `disclosed_metrics` slugs for the same gap.
- Re-validate the 33 backfilled events against the new mapping and report, do not auto-correct: a promotion change touching already-reviewed human decisions needs a diff a human approves.

**Acceptance**: a cumulative quote promotes to `cumulative_trips` or promotes nothing, never to `weekly_rides`; the fix(4.5) regressions in `scripts/test-promotion.ts` still pass; the re-validation report is reviewed before anything is written.

**Sequencing**: this changes extraction behaviour on a corpus that only grows, so it should land before the next backfill rather than after.

(Built 2026-08-20. Promotion now resolves through `resolvePromotionSlug(extracted_metric.metric, mention_type)`: the model's reading of which quantity a quote describes wins, and `mention_type` is consulted only when the model named none. A slug that is valid but has no `disclosed_metrics` home (`revenue_usd`, `operating_loss_usd`, `capex_usd`, pending the Other Bets walk) promotes NOTHING rather than falling back, because falling back would file a revenue figure as weekly rides: the original bug in different clothing.

A worse defect than the background above describes was found while reading the approve path. It did not merely override the model at promotion time, it OVERWROTE the stored evidence: on a successful promotion it replaced `extracted_metric` wholesale with `{metric: METRIC_PROMOTION[mention_type], value, unit: null, period: <event fiscal period>}`, destroying the model's slug, unit and period. So for the four mentions that actually promoted, the record of the model having been right was deleted at the moment it was overruled. Approval now writes back only the reviewer's number and preserves the model's reading, which is treated as evidence on the same footing as `quote_text`.

That defect also shapes the re-validation deliverable. `scripts/audit-promotion-mapping.ts` is read-only and splits its output: mentions that never promoted still have an intact `extracted_metric`, so their old-vs-new diff is real; already-promoted mentions cannot be re-derived at all, because the column now holds the old mapping's own answer, and comparing it against the old mapping would report agreement and read as a clean bill of health. Those are listed for manual checking instead. Re-running extraction to recover the original readings was considered and rejected: the model is not deterministic, so it would produce a larger diff that could not be trusted, which is worse than a smaller one that can.

`CandidateRow` now carries `metric` and `decidePromotion` filters on it. The caller's query was previously the only thing keeping a `weekly_rides` row out of a `cumulative_trips` decision, which left the tested boundary unable to catch the exact class of mistake this module exists to fix. Found by a test that failed for the right reason.

The review queue shows the resolved target on every card ("publishes as cumulative trips", or "publishes no figure", noting when the model's slug differs from the type). Without it a reviewer picks `ride_count`, watches it file as cumulative trips, and has nothing on screen explaining why. Tests: `scripts/test-promotion-slug.ts` (9 new), `scripts/test-promotion.ts` (16, every fix(4.5) regression still passing).

The audit was run 2026-08-20 over all 162 mentions and found 2 changed, 4 unre-derivable, 156 unchanged. Reviewing it surfaced a latent bug that had nothing to do with slugs: every seeded `disclosed_metrics` row carries `scope 'US'` while promotion writes `'worldwide'`, so `isSameScope` could never match a seed. Promotion therefore always decided insert, collided on the unique (company_id, metric, as_of) index, and the upsert silently overwrote the seed's scope, stated_by, notes and source. It stayed hidden because the four promotions run to date all linked to rows the pipeline itself had created; the Q2 2024 mention is the first to land on a seeded row's date. `COMPANY_WIDE_SCOPES` now treats the two labels as equivalent, with an expiry noted for when Waymo carries riders outside the US. A row already dated to the promoting event also no longer gains a "Reaffirmed in..." note, which would have claimed on a public tooltip that a figure was given twice.

Acceptance met 2026-08-20. The Q2 2024 mention was approved after the fix deployed and linked to the seeded 2M row rather than inserting over it, confirmed by a duplicate check against `disclosed_metrics`: 18 rows, no duplicate (metric, value) pairs, scope labels `US` and `worldwide` both present as the alias set expects. The audit itself needed one correction found by running it: its "extracted_metric was overwritten" note fired on every promoted mention, including ones promoted after the fix whose reading is intact. They are now told apart by what the old overwrite would have written, since a stored slug differing from `METRIC_PROMOTION[mention_type]` cannot be its work.

Outstanding decisions from the audit: the Q2 2024 Pichai quote (2,000,000 cumulative trips) is correct and should now link to the seeded 2M row rather than overwrite it. The Q4 2024 Pichai quote (4,000,000) is a full-year 2024 total, not a running total: the full quote reads "made tremendous progress last year, safely serving more than 4 million passenger trips", and the seeded series holds 2,000,000 cumulative in July 2024 and 5,000,000 by December, so 4 million DURING 2024 is consistent with 5 million cumulative at year end. It is left approved and unpromoted, which publishes the quote and no figure. That is stable rather than deferred: bulk approve only touches pending rows, and reprocess only replaces pending rows.

The model was not wrong there. `METRIC_SLUGS` has no concept of a period total, only `cumulative_trips`, so it picked the nearest available slug. That makes an annual-total metric a schema gap rather than a nice-to-have, and it is the blocking item for that mention ever publishing its figure.)

---

## Retired spec: v2 4.11 (never built; re-homed as v3 5.4)

Kept verbatim because its background records the 2026-08-16 spot-check that
motivated it. The v3 version differs in one respect: roster membership is
auto-applied per the owner's 2026-09-20 decision, where this text had every
change wait for a human.

### 4.11 Waymo site roster scraper

**Background**: the failure mode observed in the May-August hiatus is staleness, and the city roster is the most visible thing that rots. Spot-checked 2026-08-16 against waymo.com: membership was exactly right (the 11 serving-rider cities matched the table's 9 public + 2 waitlist), but Nashville's `public_access_date` was wrong by two and a half months, and Los Angeles collapses a waitlist period into a single date.

**Constraint found while investigating**: waymo.com sorts cities into only two buckets, "Serving Riders In" and "Up Next". It cannot distinguish `public` from `waitlist`, and it cannot distinguish `employee` from `announced`: Las Vegas, Denver, San Diego and Tampa sit under "Up Next" beside Seattle and Tokyo. This scraper therefore maintains **membership, not status**. Status changes still need a human, sourced from the Waymo blog or the support pages (the Nashville open-to-everyone date came from `support.google.com/waymo`, not the marketing site).

**Do**:
- robots.txt pre-check first and surface the result before any parser is written, as 4.3 did for Motley Fool.
- Parse the location lists into the two buckets; match against `cities` by name, recording waymo.com's own key in `external_keys` per the existing convention.
- Report rather than write: a city entering "Serving Riders In" (arrival), a city disappearing (pause or withdrawal), a city entering "Up Next" (announcement). New cities insert with `status 'announced'` for a human to classify; existing rows are never re-statused automatically.
- A `sources` row per run.
- **Distinguish "no changes" from "matched nothing" in the health report.** A parser whose selectors have rotted matches zero cities and looks identical to a quiet week. That single failure mode is what would make this scraper worse than no scraper, and it is the acceptance criterion below.

**Acceptance**: a dry run against the live page reproduces the current 11-serving / 21-up-next split exactly; a deliberately broken selector reports an error rather than "no changes"; weekly GitHub Action; Slack notification on any bucket change.

---

## v2 decisions log (verbatim, as of the v3 rewrite)


Decided 2026-08-15 (Phase 4): extraction stays on the Anthropic API for now. Open-weight alternatives were reviewed via OpenRouter (DeepSeek V4 Flash at roughly 40x lower input cost, GLM 5.2 as the stronger fallback); the `ModelCaller` interface in `lib/extraction/extract.ts` is the seam for adding an OpenRouter caller and A/B-ing on the same event if cost or independence ever matters. At about $1.50 for the full backfill it does not yet.

Decided 2026-08-15: CPUC series stays, scraper rebuilt against cpuc.ca.gov directly (2.2). National disclosed-metrics time series built in Phase 2 (2.3), not deferred to Phase 4.

Open (surface before or during the named module):

1. **City status enum** for employee-only driverless markets (2.4): new status value vs. mapping. Recommendation: new 'employee' value.
2. **Announced-cities inclusion policy** (2.4): full announced list vs. only dated/operating markets. Recommendation: only dated/operating.
3. ~~Operator roster~~ Decided 2026-08-15: include minor operators; Nuro/Lucid/Uber elevated to first-class with role modeling (see 3.1).
4. **Landscape map approach** (3.3): extend CoverageMap vs. separate lighter component.
5. ~~Extraction model~~ Decided 2026-08-15: `claude-sonnet-5`.
6. ~~Transcript source~~ Resolved 2026-08-15: Motley Fool robots-permitted and accessible; scraper built against it (4.3).
7. **Custom domain** (5.2): needs a decision and registrar access before Phase 5.
8. ~~Zoox CPUC pilot data availability~~ Resolved 2026-08-15: Zoox files the CPUC template as an xlsx inside the pilot zip (Month-Level sheet, same columns); scraper reads it directly. Aurora/Tensor/WeRide pilot filings are non-template and out of scope.

---

## Entries from v3 onward

### v3 plan rewrite (2026-09-20)

Not a module. `dev-plan.md` rewritten as v3: build narrative moved here, the
August briefing archived to `briefing-2026-08.md`, open Phase 4 modules written
out in full (v2 had deferred 4.8 to 4.10 to v1 text that exists only in git at
`52adb78`), two new phases added before launch (The Desk, Dispatch), launch
renumbered to Phase 7.

Design reasoning worth keeping, from the planning session:

- The review gate is a staging table, `proposed_changes`, because only
  `milestones` and `waymo_mentions` have a draft state; every other data table
  is public on write and every public query assumes it. A per-table review
  flag would touch every query and RLS policy, and one missed filter publishes
  unreviewed model output.
- The dispatch diff comes from `audit_log`, which has recorded before and
  after values on every UUID-pk table since Phase 0, including service-role
  script writes. The earnings tables are not on the trigger and need their own
  timestamp.
- v2 module 4.11's "report, do not write" design was already the staging
  pattern, which is why it moved into Phase 5 as the monitor's first source.
- Substack was rejected for the dispatch: no publishing API as far as we know,
  the archive would live off-site, and AI dispatches would sit beside the
  owner's personal essays.
- The custom domain moved ahead of launch because Resend needs a verified
  sending domain.
- The same commit carried the 4.12 wrap-up that had sat uncommitted since
  2026-08-20: the 4.12 acceptance notes above, the orphan `cities_count`
  finding in `architecture.md`, and orphan reporting in
  `scripts/audit-promotion-mapping.ts`.

---

## Section 0, items 4 and 5: freshness catch-up (2026-09-30)

Not a module: no new feature code. One session after six idle weeks
(2026-08-20 to 2026-09-30), run from Cowork with the owner executing every
network and script step in his own terminal. Findings and their status live in
`architecture.md` under "Section 0 freshness findings"; this entry records how
the check was run and why it was shaped that way.

- One read-only diagnostic instead of twenty queries. The session shell has
  no network, so every database read needed a round trip through the owner.
  `.claude/tmp/check-freshness.ts` (gitignored, selects only) printed CPUC
  rows, every event with its mention counts, every snapshot with its source,
  the Waymo roster, every `disclosed_metrics` row with who cites it, and every
  `city_count` mention. It lives in scratch on purpose: a freshness check that
  Phase 7.2 will want again may earn a real script, but not in a session
  scoped to no new code.
- The headline finding was not silent. scrape-cpuc went red on 2026-08-24 and
  stayed red for six weeks: CPUC renamed the deployment zip's folder to
  `Driverless Deployment/` and Nuro's workbook sheet to the quarter name, and
  the matcher wanted `driverless/` and `Month-Level`. The 2.2 lesson ("a
  missing source must escalate") held: it escalated. What failed is that red
  went unread. Slack confirmed it: a daily scraper-health WARN "OVERDUE: Q2
  2026" from 2026-09-12 on. The health check also misled before that,
  posting "Pending at CPUC" for 25 days after CPUC had posted, because it
  reads absence from our database as absence at the source. The silent
  failures this time were elsewhere: the transcript
  scraper green every week while finding no Q2 2026 call (4.13), an expired
  API key that the extraction pipeline cannot notice until it has work, and
  a Waymo city (San Antonio) paused for five months behind a 'waitlist' row.
- Figures were re-verified from primaries, never from `briefing-2026-08.md`.
  Two judgement calls, both the owner's: Apollo Go's Q2 weekly rides stay
  null (Baidu disclosed a quarterly total, about 1M, not a weekly rate, and
  dividing by 13 would publish a number nobody stated); Pony's Q2 city count
  stays null because the call framed 20 cities as a year-end goal.
- The roster script appends notes rather than replacing them and moves an
  employee city's `launch_date` to the first public-rider date on the
  transition, correcting what 2.4 stored.
- The orphan `cities_count 11` turned out to be a true figure with a broken
  citation, not a mistake: Pichai said it, the model read it correctly as
  `cities_count`, and review rejected the mention, apparently because it was
  typed `revenue_reference`. Under 4.12 the model's reading drives promotion,
  so retyping and approving re-cites the existing row.
  Done in the admin UI; the audit then reported 0 orphans and 0 duplicate
  (metric, value) pairs, so promotion linked rather than inserted.
- The reprocess button's first use doubled as the key test. No event had 0
  chunks (the free test), so the stuck Q2 2024 8-K was the target: one model
  call, about $0.01, on an event that needed one anyway. It proved the
  token, the dispatch, and the rotated key (a bad key would have warned
  'failed' under a green run, which is why the log line, not the green
  check, was the evidence). The model again found 0 mentions, so the event
  stays stuck, and that becomes its own debt item.
- Types regeneration found real drift: the hand patches had missed
  `cities.service_area_geojson` and the `ride_estimates.program_id` write
  fields. tsc and lint clean after.
- Accuracy pass (architecture.md appendix): added the 4.6b lib files
  (earnings-card, earnings-posture, earnings-search) and the `og` API route,
  which the quick map had never listed, plus `scrapers/__fixtures__/` and the
  empty `lib/utils/`.

---

## fix(2.2): CPUC parser for renamed files; scraper-health honesty (2026-10-01)

Found by Section 0: scrape-cpuc red every Monday from 2026-08-24, Q2 2026
missing from `ride_estimates` for six weeks, and a health check that called
it "Pending at CPUC" for 25 of those days.

- The fixtures are the evidence. The owner downloaded every pattern-era
  deployment zip (Q2 2025 to Q2 2026) and both 2026 pilot zips into
  `.claude/tmp/cpuc/` (gitignored; the raw zips are 40 to 64 MB). Only file
  NAMES were committed (`__fixtures__/cpuc-zip-listings.json`) plus two small
  real CSVs. The month-level file was spelled differently in all five
  deployment quarters (`AV_ Month_Level`, `AV_Month_Level`,
  `AV_Month-Level_Part0`, `AV_Month_Part0`) under four folder names
  (`Driverless Deployment`, `2025-11_Driverless-Deployment Public`,
  `Driverless`). The 2.2 regex fit exactly one, Q1 2026, the quarter it was
  written against. So the 2026-09-07 "deep verify" had never verified a 2025
  quarter; those rows predate the rebuild.
- Matching is now two tests, not one regex: a folder segment containing
  "driverless", and a basename that, with spaces and hyphens folded to
  underscores, contains `month_level` or `month_partN`. Each test is
  written against every listing, so the next rename fails a fixture rather
  than a Monday. Cross-checked outside the code: Q4 2025 and Q1 2026
  recomputed from the real zips equal the stored rows exactly (288,348 and
  300,456 per week).
- Zoox's Q2 miss was the same bug in a different place: Zoox stopped filing
  an xlsx and filed CSVs named `Month-Level.csv`, which matched neither the
  CSV pattern nor the xlsx path, so the carrier read as "not in filing".
- Nuro: the 3.4 code fell back to any month-level file when no driverless
  one existed, which is how it ended up trying to read a "Month-Level" sheet
  from Nuro's workbook. The workbook is not the template at all (per-VIN
  quarterly totals for a Drivered permit: 65.66 miles, 27 passengers since
  May). The fallback was removed rather than taught to read it: every
  surface labels the pilot series driverless, and the fallback would have
  filled it with safety-driver trips (Zoox files a Drivered folder too). A
  miss now carries its reason into the run summary.
- CPUC answers an unposted quarter with a 302 (HEAD on the Q3 2026 zip,
  2026-10-01), not the 404 that both the scraper and the new health check
  assumed. Followed, a redirect can land on an HTML page with status 200,
  which would read as "posted" and fire INGEST FAILING for every
  not-yet-due quarter. Hence `zipAvailability()`: `redirect: "manual"`
  everywhere, served only on a non-HTML 200.
- scraper-health asks CPUC rather than inferring from the DB because the
  inference is exactly what hid the failure. A HEAD per missing quarter is
  usually one request a day, at the scraper's 2-second spacing. Adding a
  scrape-results table was the alternative; rejected for this fix, since it
  would still only know what our own scraper believed.
- The 2026-09-13 "0 quarters, everything overdue" message had no "last
  ingest" clause, which is what an errored query returning null produces;
  hence the error checks. The cause of the query failure itself is unknown.
- Verified: 35 tests (14 new) pass in the cloud container on a Linux
  install; the owner ran the suite locally before the last test
  (`zipAvailability`) was added; one local scraper run inserted Q2 2026 for
  Waymo (4,220,075 trips, 28,143,284.7 VMT) and Zoox (35,684 trips). The
  first green scheduled Actions run is the next Monday after the push.
- Accuracy pass (architecture.md Routes, admin table): every listed admin
  route exists; no drift.

## 4.13 code: Alphabet IR transcript parser and manual ingest (written 2026-10-01, merged 2026-12-22)

- Built: `lib/scrapers/transcripts-ir.ts` (parser, `checkIrIngest`,
  `ingestIrTranscript`), `scripts/ingest-ir-transcript.ts` (check-only by
  default, `--write` to store), `scripts/test-ir-transcript-parser.ts` (11
  cases over three real page layouts, trimmed to fixtures). `textOf` in
  `transcripts.ts` exported for reuse.
- The recorded decision on dev plan v3 open decision 8 (recurring IR
  fallback): a parser plus a manual ingest, not a scraper. abc.xyz's
  robots.txt allows every path, but the site returns a Cloudflare challenge
  (HTTP 403) to a non-browser request (checked 2026-10-01 with our user
  agent). We do not send a browser user agent to get past it. Fool has now
  skipped 3 of 10 calls, which justified a parser; the block ruled out a
  scraper.
- U+2011 (non-breaking hyphen) is folded to an ordinary hyphen in the
  parsed turns only. IR typesets compound words with it (170 in the Q2 2026
  transcript); left in, a model quoting with an ordinary hyphen fails
  `verifyQuote` and the quote is dropped. `page.html` keeps the original
  bytes.
- Speaker labels are reduced to bare names ("Sundar Pichai, CEO, Alphabet
  and Google:" becomes "Sundar Pichai") so one person is one speaker across
  Fool-sourced and IR-sourced calls.
- This sat uncommitted in a Google Drive working tree from 2026-10-01 to
  2026-12-22. It was recovered byte for byte onto `rescue/q2-2026`, then
  cherry-picked here. Nothing was changed except the test-file floor in
  `scripts/run-tests.mjs` (12 to 13).
- Not done: no page has been ingested and no extraction run. Verified:
  typecheck, lint, and all 13 test files pass on a Linux install.
- Accuracy pass (architecture.md, External integrations, GitHub Actions
  row): the four scheduled workflows listed exist with the schedules given.
  Drift fixed: the row did not list `ci.yml`, added in the setup pull
  request the same day; added below.

## Setup: agent instructions, CI gate, staging database (2026-12-22)

- Built over three pull requests: `AGENTS.md` as the single instructions
  file with `CLAUDE.md` as a pointer; `plans/rebuild-2026-12.md`;
  `.github/workflows/ci.yml`; `scripts/run-tests.mjs`; a staging Supabase
  project built from the 13 migrations plus `seed.sql`.
- Why the working agreement changed: the owner reads no code as of
  2026-12-21. The gate moved from owner approval per commit to CI plus a
  review by the other model family, with a short owner-yes list.
- Staging is a second free Supabase project, not Supabase branching.
  Branching needs the paid plan; the free plan allowed a second project
  (checked 2026-12-22). The cost is that staging is shared and migrations
  are forward-only, so an abandoned migration pull request leaves its
  changes behind until staging is reset by hand.
- The database job migrates, seeds and tests in one serialized job. The
  first design used a separate staging workflow; the RLS test could then
  run before the branch's migrations landed and check the old schema.
- `scripts/test-rls.ts` was passing against a database with no tables: a
  failed SELECT only logged, and any INSERT error counted as "blocked". It
  now fails on a SELECT error or an empty table, and requires the INSERT
  to be refused with Postgres 42501. Found on the first staging run.
- `supabase db push` needs `--yes` without a terminal, and warns that
  `--db-url` is deprecated in favor of `--remote`; switch when CLI v4 lands.
- Vercel's free plan built previews for commits authored with the owner's
  git identity and pushed by the Claude GitHub app. Codex-authored commits
  are untested.
- Verified: both CI jobs green on the pull request; staging has the 13
  migrations applied and 6 `companies` rows. Codex reviewed each pull
  request; its findings (RLS test excluded from CI, the workflow race, this
  ledger entry) were fixed before merge.
- Accuracy pass (architecture.md, Security-relevant integration rows): the
  GitHub Actions row now lists the staging secrets; no other drift found
  in that table.

## Bake-off B (Codex), publish gate (2026-12-22)

- Added `decidePublish` as a pure decision function. It takes the primary
  quote verification result as input. Only the offline tests call it.
- A matching fact can coexist with a conflict. The gate checks the full
  history before returning `noop` and reports each review reason once in
  rule order. Checking later dates also catches a backfill that would put
  a cumulative total above a more recent disclosure.
- Added `scripts/test-publish-gate.ts` and raised the offline test floor
  from 13 to 14. Typecheck, lint and all 14 offline test files passed.
- Accuracy pass for `components/ui/` in `architecture.md` found all nine
  components in place and confirmed the tooltip behavior. No drift found.

## Bake-off A, Claude build: scoreboard logic, component, preview (2026-12-22)

- Built: `lib/scoreboard.ts`, `lib/scoreboard-fixture.ts`,
  `components/scoreboard/Scoreboard.tsx`,
  `app/(public)/preview/scoreboard/page.tsx`, `scripts/test-scoreboard.ts`
  (10 cases, one per acceptance test). Test-file floor 13 to 14. Built by
  Claude Fable 5.2, which also wrote the plan file.
- Leaders are computed per measure first, then operators are ranked, then
  rows are emitted in rank order, so a cell's leader flag and its column
  position come from one pass and cannot disagree.
- A disclosed 0 leads a row nobody else disclosed. That follows from "null
  is not zero" and is tested; whether a lone 0 deserves bold is a design
  question for the real-data workstream.
- A value with a null tier is eligible to lead (the plan excludes only
  community-tracked) but does not count toward `disclosedCount`. Real data
  should never have a value without a tier; a data invariant should enforce
  that when the scoreboard is wired up.
- The leader column's border uses side-specific color classes
  (`border-x-accent`). A plain `border-accent` lost to the row's
  `border-border` rule and the sides rendered gray; seen in a local
  screenshot, not caught by typecheck, lint or tests.
- The caption is real but `sr-only`: a visible caption is clipped when the
  table scrolls sideways on a phone, and the page already introduces it.
- The preview route 404s in production by reading `VERCEL_ENV` at render.
- Verified: typecheck, lint, 14 test files; rendered locally with
  `next dev` and checked by screenshot at 1280px and 390px wide. Sticky
  measure column on a real phone not checked.
- Accuracy pass (architecture.md, Public routes): the listed public routes
  exist under `app/(public)`; added the preview route; no other drift.

## Bake-off result (2026-12-22)

- Four builds, two per module, from `plans/bakeoff-a-scoreboard.md` and
  `plans/bakeoff-b-publish-gate.md`. Every build passed CI on its first
  push and drew no serious (P0 or P1) review finding. Rework rounds: zero
  for all four. The scoring rules could not separate the tools; the
  modules were too small and too tightly specified to do so.
- Outcome, by the owner's choice: the Codex publish gate (pull request 7)
  and the Claude scoreboard (pull request 8) were merged; pull requests 5
  and 9 were closed unmerged. This matches the split outcome in
  `plans/bakeoff-rules.md`: Codex builds backend lanes, Claude builds
  front-end lanes and writes the plan files.
- Limits of the comparison: Claude Fable 5.2 wrote both plan files and
  built the Claude versions, and the same session reviewed the Codex
  builds after its own were pushed. Codex ran GPT-6.3 Astra at high
  effort, unattended, and opened its own pull requests.
- Worth keeping from the unmerged builds: the Claude publish gate treated
  a non-finite primary value as `value_mismatch` even with no second
  reading (the merged build returns only `no_second_reading`; the fact
  still goes to the inbox). The Codex scoreboard wrapped the table in a
  labeled, keyboard-focusable scroll region and added a "scroll sideways"
  hint on narrow screens; both are worth adding to the merged component.
- Process findings from running four pull requests at once: the required
  database check failed once on a GitHub rate limit while installing the
  Supabase CLI (now pinned) and was cancelled by its own concurrency
  group (now removed, with an advisory lock around seeding). Vercel
  previews build for commits from both tools on the free plan, and sit
  behind Vercel login, so automated browser checks against previews will
  need a bypass token.

## Schema lane: migration 0014 (2026-12-22)

- Built from `plans/schema-0014-multi-operator.md`:
  `supabase/migrations/0014_multi_operator.sql`,
  `scripts/check-policies.sql`, `scripts/test-0014.sql`, an extended
  `scripts/test-rls.ts`, two new steps in the CI database job, and
  hand-extended `lib/supabase/types.ts`. Built by Claude Fable 5.2.
- Additive only, by the owner's decision on 2026-12-22: no rename of
  `waymo_mentions`, no merge of the snapshot tables, no city status
  history table. Those were in the December research; the smaller plan
  was chosen so feature lanes start sooner and nothing can be lost.
- One SQL function, `source_tier_for_attribution()`, is used by both the
  backfill and the trigger, so the two cannot disagree, and the test can
  check the mapping directly.
- `source_tier` has no default. The first draft of the plan had a default
  of 'company_disclosed'; Codex's review pointed out that the admin form
  writes only `attribution`, so a press figure entered there would have
  been labeled a company disclosure. The trigger replaced the default.
- 0015 exists because 0014's trigger overwrote a deliberately set tier
  when attribution changed (media plus community_tracked, updated to
  company, became company_disclosed). Codex's review of this pull request
  found it. The update rule now re-derives only when the old tier was
  following the old attribution. It is a second file, not an edit to 0014,
  because CI had already applied 0014 to staging.
- The catalog check exists because anon-denial tests cannot tell a closed
  table from a table with no policies: with RLS on and no policies,
  Postgres denies everything. Also from Codex's review of the plan.
- The statements are written to be re-runnable (`if not exists`, `drop
  ... if exists` before create) although the CLI's migration table already
  prevents a second run.
- Verified on a local Postgres 16 with minimal stand-ins for Supabase's
  `auth` schema and roles: 0001 to 0013 plus the seed applied, rows of
  each attribution and a mention inserted, then 0014 applied twice. The
  backfill gave company to company_disclosed and investor, media, analyst
  to press_reported, and the mention took its event's subject.
  `test-0014.sql` passed and left no rows. `check-policies.sql` passed,
  and failed three ways when broken on purpose: one policy dropped, RLS
  disabled on `job_runs`, and an open `using (true)` policy added. As anon,
  selects returned no rows and inserts into both tables were refused by
  RLS. The stand-ins are not Supabase; the CI run against staging is the
  check that counts.
- Not done: production. Nothing reads or writes the new columns or tables.
- Accuracy pass (architecture.md, Cross-cutting schema notes): the RLS
  model line said public select on all tables except `milestones` and
  `audit_log`; `waymo_mentions` (approved only for anon, since 0012) was
  missing from that sentence, and the two closed tables are new. Fixed.

## Lane 1: scoreboard on real data (2026-12-22)

- Built from `plans/lane-1-scoreboard-live.md`: `lib/scoreboard-data.ts`,
  `app/(public)/scoreboard/page.tsx`, new optional props on
  `components/scoreboard/Scoreboard.tsx`, `scripts/test-scoreboard-data.ts`
  (8 cases). Test-file floor 15 to 16. Built by Claude Fable 5.2.
- No new table. The four measures were already columns on
  `competitor_snapshots`, with a disclosure quality and a source per row,
  for all six ranked programs. The page reads the latest row per program.
- The page shows its own age: a computed "figures date from X to Y"
  sentence, and a "May be out of date" marker on any figure over 120 days
  old. On the August data nearly every cell is marked, which is the
  honest picture and the reason the page is not yet the homepage.
- The miles row is labeled "Autonomous miles" on this page, not
  "Driverless miles": the stored column is each operator's own cumulative
  autonomous miles, and Tesla's and others' programs are not fully
  driverless. The supervision label is shown in the cell where it is not
  'driverless'. The measure mapping itself did not change. Flagged for the
  owner.
- `estimated` maps to the community_tracked tier, because that is the
  tier `buildScoreboard` bars from leading a row. The chip therefore reads
  "Community" for an analyst estimate, which is imprecise; no seeded
  snapshot is 'estimated' today. Revisit if one appears.
- A snapshot with no source is withheld, not shown: `source_id` is
  nullable and the admin form accepts an empty source, so an unsourced
  figure could otherwise be ranked as a disclosed fact. Codex's review
  found it. The cell reads "Withheld: no source on file", because "Not
  disclosed" would be untrue of a number we hold, and the page counts the
  withheld figures in a sentence.
- The date beside each figure is labeled "recorded", not "as of". A
  snapshot has one date for all its columns and can carry forward an older
  disclosure: the Waymo row dated 2026-08-15 holds a miles figure its notes
  date to February. So the stale marker is a floor. Per-figure dates come
  with lane 6, in `disclosed_metrics`. Codex's review of the plan found it.
- The component stays free of a clock and of data access: the page passes
  which cells are stale. Carried over from the unmerged Codex scoreboard
  build: the labeled, focusable scroll region and the sideways-scroll hint.
- Verified: typecheck, lint, 16 test files. Rendered locally through a
  throwaway page fed the August seed values (not committed), checked by
  screenshot: Waymo and Apollo Go each lead two rows and Waymo takes the
  left column on the paid-rides tie-break; Tesla's miles cell shows
  "Supervision: mixed". Not verified against the live database from the
  build session, which has no database access; the preview deployment
  reads production.
- Accuracy pass (architecture.md, components/scoreboard and Libraries
  entries for the scoreboard): updated for the new props and data file; the
  "rendered only by the fixture preview" line was now wrong and is fixed.

## Lane 2: operator profiles (2026-12-22, Claude build)

Plan: `plans/lane-2-operator-profiles.md`.

- `/operators/[slug]` for the six ranked programs, same sections for each:
  header, four figures, cities by status, reviewed earnings mentions,
  partners. Sparse operators show their gaps as "Not disclosed" and plain
  empty states; nothing is filled in.
- Figures go through lane 1's `snapshotToCells` and the scoreboard's own
  cell component, so the profile and /scoreboard cannot disagree, including
  the withheld rule for unsourced snapshots and the "recorded" date label.
- Mentions are selected by who they are about (`coalesce(mention subject,
  event subject)`), so a quote about Waymo on Uber's call would appear on
  Waymo's page with Uber as the speaking company. Review status is checked
  three times: RLS on the anon client, the query filter, and the pure
  selector, which is the one the tests can exercise.
- Cities with no `program_id` (Waymo's rows predate the column) are matched
  by lead company.
- An announced city's date is shown as recorded, without calling it a
  planned launch: the column's meaning for announced rows is not documented.
- Verified locally on fixture data at desktop and phone widths (full,
  partial and empty operators). The database queries could not be run from
  the build session, which holds no keys; the Vercel preview build renders
  all six pages against the database and is the check on them.
- Not in the navigation, per the plan. Operator names on /scoreboard link
  to the profiles.
- Mentions render through `components/earnings/Mention.tsx`, as on the
  earnings pages. The first version drew every mention as a blockquote under
  "On earnings calls", which presented rows lifted from SEC financial tables
  as things someone said and called filings calls: the 4.6a defect again, on
  a new page. Codex's review found it. `toMention` moved to
  `lib/earnings-types.ts` so all three surfaces build one shape.
- City dates say "launched", under every status, and add "open to all" from
  `public_access_date` where that came later. The first version wrote
  "since <launch_date>" under "Open to the public", which was wrong for a
  city that opened with a waitlist. Codex's review found it.

## Lane 5A: job heartbeat (2026-12-22, Claude build, Codex review)

Plan: `plans/lane-5-heartbeat-health-inbox.md`, part A. The plan assigned
this to Codex. Starting a Codex build from a GitHub comment was tried and
did not work (pull request 16), the owner was in the air, and parts B and C
and lane 6 all wait on it, so Claude built it and Codex reviewed it.

- `recordRun` wraps the four entry scripts. Exit codes and Slack messages
  are unchanged; the wrapper returns the job's own result untouched.
- Beyond the plan: a job can report `failed` without throwing. The scrapers
  count errors and exit 1 without an exception, and a run like that must
  not be recorded as `ok`.
- "Is zero expected" is decided per job in tested pure functions. CPUC:
  only while a quarter is awaited and none is overdue. EDGAR: never.
  Transcripts: only when nothing was requested because every call is on
  file; requests that find nothing are `empty`, which is the shape of the
  six green no-op runs. Extraction: an empty queue.
- First-run grace: a job with no rows is not alerted while the oldest row
  in `job_runs` is younger than that job's cadence. Otherwise the weekly
  jobs would alert daily for up to a week after merge. Derived from the
  data, not from a hardcoded date. With the table completely empty there
  is no grace: all four jobs are alerted.
- Runs are read per job (50 each), not as one time window: Supabase caps a
  response at 1000 rows and the hourly job would crowd out the weekly ones,
  and seven weekly transcript runs span more than any sensible window.
- Not verified here: the real database write. Tests use a fake store.
- `runExtraction` ignored the error on its queue reads and treated null
  data as an empty list, so a database outage would have been recorded as
  "Nothing pending." every hour and read as healthy. Those reads now throw
  into the existing fatal path (Slack error, exit 1). Codex's review found
  it. This is the one place an exit code changes: a failed queue read used
  to exit 0.

## Lane 5B: /admin/health (2026-12-22, Claude build)

Plan: `plans/lane-5-heartbeat-health-inbox.md`, part B.

- One table of the scheduled jobs, unhealthy first, and a block of data
  freshness read from the data itself: newest CPUC quarter, newest snapshot
  per program, newest reviewed earnings event, pending mentions, pending
  proposals. Added to the admin sidebar as "Health".
- The page is a thin shell around `HealthView`, which takes data and a
  clock as props, so the layout was checked on a fixture.
- Checked locally: the fixture render, and that `/admin/health` without a
  session answers 307 to `/admin/login`. Not checked: the signed-in page
  on real data. That needs the owner's login.
- Found while preparing to watch the first heartbeat: all four scheduled
  workflows are in state `disabled_inactivity` since about 2026-12-01.
  Recorded in the debt ledger; left for the owner to re-enable.

## Lane 5C part 1: review inbox (2026-12-22, Claude build)

Plan: `plans/lane-5-heartbeat-health-inbox.md`, part C.

- `/admin/review` lists pending proposed changes (quote, source, the
  gate's reasons in plain words) and earnings documents with pending
  mentions, each linking to the existing queue. Approve, edit then approve
  (figure, date, note), reject.
- Narrower than the plan, flagged in the pull request: approval is built
  for `disclosed_metrics` only. The plan says "one apply function per
  whitelisted table"; four tables have none yet and are refused.
- The plan says approvals use "the same validation the admin forms use".
  The forms have none to share, so the inbox has its own, stricter: a blank
  figure is refused instead of becoming 0, the date must be real and not in
  the future, the tier is required and must agree with the attribution.
- An edit cannot change the company or the source: both come from the
  proposal's own columns.
- Codex's review found three things, all fixed. (1) An approval could
  publish a figure whose quote was never verified; the owner's click was
  being treated as a waiver of the verbatim-quote rule. Now the quote is
  checked against the stored source at approval, and a source with no
  stored document cannot be approved at all. (2) An update could overwrite
  another company's figure. (3) Claim, write and link were three statements
  and could strand a proposal; they are now one database function (0016).
- Each server action checks the session itself; a server action is
  reachable without rendering the page that holds its form.
- Checked: decision logic by tests; layout on a fixture; signed-out
  redirect. Not checked: anything against a database.

## Lane 6, research pass 1: candidate figures (2026-12-22, Claude)

Plan: `plans/lane-6-data-refresh.md`. `data/refresh/2026-12-candidates.json`.

- 11 candidate figures and 14 explained gaps across the 24 scoreboard
  cells (six operators, four measures). Nothing is verified or published:
  the file is input for the proposer, which must fetch each page, store it,
  and find each quote word for word before writing a proposal.
- The quotes were read through a web reader that can shorten or
  paraphrase, so several are marked as excerpts and all are unverified.
- The gaps are the finding. Only Waymo has a current figure for all four
  measures, and only one of its four comes from Waymo's own page. No
  operator but Waymo discloses paid rides. Tesla publishes two different
  mileage figures (about 3.1 million "autonomous" and nearly 2 million
  "unsupervised"). Apollo Go's city count is a "global footprint" that
  includes test cities, and its distance is in kilometres and is not
  limited to driverless running.
- One search result attributed Waymo's weekly rides to Zoox; discarded.
- `scripts/test-refresh-candidates.ts` checks shape only: every value is a
  number its own quote states (or a declared km-to-miles conversion), no
  cell has two candidates, every cell has a candidate or an explained gap.
- Not built yet: the proposer script (fetch, store, verify, write
  `proposed_changes`) and the scoreboard's switch to per-figure rows.

## Schema 0016: approve a proposal in one transaction (2026-12-22, Claude build)

Plan: `plans/schema-0016-approve-proposal.md`. Came from Codex's review of
the review inbox (pull request 20): claiming a proposal, writing the figure
and recording the link as three statements could strand a proposal as
approved with nothing published.

- One function, no table changes. The company and source are read from the
  proposal row inside the function, so the caller cannot supply them.
- Tested on a local Postgres 16 with migrations 0001 to 0015 and the seed:
  the test file fails before the migration, passes after, leaves no rows,
  and the migration applies twice cleanly. Three mutations (no company
  check, no timestamp check, no pending check) each fail the matching test.
- `lib/supabase/types.ts` extended by hand again (same open debt as 0014).


## Lane 6: scoreboard and profiles read per-figure rows (2026-12-22, Claude build)

Plan: `plans/lane-6-data-refresh.md` ("the scoreboard reads these per-figure
rows in preference to a snapshot column").

- One function, `figuresForProgram`, decides the four cells for both pages,
  so they cannot disagree.
- Narrower than the plan's "in preference", flagged in the pull request: a
  per-figure row does not win outright. Waymo already has per-figure rows
  from 2025 and early 2026; preferring them blindly would have replaced
  its August snapshot figures with older ones. The rule is trust class
  first, then the newer date, a tie to the per-figure row.
- Trust class first also keeps the convention that a third-party figure
  never displaces a company one (the Tiger Global 450K row is on file as
  press-tier and would otherwise have been the newest weekly-rides row).
- With no per-figure rows the output is identical to before; a test holds
  that, so this is safe to merge ahead of any approved proposals.
- The metric slug for miles is `autonomous_miles_cumulative`, matching the
  snapshot column and the row's public label, "Autonomous miles".
- Not checked against the database: the new `disclosed_metrics` read. The
  Vercel preview build renders `/scoreboard` and all six profiles, so a
  failing query fails that build.

## Lane 6: the proposer (2026-12-22, Claude build)

Plan: `plans/lane-6-data-refresh.md`. Built by Claude though it is backend:
Codex could not be started without the owner, and it is the last piece
between the research and the inbox. Codex reviewed it.

- Per candidate: robots.txt, fetch (the project's user agent, two seconds
  between requests to a host), find the quote word for word, and only then
  store the page, find or create the source, and insert one pending
  proposal. A candidate that fails any step is dropped with its reason.
- The quote check is the inbox's own: same HTML-to-text step, same
  normalizer. And when a source already has a stored copy, the quote is
  checked against that copy too, because that is what approval will read.
- It cannot publish. It writes `sources`, Storage and pending
  `proposed_changes` only; tests read the script to hold that.
- Every proposal is marked for the inbox with "only one reading". There is
  no second model in this path, so nothing here can auto-publish.
- Idempotent: a figure already published, proposed or approved for the same
  company, measure and date is skipped.
- A run that proposes nothing and finds nothing already on file exits 1
  and alerts.
- Manual workflow, dry run by default. Never run: no network route to the
  sources and no database keys in the build session.

- After Codex's review (on pull request 24, which is stacked on this):
  a per-figure row's reviewed note is now read and shown with the figure,
  first sentence in the cell and the whole in a tooltip, on both pages. A
  caveat approved in the inbox ("includes test cities", "a floor") used to
  vanish on the public page. And the stale threshold is 100 days for every
  cell, as the refresh plan requires (it was 120 from lane 1; that plan and
  its test are amended to match). A per-figure cell past it reads "No
  disclosure since <date>"; a snapshot cell still reads "May be out of date".
- Not done, and flagged for the owner: a caveated figure can still lead its
  row in bold. Excluding it would change the ranking rule, which is on the
  owner-yes list.
- After Codex's review: the proposer compared only company, measure and
  date before skipping a candidate, so a candidate that corrected a
  published figure would have been counted as "already on file" and never
  reviewed. It now compares the value and tier. An identical figure is a
  rerun; a different one becomes a proposed change to the published row,
  flagged as conflicting. A different value already waiting in the inbox
  is reported, not doubled.

- Second review round: the admin actions that change figures, snapshots,
  cities or programs, and the earnings review action that can promote a
  figure, now refresh `/scoreboard` and the profiles at once through
  `lib/revalidate-figures.ts`. They refreshed only `/` or `/landscape`, so
  a correction would have stayed public for up to an hour.
- Second review round: page fetches no longer follow redirects on their
  own. Each hop is resolved by hand, so every destination gets its own
  robots.txt check and its own two-second wait, with at most five hops and
  https only.

- Third review round: the admin editor for disclosed figures had its own
  list of metrics, without the miles slug this lane introduces. Opening a
  miles row would have preselected weekly rides, and saving would have
  rewritten it as rides. The forms now share `lib/disclosed-metric-slugs.ts`
  with the scoreboard mapping, and an editor always offers the row's own slug.

## Lane 6: first dry run of the proposer (2026-12-22)

Run 51221012706, on main, dry run. 9 of 11 candidates verified word for
word against the live pages; 2 dropped; nothing written.

- Tesla miles: the site answered 403 to the first request and 200 to the
  same URL for the next candidate. The proposer now fetches a shared page
  once per run and gives a 403, 429 or 5xx exactly one more try after ten
  seconds.
- Pony.ai fleet: the quote was not found although a second reading of the
  filing gives the same sentence, with a line break inside it. The quote
  is shortened to the part before the break, and a failed quote check now
  reports the page's title and how much text it held, so a block page is
  told apart from a missing quote.

## Lane 6: first real proposer run, and Waymo's own figures (2026-12-22)

- Run 51223351760, not a dry run: 11 of 11 candidates verified against the
  live pages and written as pending proposals, with each source page
  stored. This was the first time the write path (sources, Storage,
  `proposed_changes`) ran against the database. Tesla's source refused the
  first request and answered the one retry.
- Waymo published a year in review the same day. Its own figures (15
  cities, over 7,000 vehicles, over 420 million fully autonomous miles)
  replace three Waymo candidates, two of which came from TechCrunch. The press fleet figure,
  "roughly 4,000" in September, was badly out of date; that is the case for
  preferring a company's own document whenever one exists.
- Waymo's new rides figure (more than 925,000 last week) is for all
  rides. It was first drafted as a paid-rides candidate with a caveat;
  Codex's review rejected that, rightly: a caveat does not make total
  rides a floor for paid rides, and the number would have led the row. It
  is recorded as a gap and the March paid figure stays.
- The three earlier Waymo proposals it supersedes stay in the inbox for
  the owner to reject. Nothing in this lane can withdraw a proposal.

## Lane 3 part A2: public earnings pages show each mention's subject (2026-12-22, Claude build)

Plan: `plans/lane-3-earnings-eight-companies.md`, part A2.

- `PublicMention.subjectName` is the mention's own subject, else its
  event's. `PublicEarningsEvent.subjects` is who the approved mentions are
  about, most mentioned first. Both mention reads now select the subject.
- The permalink's title, description and heading, the share card, the
  card footer and search all use the derived subjects. The hardcoded
  "on Waymo", "about Waymo" and "What Alphabet said" are gone, as is the
  read layer's fallback to the name "Waymo".
- On a document about more than one operator, every statement and every
  table figure carries an "About <operator>" tag, on the permalink and on
  the timeline card. A single-subject document is unchanged: its heading
  already names the subject.
- Built before part A on purpose: the plan's sequencing rule is that the
  wider extraction must not run until this is live.
- Not checked against the database: the added `subject:companies(...)`
  join on the two mention reads. The preview build prerenders the earnings
  pages, so a failing join fails that build.
- After Codex's review: the timeline card's header now says who is speaking
  and who it is about ("Alphabet on Waymo") on every card. The tag alone
  left a single-subject card about another operator unlabeled, under a
  page that introduces the record as being about Waymo. This is the one
  visible change today.
- Second review round: the share card's headline carries its own mention's
  operator ("ABOUT TESLA") for a quote or a figure. A card travels without
  the page's tags, and its footer names every operator in the document, so
  a lifted quote was otherwise unattributed.

## Lane 3 part A, first half: subjects in promotion, dedupe and the filter (2026-12-22, Claude build)

Plan: `plans/lane-3-earnings-eight-companies.md`, part A. Backend lane,
built by Claude because Codex cannot be started without the owner; Codex
reviewed it. Split in two on purpose: this half changes nothing extraction
does today, the second half (prompt and schema) cannot be judged without
running a model on real documents.

- Promotion: `contextForMention` gives each mention its own subject for
  the candidate lookup and the published row, in single approve and bulk
  approve. Before, one context built from the event's subject served every
  mention, which would publish a Tesla figure under Waymo on a mixed call.
- Deduplication keys include the mention's subject.
- `lib/extraction/subjects.ts`: one list of operators and terms, and a
  scope switch. Default scope uses the original pattern, held equal to
  `RELEVANCE_PATTERN` by a test. `EXTRACTION_SCOPE=all` is not set anywhere.
- The wider list leaves out the bare names of companies that are also
  speakers ("Tesla" is in every passage of a Tesla call) and "self-driving"
  (Tesla's driver-assistance product). Both are guesses about documents
  this session could not read.
- An end-to-end test drives `processEvent` with a fake model and database:
  a call that never says Waymo sends nothing to the model today, and sends
  its robotaxi passages with their neighbours under the wider scope.

## Lane 7: the scoreboard becomes the homepage (2026-12-22, Claude build)

Plan: `plans/lane-7-home-scoreboard.md`. Owner decision, 2026-12-22, after
the refreshed figures were approved in the review inbox.

- The scoreboard page's body moved into `WhoIsAhead`, rendered by `/`. The
  old homepage's six sections moved, unchanged and in order, to `/waymo`.
- `/scoreboard` redirects with a 307, not a 308, so it can be taken back.
- Navigation lost its four links to sections of the old homepage and
  gained Scoreboard and Waymo.
- "Testing in N more" was built, then taken out in review. The count came
  from `cities` rows with status `employee`, and `cities` has no source or
  as-of date for a status. Codex's point stands: the line would have put an
  unsourced number under a sourced one. It waits for a schema lane.
- Owner's other answers that day, none needing code: the rides row stays
  "paid rides"; Tesla's miles show the 3.1 million "autonomous" figure with
  its supervision note, since Tesla gives no exact unsupervised number.
- Checked locally: `/scoreboard` answers 307 to `/`; `/admin/health`
  still redirects to login. The homepage itself needs the database and was
  not rendered locally; the preview build renders it.

## Lane 3 part A, second half: the eight-speaker reading (2026-12-23, Claude build)

Plan: `plans/lane-3-earnings-eight-companies.md`, part A.

- A second prompt and schema beside the first, chosen by the same
  `EXTRACTION_SCOPE` switch as the passage filter. The Waymo prompt was not
  edited into a general one: the 162 approved Alphabet mentions were made
  with it, and the model-change rule in AGENTS.md measures against them. A
  hash test pins its text.
- The subject is the one field the output repair step will not fix. Every
  other malformed field has a harmless default; a guessed subject puts one
  company's statement under another's name.
- A subject the schema allows but `companies` lacks is dropped and logged,
  not filed under the event's subject, for the same reason.
- The wide reading fails the event if `companies` cannot be read or reads
  as empty, before the model is called.
- Metric scope is `operator` / `parent_segment` in the wide schema. The old
  names (`waymo` / `other_bets`) would be wrong on a Baidu figure.
- The companies seed creates only speakers that are not operators (Amazon,
  Lyft, Baidu). A missing operator row stops the run: those rows carry
  editorial copy a script should not invent.
- The first-half test's fake database now answers the companies read. It
  asserts the same things as before.
- Not done here: nothing has been run against a real document. The filter
  word list and the prompt are untuned.

## Lane 3: a write-nothing evaluation of the eight-speaker reading (2026-12-23, Claude build)

The wide reading had only ever met fixtures. This adds a manual workflow
that fetches one real results filing from EDGAR (submissions index, then
the press-release exhibit, 2 seconds between requests), runs the wide
filter, prompt and quote check on it, and prints mentions and drops. It is
given the Anthropic key and the scraper identity and nothing else, so it
cannot write to the database. The CIK typed in must match the name EDGAR
holds for it. The companies seed was run with write the same day: Amazon,
Lyft and Baidu inserted, 12 rows already present, none changed.

## Lane 3: first real evaluation of the eight-speaker reading, and its corrections (2026-12-23)

Run on Tesla's 8-K results exhibit filed 2026-10-21 (run 51261457502, about
6 cents, nothing written). 8 of 37 passages kept by the filter; 10 mentions,
all quotes verified, none dropped. Four were wrong:

- ">125,000" Cybercab annual factory capacity was read as a fleet of 125,000.
- "Nearly two million cumulative unsupervised miles" was filed under metric
  'other': the list had no miles slug.
- "Miles grew eightfold" was typed ride_count; "launched Cybercab into the
  fleet" was typed fleet_size.
- A sentence about the in-car assistant was kept as strategic commentary.

Corrections: the wide metric list gains `autonomous_miles_cumulative` (the
company's qualifier goes in `unit` verbatim, because "unsupervised",
"driverless" and "autonomous" are different claims); the prompt gains rules
that production is not fleet, that classification follows what a statement
is about, and that amenities are skipped. The miles slug is deliberately
not promotable yet. The wide version number stays 2: no event has ever been
read with it.

## Lane 8 part 1: a source and a date on a city's status (migration 0018, 2026-12-23, Claude build)

Plan: `plans/lane-8-testing-cities.md`. Two nullable columns on `cities`,
no backfill. Checked on a local Postgres 16 copy of the schema: the test
file fails before the migration, passes after, the migration applies twice,
and the test leaves no rows. The foreign key is a plain reference, so a
source a city relies on cannot be deleted; a silent un-sourcing would have
dropped a city from a published count with no one told. The plan said Waymo
had four test cities on file; `schema.md` says they moved to waitlist in
September, so the plan was corrected.

## Lane 3 part C: the second reading and its gate (2026-12-23, Claude build)

Plan: `plans/lane-3-earnings-eight-companies.md`, part C.

- The second model is given the passage and the filer's name and asked
  what figures the passage states. It is not shown the first reading. A
  model asked "is this right?" tends to agree; a model asked "what does this
  say?" has to read.
- A reply that cannot be read is an error, never an empty reading. "Found
  nothing" and "could not be read" lead to different gate reasons.
- The gate reuses `decidePublish` for the comparison and adds what is
  specific to a figure read from a document. A miles figure cannot
  auto-publish even in full agreement, because the site has no reviewed
  path that publishes miles from a call yet.
- Real runs, write-nothing, on the branch: Amazon (run 51271577498) and
  Tesla (run 51271899460). Both models agreed on Zoox's 12 cities and on
  Tesla's two million unsupervised miles. The first run exposed two
  comparisons to settle: units ("cities" against "U.S. cities") and a
  period one model had filled from the filing date. The period was fixed in
  both prompts. The unit pair was first treated as agreement, then, on
  review, as the mismatch it is: geography changes what is counted.
- Both figures still went to the inbox, correctly: Zoox's "operating in 12
  cities" on a unit and period mismatch (and it is a footprint, which the owner does
  not show as a count), Tesla's miles because miles are not publishable
  from a call.
- OpenAI model id checked against OpenAI's models page on 2026-12-22.
- Baidu's 6-K (run 51273382109) showed what two-model agreement cannot
  catch. Both models read "global footprint has reached 30 cities" as a
  cities count, and the gate said publish: the figure the owner had removed
  from the site the day before. Agreement proves what a sentence says, not
  that it fits the row's definition. The gate now refuses a cities count
  whose quote speaks of a footprint, presence, operating or testing, and
  both prompts say such a count is not `cities_count`. The same filing
  gave distances in kilometers, one of them a single quarter's: the gate
  refuses kilometers until a person has checked the conversion, and both
  prompts say a quarter's distance is not cumulative.
- Baidu's filing also breaks sentences across passages, so several quotes
  are fragments ("was selected as a"). They verify, but they read badly.
  Not fixed here: passage splitting is shared with the source viewer.

## Lane 3 part B: four US speakers loaded and the eight-company reading switched on (2026-12-23, Claude build)

Owner's yes, 2026-12-23: load Tesla, Amazon, Uber and Lyft results filings
and switch the reading on; mentions wait in the review queue.

- `EDGAR_FILERS` gains the four, results 8-Ks only, from 2026-01-01. The
  floor date is on the filer, not only on the run: without it the first
  ordinary daily run would have ingested every results filing in EDGAR's
  recent list for each of them.
- The scraper now checks EDGAR's own name for each CIK before reading its
  filings, and refuses to create an event for a new speaker's results 8-K
  when no press-release exhibit was stored. An event built from a cover
  page would read as "said nothing".
- `EXTRACTION_SCOPE: all` is set in the hourly workflow. Alphabet's 162
  approved mentions are untouched; nothing is re-read.
- Not in this part: 6-K filers (needs the event-type migration, held for
  the owner), call transcripts for the new speakers, and the public
  earnings page, which still says "What Alphabet says".

## First live run of the eight-company reading (2026-12-23)

EDGAR run 51278684184: 20 new events (Tesla 8, Amazon 4, Uber 4, Lyft 4),
0 errors. Extraction run 51279397567: 19 extracted, 39 pending mentions,
about 40 cents. One failed twice: Tesla's Q3 2026 results. The model
returned the mentions array as a string that was not clean JSON, and the
repair step gave up on the whole event.

- Fix: `parseLooseArray` reads the string whole, then bracket to bracket,
  then object by object. A recovered object is still validated and its
  quote still verified; an object that cannot be parsed is counted in the
  drop log. A reply with no array still fails the event.
- Tesla files two item 2.02 8-Ks a quarter (deliveries, then results), so
  two events share a filer, period and type. Public permalinks are built
  from those three and return 404 on a collision. To fix with the earnings
  page.
- The retry with "include failed" also read one Alphabet earnings call
  (Q3 2026) that had been sitting in a failed state. It was read with the
  eight-company reading and produced 4 pending mentions. No approved
  mention was touched.

## Lane 3 part C, step 2: the gate after extraction, and automatic publishing on (2026-12-23, Claude build)

Owner, 2026-12-23: "Build and turn on", for rides and trips only, with
cities and fleet counts always to the inbox.

- The gate runs after the event is recorded as extracted and inside its
  own try: a broken gate leaves every mention pending, which is exactly the
  state before the gate existed.
- Publishing uses `promoteMetric`, the function behind the approve click,
  so there is one way a figure reaches `disclosed_metrics`, not two.
- If the figure is written but the mention cannot be marked approved, the
  figure is withdrawn. Nothing is public without an approved mention
  behind it.
- A weekly rides figure must itself say the rides are paid. The scoreboard
  row is paid rides, and "925,000 rides last week" was kept off it by hand
  the day before.
- A company speaking about another company's operator (Uber about Waymo)
  is not a company disclosure and never auto-publishes.
- The decision is stored inside `extracted_metric.gate`: no migration, and
  the model's own reading beside it is left as it was.
- Expect it to publish rarely. Across the five real filings read so far it
  would have published nothing, which is the right answer for each of them.
- Two findings from Codex's review, both fixed before merge. First: a
  figure for one city ("100,000 paid rides per week in Las Vegas", which
  was this file's own test fixture) would have been published as the
  operator's worldwide total, because promotion writes scope worldwide.
  Both models now state a figure's coverage, and only "whole service" from
  both can publish; unclear means part. Second: the rollback after a failed
  approval could have deleted a figure that was already published and only
  being linked to. It now withdraws only a figure this run created.
- Second review round, two more, both fixed before merge. A target ("we
  expect 100,000 paid rides per week next year") could have published as
  an achieved figure: both models now say whether a number has happened,
  the mention type and the quote's own wording are checked as backstops,
  and the wide reading becomes version 3. And an event with no source
  record could have published a figure with no source: now refused.
- Four review findings on this one pull request, each a real way to put a
  wrong number on the site. This is the change the cross-family review
  rule exists for.
- Third round, one more: reading a document again makes fresh copies of
  its mentions, and a copy of a figure the owner had rejected could have
  published itself. The gate now reads past rejections first and refuses a
  figure that matches one; if they cannot be read, nothing publishes.

## The earnings page for five filers, and dated 8-K permalinks (2026-12-23, Claude build)

A consequence of loading four more filers (lane 3 part B). No separate plan
file: the plan's part A2 already required titles and headings to name the
actual companies, and this finishes that for the index page.

- The page heading and introduction are general; the original Alphabet
  introduction and the disclosure chart became a section fed Alphabet's
  events only, so nothing the owner wrote is lost and no chart mixes
  filers.
- Every 8-K permalink now carries its date, not only the colliding ones,
  so a link never changes when a second filing arrives in the quarter.
- The methodology fallback no longer says nothing is public until approved
  by hand, which stopped being true the same day.
- Not seen rendered: Vercel's daily deploy limit was reached, and the page
  needs the database. Checked by typecheck, lint and tests only.

## The review queue shows the gate, and approving by hand gets the same guards (2026-12-23, Claude build)

The owner came back to about sixty pending mentions with nothing on the
card saying what the second model had found. And two ways of publishing a
wrong figure by hand were still open after the automatic path closed them.

- Each card now says which operator the statement is about, whether it is
  that operator's own statement, whether it covers the whole service,
  whether it is a target, why the gate sent it to the inbox, and what the
  second model read.
- Approving a partner's statement, a partial figure or a target approves
  the quote and does not publish the figure. The rule is one function used
  by the single approve and the bulk approve.
- Only readings that positively say "part" or "not achieved" block.
  Alphabet's approved mentions carry neither field and publish as before.
- Checked by rendering three sample cards locally (a partner statement, a
  footprint, a target). Not seen on the live admin: Vercel was rate
  limited.
## Migration 0019: 6-K and 20-F as event types (2026-12-23, Claude build)

Lane 3 part B's prerequisite. Replaces the event-type check with one that
also allows the two foreign forms. On a local Postgres 16 copy: the test
fails before, passes after, the migration applies twice, no rows left.
Held as a branch, not opened as a pull request, while the owner was in the
air: once a migration reaches staging every other branch fails the
database check until it merges, and only the owner can merge a migration.

## Lane 3 part B: Baidu, Pony AI and WeRide (2026-12-23, Claude build, held with migration 0019)

- A 6-K carries no item code, so nothing in EDGAR's listing says which one
  is the results release. Each candidate's press-release exhibit is opened
  and kept only if its opening says it is one. A 6-K that is not is
  skipped with no event and no error, and counted in the run's summary.
- Ordinary runs look back 30 days for these filers. They post several
  6-Ks a month and each must be opened to be judged; without a window the
  daily run would reopen the whole year's. A backfill with an explicit date
  ignores the window.
- A results 6-K is labeled with the quarter before its date, as an 8-K is.
- CIKs were confirmed by running the write-nothing evaluation against each,
  which checks EDGAR's own name for the number.
- Seen in those runs and not fixed: Pony AI's and WeRide's releases break
  sentences across lines, so quotes can be fragments; WeRide's RMB revenue
  was recorded under the `revenue_usd` slug with unit RMB (never published
  from a call, but the slug name is wrong for it); and because "Pony.ai"
  is a filter term, most of Pony AI's release passes the filter.
- Held unmerged: it needs migration 0019, which only the owner can merge.

## The 6-K backfill made twice the events it should have (2026-12-24)

Run 51548697530 created 26 events for Baidu, Pony AI and WeRide. A
read-only audit of their documents (runs 51551373425, 51552163114) showed
13 were not results releases: twelve notices that results were coming (the
Hong Kong "date of board meeting" notice, one US "to report on" notice)
and one Hong Kong profit alert giving a preliminary range.

- The rule had only been tried on the three most recent releases, which
  were all real ones. It matched "unaudited ... results" anywhere in the
  opening, and a notice that the board will meet to approve the unaudited
  results says exactly that.
- Dual-listed filers open every exhibit with the Hong Kong exchange's
  disclaimer, and Baidu follows it with several hundred words on its share
  structure, so the title was past where a headline test would look. The
  rule now strips the disclaimer and looks for a disqualifying title
  through the whole opening.
- WeRide's results sometimes exist only in Hong Kong form ("Inside
  information: unaudited financial results"). Those are kept.
- The wrong events are removed by a script that checks, per event, that
  the document was read, fails the rule, and has no reviewed mention.

## Migration 0020: a tier on a city's status (2026-12-24, Claude build)

Both the "Testing in N more" line (lane 8) and the city pages (lane 9)
stopped in review on the same point: a count made from city statuses is a
published number, and a published number needs a source tier. `sources`
has none. One nullable column on `cities`, the same four values as
`disclosed_metrics.source_tier`, no backfill. The city forms gain a third
field. On a local Postgres 16 copy: the test fails before, passes after,
the migration applies twice, no rows left.

## Migration 0021: a mark on mentions approved by rule (2026-12-24, Claude build)

Lane 10, part 1. One nullable timestamp on `waymo_mentions`. Without it
nothing distinguished a quote the owner approved from one approved by
rule: both are written by the service role. Local Postgres 16: the test
fails before, passes after, the migration applies twice, no rows left.

## Lane 10 part 2: quotes approved by rule, all four rows through the gate (2026-12-24, Claude build)

The review queue held about 475 earnings mentions and the owner had been
approving nearly all of them. His four answers: every verified quote
publishes; Pony AI and WeRide keep figures and guidance only; all four
scoreboard rows may publish automatically; a weekly admin page with undo.

- A quote is the company's words, verified verbatim before it is stored,
  so approving it by rule adds no new kind of risk. A figure is different:
  it lands on the scoreboard. So the split is by what a mention could
  become (`mentionRoute`), not by its type. A mention with a publishable
  figure is never approved as a bare quote, because an approved mention
  with an unpublished scoreboard figure would look settled when it is not.
- Widening the gate to cities, fleet and miles removed the blanket hold
  that protected those rows, so each got a wording guard, tested with the
  phrasings seen in the Dec 23 and 24 readings (capacity, orders,
  "operating in", FSD Supervised, one quarter's miles).
- Period comparison was exact text, which is why 14 gated figures
  published nothing on Dec 23. Now only named, differing periods conflict.
- Found while checking: the scoreboard does read `disclosed_metrics` for
  all four measures, so a figure published here reaches the homepage.
- The accuracy pass this module: the "Known gaps" entry on period
  comparison, now resolved and rewritten.

## Lane 10 part 4: the weekly page and undo (2026-12-24, Claude build)

- The page lists by the mark, not by guessing: only the rule writes
  `auto_approved_at`.
- Undo had one trap. `withdrawPromotion` deletes a figure once no approved
  mention cites it, which is right for a figure the rule created and wrong
  for one that was already on file (entered by hand, cited by nothing)
  when the rule linked a quote to it. The gate now records which case it
  was, and undo deletes only in the first.
- Undo rejects rather than returning the mention to pending, so a later
  re-read cannot approve the same quote or figure again.
- An event whose mentions were all handled by rule is marked reviewed, or
  its public page would keep saying others are in the queue.

## Lane 9: city pages (2026-12-23 and 24, Claude build)

- Three rounds of review, each on provenance. First: counts included
  statuses with no source. Second: a count needs a tier, which `cities`
  did not have (migration 0020). Third, fixed here: carry the tier, count
  only company and regulator evidence, and choose the row that speaks for
  an operator in a metro by evidence before status.
- Counting only confirmed tiers, instead of counting all and labeling, is
  what keeps the ranking from mixing kinds of evidence. Press and
  community statuses still appear, named as such.
- Service area was removed: the column has figures and no source.
- The pages are honest and nearly empty today. No existing city row has a
  source, date and tier, so each city says no count is given. Sourcing the
  statuses is the next piece of work, and it is data entry, not code.
## Lane 11: quotes across line-broken paragraphs (2026-12-24, Claude build)

- The 2026-12-24 backlog re-read lost 34 verified-looking quotes from 13
  foreign releases. All were whole sentences the model quoted correctly
  from text the page-to-text step had split one line per block.
- Fixed at verification, not at page-to-text. Merging blocks into
  paragraphs would mean guessing where a sentence ends in every layout;
  checking a quote against neighbouring blocks needs no guess.
- "Neighbouring" is by paragraph number, not by position in the chunk. The
  relevance filter drops paragraphs, so two passages can sit side by side
  in a chunk with text between them in the source. Joining those would
  verify a quote the document never contains in one run.
- The accuracy pass this module: the lane 3 entry on fragment quotes in
  "Known gaps", now resolved.

## Lane 12: evidence for city statuses (2026-12-24, Claude build)

- City pages count nothing until statuses carry a source, a date and a
  tier. Entering 48 rows by hand in the admin was never going to happen,
  so the path is a researched file and a script, like the roster updates
  of August and September, with one difference: the script now confirms
  the quoted sentence on the live page itself, and stores the page.
- While researching, the roster turned out to be current through
  2026-09-30 for Waymo (the August and September update scripts had
  already moved Dallas and Houston to public). What it lacks is evidence
  in a form the pages can count, and the changes since: San Antonio, San
  Diego and Tampa opened to everyone on 2026-10-14.
- A status change needs an explicit mark in the file. A file that merely
  disagrees with the database is far more likely to be stale research
  than news.
- The fetch code moved out of `scripts/propose-refresh.ts` so there is
  one copy of the robots and rate-limit logic, not two.
- The accuracy pass this module: the lane 9 entry in "Known gaps", which
  said statuses are sourced in the admin; it now points here.

## Lane 12, second batch: cities named only in a list (2026-12-24, Claude build)

- Waymo's FAQ is the one page that says which cities are open to anyone,
  and it says so as a sentence followed by a list. Checking only the
  sentence would have "verified" any city at all. `list_item` makes the
  check about the list: the item must be a block of its own, in the run
  of short blocks directly after the quote.
- An entry must now name its city somewhere in its evidence. That closes
  the same hole for any future page.
- Denver appears on the open list, so it moves from waitlist to public.
  No page gives the day it opened, and the row says so instead of
  guessing a date.

## Lane 13: fleet comparison, company figures only (2026-12-24, Claude build)

- The launch scope asked for company and regulator columns. The source
  check found Texas counts and no California counts, and the owner chose
  to skip regulator data for launch. The page ships without that column
  and says so in one sentence.
- Its headline number is the scoreboard's own fleet cell, read through the
  same function, so the two pages cannot disagree.
- What it adds is the history: every fleet figure on file per operator.
  Fleet is where definitions differ most, and the notes reviewed with each
  figure (a floor, robotaxis only, vehicles built) are the content.
- Ordering never mixes kinds of evidence: a press figure larger than every
  company figure sits below them, labeled.
- Checked by looking: rendered from a fixture at desktop and phone widths.
  On a phone the navigation, now seven links, runs past the screen edge as
  it did with six; that is the shared header's behavior and is noted for
  the front-end lane.
- The accuracy pass this module: the Routes list, which lacked `/cities`.

Review round 1 (Codex, two findings, both fixed). The headline row showed a snapshot's recording date as if it were the figure's own; rows now carry `dated`, set from the scoreboard's `asOfCells`, and read "as of" or "recorded" with the scoreboard's own labels and stale wording. The page had no tooltips; the fleet heading, scope, each date, each kind of evidence, the stale marks and the unranked mark now explain themselves, reusing the scoreboard's tier explanations (`TIER_LABEL`, now exported).

## Lane 8 part 2: "Testing in N more" (2026-12-24, Claude build)

Plan: `plans/lane-8-testing-cities.md`. The owner's decision of 2026-12-22 was that a cities figure counts live cities only, with the test cities in small type beneath. The first build (pull request 29) was stopped in review because the count had no source of its own. Part 1 gave each city's status a source and a date; lane 12 then filled them in, which left two `employee` rows on file (Zoox in Austin and Miami, from a press report). So the line now has something true to show.

- The rule lives in `lib/testing-cities.ts`, separate from `lib/scoreboard.ts`. `buildScoreboard` takes no test-city input, so the count cannot change a figure, a leader or the column order. A test asserts that.
- A city is counted only with a source link, a date and a known tier, and only within the same 100 days the scoreboard uses for staleness. Anything else on file is named in a log line with the reason, so a gap is visible and not silently dropped.
- The line is passed through a new `below` slot on `CellBody`. The first build lost the line when the cell read "Not disclosed"; the slot renders in that case and under a withheld figure, and the tests render the cell to markup to prove it.
- The helpers parked on `wip/testing-cities` counted rows by status alone. They were rewritten, not reused, because the count needed the source, date and tier rules.
- Accuracy pass this module: every file path named in `architecture.md` was checked against the repo. All exist.

## Lane 12, fifth batch: beyond the top metros (2026-12-24, Claude build)

`data/cities/2026-12-status-5.json`, nine rows (a tenth, the Uber test row in the Bay Area, was dropped in review: its quote showed road testing, not the employee rides the status claims). Waymo's San Francisco row had been missed twice because it is named "Bay Area" on file; the name was in `scripts/update-city-roster-2026-08.ts` all along, and the entry now uses `named_as` for the page's wording. The rest are the first evidence for rows outside the United States top metros: Motional in Las Vegas, WeRide in Abu Dhabi and Guangzhou, Apollo Go in Abu Dhabi (waitlist to public) and Dubai, Pony AI in Zagreb and Shenzhen, and the Uber, Nuro and Lucid row in Houston. Where a row had no page that states who can ride, it was left out and named in the file's note, not filled with a weaker quote.

## Lane 12, sixth batch (2026-12-24, Claude build)

`data/cities/2026-12-status-6.json`, four rows, none changing status: Avride in Dallas, May Mobility in Atlanta, WeRide in Dubai and Riyadh. The research also found three rows whose status on file the press contradicts (Apollo Go in London and St. Gallen, and the Uber, Nuro and Lucid row in the Bay Area: on file as employee riders, reported as road testing only). Those are not in the file; a status that the evidence contradicts is the owner's to change.

## Lane 12, seventh batch: three statuses corrected downward (2026-12-24, Claude build)

`data/cities/2026-12-status-7.json`. Apollo Go in London and in St. Gallen, and the Uber, Nuro and Lucid row in the Bay Area, were seeded as `employee`, which the site defines as driverless operations with employee riders. The press shows road testing with no riders. The owner approved moving them to `announced`. The scale has no status for testing without riders; `announced` is the nearest one that claims no service, and the row's note carries the detail. If testing-without-riders ever needs to be shown as its own state, that is a schema change for the owner.

## First look at the live site: four small fixes (2026-12-24, Claude build)

The production site was read for the first time in this rebuild (public pages, through a browser). Four things were wrong in code, each under 30 lines, fixed here without a plan file:

- A caveat's first sentence stopped at an abbreviation: Waymo's cities cell read "'Commercial service' in 15 U.S." `firstSentence` now skips a period that closes an abbreviation.
- A quote that is a row of table cells ("667,356 99,539 370,597") passes the verbatim check, because it is in the document, and was approved by rule. `readsAsProse` now holds such a quote for a person. It does not touch quotes already approved.
- The fleet page showed dates as 2026-12-22 where the scoreboard shows Dec 22, 2026. It now uses the scoreboard's formatter.
- The site description still said the site tracks Waymo.

Found and not fixed here, because they are data or copy: reviewer notes shown as public caveats on three fleet figures; table fragments among the Alphabet statements approved in August; the methodology page, still Waymo-first; Zoox's profile summary, which contradicts its city rows.

## Lane 11 follow-up: re-reading settled events (2026-12-24, Claude build)

An event whose quotes are all approved by rule is marked reviewed at once. The re-read after lane 11 selected only events still marked extracted, so the settled ones kept quotes cut at a line break ("was selected as a"), which were seen on the live earnings page. `--reprocess-reviewed`, valid only with `--reprocess-version`, lets one exact version's settled events be read again. A person's approvals and rejections in those events are kept, as in any re-read; rule-approved quotes without a figure are replaced only after the new reading is stored.

## Methodology draft for the multi-operator site (2026-12-24, Claude build)

The owner asked for copy drafts straight onto the site, marked as placeholders. The methodology page read `site_content.methodology_body`, written in the spring for a Waymo-only site (CPUC filings, "Phase 1", Waymo's blog as a source). The page now shows a draft that describes what the site does today, until the owner edits that database row; any edit after the rebuild date replaces the draft at once (`ownerHasEdited`, `lib/methodology.ts`). The draft's one number, the staleness window, comes from `STALE_AFTER_DAYS`. The all-companies earnings introduction already had a marked placeholder from lane 3 and is unchanged.

## Lane 10 part 3: refresh figures published by rule (2026-12-24, Claude build)

Plan: `plans/lane-10-auto-review.md`, part 3, with the "as built" section added. The owner said build it and turn it on.

- The decision is `decideAutoApply` in `lib/refresh/auto-apply.ts`. It reuses `gateFigure`, so a researched figure has to clear the same wording guards as an earnings figure (a fleet must say robotaxis in service, cities must say riders, and so on). It adds three refusals of its own: not company-disclosed, not new, converted.
- The plan said company or regulator tier. The publish gate refuses a regulator tier, and that is right: a regulator figure should come from a parser of the regulator's file. Built for the company tier only and said so in the plan, not loosened to match the text.
- Order of writes: pending proposal, then `approve_proposed_metric`, then the `auto_applied` mark. Each failure leaves a true state: pending, or approved without the mark.
- Undo removes the figure only when no approved earnings statement cites it.
- The accuracy pass this module: Known gaps. Lane 8 was listed as in progress after part 2 merged; corrected in that module. The debt found on the live site (reviewer notes shown as caveats) is added.

## Lane 14: owner-directed data fixes (2026-12-25, Claude build)

Plan: `plans/lane-14-data-fixes.md`. The first read of the live site found research notes showing as public caveats on three fleet figures and a company summary that contradicted its own city rows. The owner asked for these to be fixed for him, and for the pending 925,000 Waymo rides proposal to be approved. No agent holds the production key, and there was no route for a text correction other than the admin screens. This adds one: a reviewed file, a script that can touch two text fields and press approve on one named pending proposal, and a manual workflow. Each operation says what it expects to find, so a fix written against Thursday's text cannot overwrite Friday's edit. The accuracy pass this module: Known gaps. The reviewer-notes item added in lane 10 part 3 is replaced by the route that fixes it and a standing rule about candidate notes.

## Lane 17 part 1: migration 0022, cities.human_driver (2026-12-25, Claude build)

Plan: `plans/lane-17-human-driven-cities.md`. One additive column so a city row can say a human is driving. The status scale could not carry it: Tesla's Bay Area service is open to the public, which is what `public` means, and a human is driving, which no status means. Part 2 (types, the data entry, the page mark, row creation) waits for the owner to merge this.

## Lane 15: whole sentences from line-wrapped filings (2026-12-25, Claude build)

Plan: `plans/lane-15-wrapped-lines.md`. Lane 11 fixed verification of a quote that crosses a line break and assumed the re-read would then produce whole sentences. A write-nothing trial showed it would not: the model reads one line per passage and quotes one line. The re-read was not run. This lane changes what the model reads. The joining rule is deliberately narrow (a long line that does not end a sentence, followed by lower case, or ending on a comma or a word that cannot end a sentence), because the cost of a wrong join is a table row glued to prose, and the cost of a missed join is one more half sentence. Passage ids and stored text are untouched, so locators and verification are as before.

## Table fragments are not shown as quotes (2026-12-25, Claude build)

Owner's decision of 2026-12-25. The live earnings page showed approved "quotes" that are rows of a table or a bare heading ("Other Bets 450 411", "240 0 0 240"), most of them approved by hand in August when the page did not exist to show how they read. `shownAsQuote` (`lib/prose.ts`) hides an approved mention on the public pages when its quote is not prose, unless a published figure rests on it. Nothing is deleted and nothing changes in the admin screens. `readsAsProse` moved here from the auto-publish gate so the rule that keeps a fragment from being approved by rule and the rule that hides one are the same function.

## Lane 18: a daily check of the live site (2026-12-25, Claude build)

Plan: `plans/lane-18-live-site-check.md`. Every health check in the repo watched a job. None watched the page. The first read of the live site found five things wrong that no job could have reported, because nothing had failed. This check reads what a reader reads. It is deliberately about text and links, not the database: it needs no key, so it can run anywhere, and it tests the last step (rendering) that every other test stops short of. Em dashes are a note and not a failure because a company's verbatim quote may contain one. The accuracy pass this module: Libraries. `lib/checks/` is new and listed; no other drift found in the section.

## First runs of the site check: a 404 and four cut quotes (2026-12-26, Claude build)

The daily site check failed on its first run, as it should have. After the lane 15 re-read cleared most of what it found, two things were left.

- `/earnings/weride-q2-2026-6-k` returned 404. A 6-K's permalink had no date, and WeRide furnished two results 6-Ks for the quarter, so the two collided, the same failure 8-Ks had on 2026-12-23. A 6-K's slug now carries its date.
- Four approved quotes still ended mid-sentence. A re-read replaces only quotes approved by rule with no figure; these were approved by hand or carry a figure. `complete_mention_quote` (lane 14) finishes such a quote from the stored filing. The script computes the text; the file only says which quote.
- The check's page cap went from 80 to 250; it had stopped with 14 pages unvisited.

## Lane 17 part 2: the human-driver mark and creating a city row (2026-12-26, Claude build)

Plan: `plans/lane-17-human-driven-cities.md`, with an "as built" section. Two tests that said the city script never creates a row were rewritten: that was the rule until the owner said yes to creating Tesla's San Antonio and Fort Worth rows from a source. The new tests pin the narrower rule (one insert, inside the create branch, after the quote check and the plan, never an upsert, and only when the entry asks). The mark is one-way from a data file on purpose: taking "human driver" off a service is the claim that it now runs driverless, and that should be a deliberate edit with its own evidence.

## Lane 20: a triage report for the review inbox (2026-12-26, Claude build)

Plan: `plans/lane-20-inbox-triage.md`. The owner reviews the inbox from his phone and has approved nearly everything put in front of him, which is why most of it now publishes by rule. What remains is what the rules would not decide. The report sorts that remainder into four piles with a reason each. The rules err toward "needs your eye": a recommendation to approve is given only where a rule already came within one mild reason of publishing. Accuracy pass this module: the workflow list. Every workflow file in `.github/workflows/` is named in this file.

## Lane 20: a triage report for the review inbox (2026-12-26, Claude build)

Plan: `plans/lane-20-inbox-triage.md`. The owner reviews the inbox from his phone and has approved nearly everything put in front of him, which is why most of it now publishes by rule. What remains is what the rules would not decide. The report sorts that remainder into four piles with a reason each. The rules err toward "needs your eye": a recommendation to approve is given only where a rule already came within one mild reason of publishing. Accuracy pass this module: the workflow list. Every workflow file in `.github/workflows/` is named in this file.

## Fix: a map without WebGL crashed the whole page (2026-12-26, Claude build)

Found while reading `/waymo` in a cloud browser that has no WebGL: the page showed the framework's "This page couldn't load" screen. `new mapboxgl.Map` throws when WebGL is missing, the throw happened inside an effect, and nothing caught it. `/landscape` has the same map code. Some corporate browsers and remote desktops turn WebGL off, and those are the readers this site is for. The fix is small on purpose: one helper that both maps call, a sentence in the box, the rest of the page untouched. The live-site check fetches HTML and would never have seen this; that gap is recorded in architecture.md.

## Fix: two 6-Ks on one day still shared a permalink (2026-12-26, Claude build)

Lane 19, earlier the same day, put the date on a 6-K's permalink to separate WeRide's two Q2 2026 filings. I had not looked at the two rows: both are dated August 12, 2026, under two accession numbers, so the dated slugs were still identical and the next site check reported the same 404. The lane 19 test used two different dates, which is why it passed. A 6-K's permalink now ends with the first six characters of the event's own id. The test uses the real case, one date and two ids. Lesson kept here: when a fix is for a collision, read both colliding rows before choosing the discriminator.

## Lane 22: pre-launch copy pass (2026-12-26, Claude build)

Plan: `plans/lane-22-copy-pass.md`. Reading the public pages the night of December 26 turned up copy from the Waymo-first site: `/waymo` opened by saying Waymo is "the focus of this project today" and that coverage "will expand"; the landscape intro said Waymo carries "roughly half a million paid riders a week across eleven US metros" on a day the scoreboard said 925,000 and 15. Those figures were typed by hand in mid 2026, which is the failure the "derived copy" rule exists for. The drafts keep dated facts with their dates and send the reader to the scoreboard for anything current. The owner's rows are not overwritten: the methodology page's rule (his text once edited after the rebuild, the draft until then) now covers four more keys.

## Fix: public notes in the review screen's words (2026-12-26, Claude build)

Reading the live fleet page: four figures carried the note "Promoted from the 6-K for Q2 2026." and one showed a date as 2026-05-06. "Promoted" is what the review screen calls publishing a figure from a quote; `firstDisclosureNote` wrote it into `disclosed_metrics.notes`, which the fleet page and the figure tooltips show. Three parts: the function now writes "From the company's 6-K for Q2 2026."; a fix file rewords the five notes on file; and the daily site check treats "Promoted from the" in visible text as a problem, so any other row carrying it is reported by name.

## A credited link out to a map (2026-12-26, Claude build)

The rebuild plan lists "Robotaxi Tracker service areas, with visible credit" for launch day. Nothing had been built, and Robotaxi Tracker's site offers no download of its areas that I could find. This is the smallest honest step: US city pages say the site draws no maps and link to the tracker's, with credit and with a sentence saying none of its figures are used here. It does not close the scope item; the owner decides whether the link is enough for launch.

## Fix: a profile's "N of 4 disclosed" disagreed with the scoreboard (2026-12-26, Claude build)

Zoox read "0 of 4 disclosed" on the scoreboard and "3 of 4 disclosed" on its own profile; Tesla 1 and 3. The scoreboard counts a measure as disclosed when the company or a regulator stands behind the value, which is the locked rule. The profile counted any cell with a value, press figures included. The profile now uses the scoreboard's function. Nothing about the rule changed, and the press figures are still shown on the profile with their label.

## Fix: renminbi shown as dollars (2026-12-26, Claude build)

Found reading WeRide's live profile: a chip said "$100,000,000 revenue" beside a quote that says "RMB100 Million", another "$321,500,000 revenue" beside "RMB321.5 million", and a third "$90 revenue" beside "more than 90% of our Robotaxi revenue". The money measures are named `revenue_usd`, `operating_loss_usd`, `capex_usd` because the pipeline was built on Alphabet, and `formatMetricValue` put a dollar sign on anything so named. Baidu and WeRide report in renminbi. No published scoreboard figure is a money figure, so the scoreboard was never affected; the chips and table readings on profiles and earnings pages were. The display now reads the currency from the figure's stated unit, then from the quote, and puts no sign on a number whose table is headed in two currencies. What this does not fix: the stored measure is still called `_usd` for a renminbi number, and the extraction prompt still asks for "dollars as dollars". That is a backend lane with a migration-free fix (record the currency in the reading) and is in the debt ledger.

## Lane 24: the landscape table agrees with the scoreboard (2026-12-26, Claude build)

Plan: `plans/lane-24-landscape-agrees.md`. Reading `/landscape` after the copy pass: the essay no longer contradicted the scoreboard, but the table under it still did, with Waymo at 500K weekly rides and 3,000 vehicles two clicks from a scoreboard saying 925,000 and 7,000. The cause is two readers of the same facts: the table read snapshots, the scoreboard reads snapshots and `disclosed_metrics`. The fix gives the table the scoreboard's reader for the three columns they share, instead of teaching the table a second way to pick the newest figure. Left alone on purpose and written down: the supervision strip, which still files Tesla as driverless from its `mixed` snapshot.

## Fix: a reviewer's remark reached the landscape page (2026-12-26, Claude build)

Lane 24 showed each scoreboard figure's caveat beneath it on the landscape table. The scoreboard shows only a caveat's first sentence; lane 24 showed the whole stored note, and the note on Waymo's cities figure ends "Replaces the TechCrunch 15 (September 2026) proposed earlier in this batch". The site check run after the merge reported it within the hour. The table now uses the scoreboard's `firstSentence`, and a fix file removes the remark from the two Waymo notes that carry one. Still open, in the ledger: `notesFor` in `lib/refresh/propose.ts` copies a candidate's research note, which is written to the reviewer, into the public note; and the scoreboard's hover text shows the whole note, which the site check cannot see.

## Fix: reviewer remarks can no longer become public notes (2026-12-26, Claude build)

The debt left open by the landscape fix that morning. A candidate's one `notes` field fed the figure's public note, and researchers (me) wrote remarks to the reviewer in it. Now there are two fields, the proposer refuses a public note that speaks to the reviewer, and the six candidates on file that mixed the two are split. Checking them turned up two more published notes with remarks in their hover text, both Tesla's, fixed by data file. One of them I had published myself the night before.

## Lane 25: Tesla's fleet reads "not disclosed" (2026-12-26, Claude build)

Plan: `plans/lane-25-tesla-fleet-not-disclosed.md`. The owner chose "not disclosed" over keeping a stale press estimate of 21 or showing 300 Cybercabs in one city as a fleet. The snapshot table is a history, so the figure is retired by a newer row that does not state it, not by an edit. The new row states only what has a source. It is dated by its evidence (November 9), not by the day it was entered, so nothing looks fresher than it is.

## Lane 26: the third band is no longer empty (2026-12-26, Claude build)

Owner's pick from the question card of 2026-12-26. A fix of about forty lines with tests, so no plan file beyond this note. The strip sorted each program into one band by its snapshot's `supervision`; Tesla's is `mixed`, which put it under "Driverless, public, paid" and left "Human is the legal driver" reading "none", two sections above an aside explaining that California counts the person in a Bay Area Tesla as the driver. The cities table has carried a human-driver mark since lane 17. The strip now reads it: Tesla stays in the first band "(not in San Francisco Bay Area)" and also appears in the third "(in San Francisco Bay Area)".

Lane 26, after review: the first version put Tesla's Bay Area service in the third band on the strength of the human-driver mark. Codex pointed out that the mark is also set for a safety operator and says nothing about the law. The Bay Area line now sits in the second band, "where a human drives", and the third band stays empty until something on file records the legal classification.

## Lane 27: the site check loads pages in a browser (2026-12-26, Claude build)

Plan: `plans/lane-27-browser-check.md`. The map crash on `/waymo` was found by a person reading the page in a browser without WebGL; the HTML check could not have seen it. A testing library was the obvious tool and was not used: the hosted runner already has Chrome, `--dump-dom` prints the page after its scripts run, and the two things worth failing on (the framework's error screen, an empty page) are readable from that text. WebGL is turned off on purpose, since that is the configuration that broke and the one a real reader on a locked-down work laptop has.

## Lane 28: a money reading records its currency (2026-12-26, Claude build)

Plan: `plans/lane-28-reading-currency.md`. The display fix of the morning made the pages stop calling renminbi dollars by reading the unit and the quote. This makes the reading itself say what it is counted in. It is additive on purpose: an optional field in JSON, one sentence in the prompt, no rename of the `_usd` measures and no re-read of reviewed filings, because each of those would touch stored rows to fix something the fallback already displays correctly.

## Second pass on /earnings (2026-12-26, Claude build)

Reading the earnings page again that afternoon found four things. Two were mine from the morning's currency fix: a unit of "USD (millions)" was no longer recognized as dollars, so an Alphabet figure read "370,000,000 USD (millions)", and a negative loss read "$-863,000,000". Three quotes still stopped mid-sentence on a verb or a pronoun ("Globally, we initiated"), a shape the site check's cut-quote rule did not know. The rule now knows it, the three quotes are completed from their stored filings by data file, and the two formats are fixed. Not fixed: two quotes that begin mid-sentence, and a Tesla table shown as a quote; the fix route completes endings only.

## Second pass on the operator profiles (2026-12-26, Claude build)

Zoox's profile read "0 of 4 disclosed" directly above three figures. The grade was right (it counts what the company or a regulator stated, and all three figures are press reports), but the line did not say so, and a reader meets it before the "Press" chips. `disclosedLine` in `lib/operators.ts` now writes the line: unchanged when every shown figure counts, and otherwise "0 of 4 disclosed by the company or a regulator. 3 more are shown from press or community sources, labeled as such." The grade itself, and the scoreboard's column line, are not changed.

## Lane 29: a table figure's period is checked against its column (2026-12-26, Claude build)

Plan: `plans/lane-29-reading-audit.md`. Reading WeRide's profile on the second pass, its revenue reading said $99,539,000 for the three months ended September 30, 2026, two lines above a quote giving RMB321.5 million for the same quarter. Those do not reconcile. The row is `667,356 99,539 370,597 321,499 47,953 170,982` under nine-month then three-month headers: the model took the nine-month dollar figure and labeled it with the quarter. The quote verified, because the row is the filing's own. Verification proves the words; it says nothing about which cell.

`readingColumnProblem` splits a row's values into as many equal groups as the headers name period kinds, finds the group the figure is in, and compares it with the kind in the reading's label. It is built to stay silent: any layout it does not fully understand returns null, because a false alarm on a published figure costs the owner's attention and a habit of ignoring the report. The triage report runs it over every published table reading, and `recommendMention` sends a waiting one to "Needs your eye".

Not done, on purpose: the WeRide reading is still published. Withdrawing an approved mention is a rejection, and the owner kept rejections for himself. The accuracy pass this module: the file structure appendix was checked against `.github/workflows`. It listed four workflows; there are fourteen. The appendix now lists all of them by how they start.

Also fixed: `groupValues` dropped the closing bracket of a negative written "(49,645 )", so filing pages showed "(49,645".

## Lane 30: phone layout (2026-12-26, Claude build)

Plan: `plans/lane-30-phone-layout.md`. The owner asked for a scrub of the site on a phone before he writes to Robotaxi Tracker's owner. Read at 500 pixels wide in the cloud browser, which is as narrow as it goes, and against the CSS for narrower screens.

Three things were wrong, and all three were the same kind of fault: content off the edge of the screen with nothing to say it was there. The header's single scrolling row hid "Fleet" and "Earnings". Four tables scrolled sideways silently, so `/fleet` showed "company disclos" at the screen edge and `/landscape` showed three of seven columns. Two sentences said "hover".

The header now puts the links on their own wrapping row below `lg`, and is pinned only from `lg` up: a pinned two-row header costs too much of a phone screen. The scoreboard already had the right table wrapper (a hint, and a labeled focusable region); it became `WideTable` and the other four tables use it. The accuracy pass this module: the PageShell entry in `architecture.md` still listed the Waymo-era links (Thesis, Trajectory, Operations); corrected.

Not checked: widths below 500 pixels in a real browser, and the admin. The test reads the source, so it holds the structure, not the look.

## Lane 31: earnings quotes that read wrongly on the page (2026-12-26, Claude build)

Plan: `plans/lane-31-quote-display.md`. Three things on `/earnings` and the profiles looked like errors and were not errors in the data. A verbatim clause taken from mid-sentence ("targeting full coverage of the core urban areas...") now opens with an ellipsis inside the quotation mark (`opensMidSentence`, `lib/prose.ts`). The kind chip follows the figure where the stored type is a money type or "other" (`chipTypeLabel`): "Revenue" no longer sits beside "$7,500,000,000 operating loss". And "20,000 rides cumulative trips" reads "20,000 cumulative trips".

Display only. The stored type is still what the disclosure table counts, on purpose: changing a count needs the stored row changed, and that is review work. Completing these quotes backward from the stored filing, the way lane 15 completes them forward, was considered and left: the ellipsis is honest, and a new kind of write to approved quotes is not worth it for four of them.

## Lane 32: simpler scoreboard cells (2026-12-27, Claude build)

Plan: `plans/lane-32-scoreboard-cells.md`. The owner sent a screenshot of the homepage table and asked for everything under the number to be cut back: drop the Company and Press chips, drop most of the context.

Dropping the Press mark outright would have broken the one rule the table leans on, that mixed evidence is labeled: Tesla's eight cities is a press figure beside company figures. Put to him as a choice, he kept a mark for anything that is not the company's own and dropped it for the rest, which is the better table: the label now appears only where it tells you something.

A cell is two lines. The number carries what the note used to say in a sentence: `7,000+` for a floor, `~2,000,000` for a rounding. Those marks are read from the note's own opening words, which the refresh route writes, so a mark never appears without a reviewed note behind it. The date is the link to the source. Everything else is one tap away on the number, and printed in full on the operator's profile.

Two things in the live site check had to move with it, or the change would have quietly weakened it: a cell that starts with `~` or ends in `+` is still a figure for the unsourced-figure rule, and the stale count reads "· old".

The accuracy pass this module: the Components section was searched for the scoreboard. It had no entry for the scoreboard's cell at all, only a mention under the testing-cities notes; the new entry is the first.

## Lane 33: a partial figure under "Not disclosed" (2026-12-27, Claude build)

Plan: `plans/lane-33-partial-figure.md`. The owner wanted Tesla's fleet cell to say what is known. He first remembered "4,000 in Austin"; no such figure exists. Three real ones do, and they count different things: Tesla's own statement of more than 300 Cybercabs in Austin (October 10), a board member's spoken 700 in Austin and about 1,000 in Dallas (November 30), and the Texas DMV registry's 2,862 authorized vehicles statewide (December 23). He chose Tesla's own.

The easy way to store it is the wrong one. A `fleet_size` row scoped to "Cybercabs in Austin" would be taken by the scoreboard as Tesla's fleet, ranked, and counted as disclosed, which is the thing lane 25 removed the day before. So a partial figure has its own metric name. Every reader of `disclosed_metrics` was checked to filter by exact name before relying on that.

It goes through the proposal route like any figure, with one extra gate reason, and is never published by rule: two models agreeing that a release says "300 Cybercabs in Austin" does not make it a fleet size.

The source on file is the press report, not Tesla's post on X, which this site's fetcher cannot read and store; the tier is therefore press. The figure was two months old on the day it was entered, and Texas registrations had grown several times over since. That was put to the owner with the choice.

The accuracy pass this module: `architecture.md` was searched for the reasons that hold a refresh figure from publishing by rule. It does not list them (the type in `lib/refresh/auto-apply.ts` is the list), so there was nothing to drift and nothing was changed.

## Lane 34: Tesla and Zoox deep dives (2026-12-27, Claude build)

Plan: `plans/lane-34-deep-dives.md`. The owner asked for a deep dive on Tesla and on Zoox "similar to Waymo's", on their own pages, behind one header link.

Waymo's page is a stack of sections written when the site was only about Waymo; each reads its own tables and names Waymo in its copy. Copying that twice would have made three pages that drift apart. The new pages are one component over the operator profile's loader, so a figure, a city or a quote on a deep dive is the same row the profile and the scoreboard show, with the same labels and the same stale marks. What a deep dive adds to a profile is order and argument: an opening account, a city timeline, a regulator's own file where one exists, milestones, and a closing section on what is missing.

Zoox has a regulator section because California makes it file. The chart is the landscape page's, with Waymo kept on it for scale, and the same quarters as a table. Tesla has none yet: no state it runs in publishes trip data, and the Texas register of driverless vehicles is lane 36.

One thing had to be fixed first or lane 35 would have broken `/waymo`: milestones were read with no company. The table has had `company_id` since the first migration, and only Waymo had rows, so nothing showed it. The first Tesla milestone would have appeared under "Key moments in Waymo's commercial history". Every read now names the company, and a milestone's own page links back to its operator's deep dive.

The first version typed its counts into the narrative drafts ("eight cities", "June 2025"). Codex's review caught it: a corrected city row could not correct the paragraph. The counts, dates and statuses are now written from the rows by `deepDiveFacts`, and the drafts are framing with no number in them, which a test holds. The same review found that the four new draft keys could not be opened in the admin, which looked up a row before it looked for a draft; the editor now opens a draft with no row and creates it on save. And each regulator quarter now links to its own filing, with any quarter lacking a link left out of both the table and the chart. The accuracy pass this module: the public routes table still gave `/` the Waymo sections, which moved to `/waymo` on 2026-12-22; corrected, with rows for the new pages.

Not built: a map on the new pages (most operators disclose no service areas), and milestones for the other three ranked operators.

Fourth review finding on lane 34 (2026-12-27): the opening sentences counted every city row by status alone, sourced or not. The profile read now carries each row's status date, tier and source link; `deepDiveFacts` counts and names only rows with all three (the rule `lib/testing-cities.ts` already applies on the scoreboard), says how many it left out, and the page lists each counted record under the sentences with its date linked to its source and a tier word where the source is not the company.

Fifth review, same lane: the gate now covers the whole page. Unsourced city records are left out of the status groups and the timeline and named in one line below them, and the "first carried riders" sentence is withheld whenever a left-out record is dated earlier or not dated.

## Lane 35: milestones for Tesla and Zoox (2026-12-27, Claude build)

Plan: `plans/lane-35-milestones.md`. The owner approved sourced milestones written live while he was away. Until now every milestone was his own text.

The route is the fix route with one more operation, `add_milestone`, on the pattern of `add_snapshot`: it inserts and does nothing else, and a second run finds its own rows. The rule that shaped the content is one event, one source that states it. Several events everyone "knows" did not make it, because the only pages that dated them were a fan site and an aggregator: Tesla's July 2026 Florida launches, Zoox's San Francisco waitlist, and Zoox's testing cities. They are still on the pages, in the companies' own quoted words.

One date is not the obvious one. Zoox first charged fares on August 10, 2026, but the source on file is the August 5 announcement, and the validator refuses a source dated before the event it is cited for. The milestone is dated August 5 and says what was announced. Bending the rule for one row would have made it useless for the next.

Found while researching, not changed: the cities table gives Tesla's Miami launch as May 2026; Tesla's own quarterly update says it launched in three Florida cities in July. Reported to the owner.

The accuracy pass this module: the lane 14 entry in `architecture.md` said the fix route could do three things. It can do six. The entry now names the three added since and points to the test that pins the list.

## Lane 37: a partner row through the fix route (2026-12-27, Claude build)

Plan: `plans/lane-37-partner-role.md`. The Zoox profile said it had no partner companies, beside a quote from Amazon's own filing announcing an agreement with Uber. The owner said yes to the row. `add_partner` inserts one `operator_program_roles` row and nothing else. That table has no source column, so the operation insists the fix cite a page that is already a source here, and refuses if it is not; it is the nearest thing to a source the schema allows. No accuracy pass beyond the entry this lane touched: the lane is one operation and its test.

## Lane 38: data download and citation (2026-12-27, Claude build)

Plan: `plans/lane-38-data-download.md`, from the January roadmap. The owner decided the same day that the site is free for good, that the data is given away under CC BY 4.0, and that there is no public API.

The files are built from the homepage's own input and nothing else. `scoreboardExportRows` is handed the `ScoreboardLiveInput` and the built scoreboard, the two things `WhoIsAhead` renders, so a file cannot hold a figure the page does not show or lose one it does; a test compares every row with the scoreboard's own cell. The one extra read is source titles by URL, kept out of the scoreboard's query so that read is unchanged.

Three choices worth knowing. A blank is a status, not a value: "not disclosed" and "withheld" rows carry no number, and a test checks that nothing blank is ever zero, in the rows, the CSV and the JSON. A partial figure (Tesla's Cybercabs in Austin) is its own row straight after the empty one, as on the page, so a spreadsheet sum of the fleet column cannot pick it up as Tesla's fleet without the reader choosing to. And the status of a shown number is "figure", not "disclosed", because a press figure is shown and is not a disclosure by this site's own definition.

The files refresh with the homepage. `revalidateOperatorPages`, which every admin action that changes a figure already calls, now names `/data` and both files. I missed that helper on the first pass and wrote in the plan that wiring revalidation would mean touching six admin pages; it meant three lines in one. A write through the fix route revalidates nothing anywhere, so after one the page and the files each wait for the hour.

The live site check follows every link, so it would have fetched the two files and judged them as pages. It now knows a data file and holds it to the site's own rules: rows present, no blank written as a number, no shown figure without a source link and a date. `/data` joined the pages every run must visit.

A text field that begins with `=`, `+`, `-` or `@` gets a leading apostrophe in the CSV, because a spreadsheet would otherwise run a reviewed note as a formula. The JSON holds the text as it is.

This is 38a. The plan splits the lane in two after Codex pointed out the first draft had dropped half of what the roadmap asks for: 38b adds a citation to each figure on the operator profile and to each earnings permalink. The lane is not done until both are merged.

The accuracy pass this module: the root layout's comment said `NEXT_PUBLIC_SITE_URL` arrives "in 5.2", a phase number from dev plan v2. The function moved to `lib/site.ts` and its comment says what the variable is for.

## Lane 39a: sitemap, robots, llms.txt and Dataset markup (2026-12-27, Claude build)

Plan: `plans/lane-39-machine-readable.md`. The owner asked that the site be easy for a language model to read. This half is the files a crawler asks for first; 39b puts the figures that only a chart shows into the page as text.

One list, `STATIC_ROUTES`, feeds the sitemap and `llms.txt`. A test walks `app/` and fails on any page without a parameter that is neither in the list nor in `EXCLUDED_ROUTES` with a reason, so a new page cannot be left out by forgetting. Three pages are excluded: `/scoreboard` redirects, `/preview/scoreboard` is fixture data, and `/milestones` was unlinked by the owner today.

The switch needed care. Three things say whether the site may be indexed: the header from `proxy.ts`, the meta tag from the root layout, and now `robots.txt`. They had been two copies of `process.env.SITE_PUBLIC === "true"`. They are one function now. It reads the variable by name, because `proxy.ts` is bundled differently from a page and a read through the `process.env` object might not survive there; the first draft of `lib/site.ts`, merged an hour earlier with lane 38a, took the whole object as a default argument. Nothing called it from the proxy yet, so nothing was wrong, but it would have failed silently on launch day in the one direction nobody would notice: closed.

While closed, `robots.txt` blocks everything and the pages also say noindex. Strictly, a crawler that obeys the first never reads the second. Before launch nothing links here, so the belt and the braces cost nothing, and on launch day both open together.

The live site check is given the three files by name, since no page links to them. It fails a robots file that is half open, a sitemap that is short or lists an admin or localhost address, and an `llms.txt` without its title or the data file. While the site is closed it prints one note saying so. That note disappearing is how the launch-day run will show the switch moved.

`llms.txt` is a convention, not a standard, and whether crawlers read it is not established. It is forty lines, built from the same list as the sitemap, and its rules section says the things a model most often gets wrong about this site: a blank is not a zero, there is no overall rank, a press figure is not a disclosure.

The accuracy pass this module: `architecture.md` said `proxy.ts` "still reads `SITE_PUBLIC` itself". It no longer does, and the discoverability entry now names all three places and the one function.

## Lane 40a: the public change log (2026-12-27, Claude build; the owner merges the migration)

Plan: `plans/lane-40-changelog.md`. The changelog page needs something to read. `audit_log` has every change and cannot be it: it stores whole rows as JSON, including fields that were never public, and it is closed to the public on purpose. Migration 0023 adds `public_changes`, a narrow log written by four triggers that each name the columns they copy.

The decision that took longest was foreign keys, and the answer is none. The first sketch gave the log a foreign key to `companies`. Deleting a company cascades to its figures; each figure's delete fires the trigger; the trigger writes a "removed" entry pointing at the company that is being deleted; the constraint fails and the delete with it. A log that can block the write it describes is worse than no log. The ids are plain columns, and the page will join leniently.

What counts as one change follows what a reader would say, not what the row did. A new figure for a new date is one "updated" entry; the date and the source that moved with it are on that entry and do not add two more. A number changed under the same date is "corrected". A note edit writes nothing, since notes are shown in full on the page already and change often. For snapshots the plan first said insert only; Codex pointed out that the admin editor corrects snapshots in place and the scoreboard reads the corrected row, so updates are logged, one entry per figure that moved.

`hidden` is the one column that is not a copy of something. The fix route and the tests will write entries nobody needs to read, and a slip corrected a minute later does not belong in public forever. The owner can hide an entry; nobody can delete or forge one through the API, and a test tries.

The migration was run against an in-memory Postgres (PGlite, installed outside the repo, not a dependency) with all 22 migrations before it, then the acceptance tests, then twice more to check it is safe to rerun, then as the `anon` role to check what the public can do. Two mistakes in the first draft of the test surfaced there and not on staging: it assumed a seeded program, and it left that program behind.

Nothing reads the table yet. Lane 40b builds the page once the owner has merged this and the production workflow has applied it. `lib/supabase/types.ts` gains the table in 40b.

The accuracy pass this module: the RLS summary in `architecture.md` listed the tables with special rules and would have been wrong the moment this merged; `public_changes` is added there with its rule.

## Lane 40b: the changelog page (2026-12-27, Claude build)

Plan: `plans/lane-40-changelog.md`. The owner merged 0023 from his phone at 8:04pm Pacific; the production run applied it and the six row counts it checks did not move. This is the page that reads the table.

The log is hours old and holds almost nothing, so the page had to be honest about being short. It names the day the log began and says nothing earlier is listed. An empty log is one sentence, not an empty page.

`buildChangelog` is pure and takes lookups as plain maps. The table has no foreign keys, so there is nothing to join: the reader fetches companies, programs, sources and the earnings index separately, and an id that matches nothing leaves a blank ("an operator no longer on file", "source not on file"). A test feeds it ids that point nowhere.

Quotes are grouped per document, per company quoted about, per day. The first version grouped per document only and labeled the line with the first row's company, which would have filed Tesla's quotes from an Uber call under whichever company happened to come first.

The plan said a changed cell gets a "new" mark. The word is "changed": a correction to a figure from August is not new. The mark is strict about what earns it. The log must hold the very figure the cell shows, same number and same date. Without that, entering an older reading late (a backfilled fleet count from October) would mark the cell while the figure a reader sees had not moved.

Codex caught two things in the first draft. It printed the numbers of a figure that has no source: the admin snapshot editor allows an empty source, the trigger logs the change regardless, and the scoreboard withholds exactly those figures. The changelog would have been the one page where an unsourced number was public. It now lists that a figure changed, says it has no source on file, and shows no number. And the scoreboard's mark was computed from the page's newest 400 entries of every kind, so one earnings backfill would have erased every mark. The homepage now makes its own read: figure rows only, all of them in the window, paged, and it throws before it would mark the table from a partial read.

The methodology's version and rule log live in code, not in the editable text. A rule change is a change to how the site behaves, which is a pull request, and the entry ships with it. Version 1.0 is dated the day the changelog began and says only that; I did not reconstruct earlier rule changes from memory of the plans.

The accuracy pass this module: `architecture.md` said nothing reads `public_changes` and that it is not in the types file. Both stopped being true here.

## Lane 38b: citations on figures and earnings documents (2026-12-27, Claude build)

Plan: `plans/lane-38-data-download.md`, the second half. Lane 38a shipped the files and one citation for the dataset. This puts a citation where a single number or a single document is: under each figure on an operator's page, and at the foot of each earnings permalink.

A citation leaves the page. Someone pastes it into a memo and the tier label that sat beside the number is gone. So the tier is inside the sentence: a press figure reads "reported by press, not stated by the company". The first wording was just "press", which a reader skimming a footnote would not weigh.

The same reasoning caught a second thing, and Codex caught it, not me. The first draft used the reviewed caveat only to put a + or a ~ on the number and dropped the scope entirely. A US-only fleet would have been cited as the fleet, and Waymo's "rides" (which the source never calls paid) as paid rides per week with nothing said. The citation now carries the scope, the caveat in full and the supervision note, the same qualifiers the page shows beside the figure.

The scoreboard cell was left alone. It is the most tested component on the site and the live check reads it; a copy button inside a hover panel would also be unreachable on a phone. Each figure's citation lives on the operator's page under a "Cite" disclosure, each figure there has an anchor the citation links to, and one line under the scoreboard says so. The disclosure is a `details` element, so it opens and the text can be selected with JavaScript off.

A withheld figure is never cited and the test checks that its number appears nowhere in the rendered page. A document with no approved quotes is cited as "listed", not as "quotes checked", because nothing was.

The accuracy pass this module: nothing found wrong; the scoreboard's intro already said each date links to its source, which is still true.

## Lane 39b: figures in the page as text (2026-12-27, Claude build)

Plan: `plans/lane-39-machine-readable.md`, the second half. Three charts and two maps draw in the browser, so what they show was in no page's HTML: a reader without JavaScript, a screen reader and a language model got an empty box. Each now has its values on the page as text, under a "Show the figures" disclosure, so the page looks the same until it is opened.

The rule is in `AGENTS.md` now, under Data principles, and it is enforced the way this repo enforces things: a test reads the file tree. Any component that imports a drawing library must be in `lib/chart-tables.ts` beside the server component that carries its values, and any file that renders the chart must render the text. A new chart fails the suite until it has a table.

The maps were going to be a check ("is every city on this map already text on this page?") and became a list. The check needs the page's data, which a test does not have; a list handed the same array as the map cannot disagree with it. The cost is one more disclosure line under each map.

One known gap is now visible as text and is said out loud. Waymo's California quarters carry no per-quarter filing link (the handoff lists this). The tables print those figures unlinked with a line saying the links are not on file. The Zoox deep dive already charts only quarters whose filing is linked, in its own table, and is registered as such.

The accuracy pass this module: `AGENTS.md` said "Tooltips everywhere" and "Research over dashboard" and nothing about a figure having to be readable without the chart. The new principle sits between them.

## Lane 41a: the subscribers tables (2026-12-27, Claude build; the owner merges the migration)

Plan: `plans/lane-41-subscribe.md`. The owner chose tonight to build the subscribe box now and keep it hidden until his domain and Resend key exist. This is the schema half: two tables, nothing reading or writing them yet.

`subscribers` is the first table on the site that holds personal data, and it is closed harder than anything else here. The other closed tables have admin policies. This one has none: with row level security on and no policy, the API refuses everyone, and only server code with the service role can touch a row. The admin page will show counts, read on the server, so not even the owner's own browser session can list addresses. `check-policies.sql` now expects an empty policy list for both tables and fails if one is ever added; a one-word fix there made that possible, because the script compared against null for an empty list.

The plan called for `citext`. The table stores the address lowercased and trimmed and a check constraint refuses anything else, so the rule lives in the table and no extension is needed.

The per-IP limit needs to remember clients, and remembering addresses to protect a table of addresses would be a poor trade. `subscribe_attempts` keeps a salted hash and a time, and its rows are pruned after a day.

Tested the same way as 0023: all 23 earlier migrations in an in-memory Postgres, then this one twice, then the acceptance tests as the `anon` role and as a signed-in user against a real row, then with a stray policy added to confirm the test fails.

The accuracy pass this module: `architecture.md` described two kinds of table, public-read and admin-gated. There are three now and it says so.

## Lane 36a: the Texas DMV reader (2026-12-27, Claude build)

Plan: `plans/lane-36-texas-dmv.md`. The owner approved the series this afternoon and a PDF package this evening. The Texas DMV posts a one-page PDF every two weeks or so: a company per row, and how many automated vehicles it has authorized in the state.

A PDF has no table in it, only text at coordinates. Reading it line by line breaks on the one thing this report does: a long company name wraps onto two lines and its count is set between them, level with neither. So the parser works from position. Every number in the right-hand column is a row, and every piece of text on the left belongs to the number nearest to it in height.

That is a heuristic, and a heuristic that publishes a regulator's figures unreviewed needs a hard check behind it. The report supplies one: it prints its own totals. A reading is accepted only if it found exactly the stated number of companies and their counts add up to the stated number of vehicles. A row missed, doubled or misread changes one or the other, and the whole report is refused. For December 14 that means 18 rows summing to 4,678 or nothing.

The number is not a fleet size and the code does not let it become one. It is its own metric, scoped to Texas, tier regulatory, with a note saying it counts authorizations. Tesla's went from 1,306 to 2,295 in four weeks, which is a fact about paperwork, not about cars on the road.

`attribution` has no value for a regulator, and I did not add one: `schema.md` already says a regulatory row gets its tier by setting it explicitly. A migration to add a fifth attribution would have been tidier and would have put one more merge on the owner for no change a reader can see.

I could not download the PDF from this environment. I read the December 14 report in a browser, and the test builds real PDF bytes laid out like it (wrapped name included) and reads them back through the same library. The first real proof is the dry run: the workflow can read and print without writing, and the plan says to compare that log with the four reports before the first real run.

The accuracy pass this module: `lib/job-health.ts` said its job names are the workflow file names; `scrape-txdmv` follows that, and a test now holds the workflow, the heartbeat name and the health entry together.

Codex review of pull request 134 found two things, both right.

The first draft threw the PDF away after reading it. `AGENTS.md` says raw documents go to Storage so extraction can be re-run, and for this source it matters more than for most: the state replaces these files, so without a copy a published figure could not be checked against the document it came from. Each file is now saved before anything is read from it, the source row links the copy, and the key carries the file's hash so a replaced report does not overwrite the old one.

The second: "which reports are done" was answered by "which have a source row", and the source row is written before the figures. A write failing halfway left a report that looked done forever, with a company missing from it. Finished is now a mark of its own, set after the last figure. The test replays Codex's case: two reports, one write fails, and the next run goes back for it.

I had treated the reconcile check as the whole safety story. It protects what is read. It said nothing about what happens after.

## Lane 40c: the changelog feed (2026-12-27, Claude build)

Plan: `plans/lane-40-changelog.md`, part 40c. The roadmap had this for the week after launch. It was small and waiting on nobody, so it went in now: `/changelog/feed.xml`, the newest 100 changes as an Atom feed.

The one design rule: the feed is the page in another form. It is built from the same read and the same function that builds the page, and only the last step differs. That matters most for the rule Codex caught on the page itself (pull request 129): a figure with no source on file is listed without its numbers. Had the feed been built from the table directly, it would have been a second place to forget that.

Entry ids were the other decision. A feed reader decides what is new by id. The obvious id is the entry's address, and the site's address will change when the owner connects a domain, which would show every past change as new to every subscriber on that day. The ids are tag URIs and the log rows' own ids, which do not move.

There is no XML library in the project and I did not ask for one. The document is assembled as text with one escaping function, and the test reads it back with a small strict checker (tags balanced, no bare ampersand, attributes quoted) against rows that try to break it, including a program name containing a closing tag.

The site check now reads the feed by name. A feed that stops parsing fails silently for every subscriber at once, and no page looks any different, which is the kind of failure this check exists for.

Accuracy pass: `lib/checks/live-site.ts` said the machine files were three; a test asserted "three files" by listing them. Both now list four.

Codex review of pull request 135 found that the grouped line (quotes approved for one document on one day) took its feed id from the newest row in the group. Approve one more quote that afternoon and the id changes: every subscriber gets a second entry saying "2 quotes" beside the one saying "1 quote". The id is now made from what the line gathers. I had written "ids never change" in the plan and tested it against the site's address moving; I had not tested it against the data moving.

## Fix: source titles that are placeholders (2026-12-27, Claude build)

Plan: `plans/fix-source-titles.md`. Eleven sources on `/methodology/sources` read "Publisher, 2026-11-12". A script filed them that way when it had an address and a date and no headline, and nothing went back for the headline. Since lane 38 the same text is the title in every citation and in the data files, so it stopped being cosmetic.

I read each page for its headline. Ten could be read. The eleventh (Drive Tesla Canada) would not open, and it keeps its placeholder: the address contains most of a headline, and a headline rebuilt from an address is a guess.

Two of the ten have headlines too long to be a title (a four-clause results headline, and a headline with a second sentence). The WeRide one is titled as what it is plus its first clause, word for word. The Motley Fool one is given in full.

The fix route could not do this. It can change a note or a summary; it had no way to touch a source. Every earlier widening of that route cites the owner's decision, and a test lists exactly what the script may write so that a new write cannot slip in. I first wrote this up as waiting on his yes, then found the yes already on file: the project handoff lists this work, operation included, under what he approved on December 27. The test's comment cites it.

## Lane 36b: the Texas count on the pages (2026-12-27, Claude build)

Plan: `plans/lane-36-texas-dmv.md`, part 36b. Built before the reader's first real run, against rows shaped like the four reports already published, because the reader's pull request was waiting on a merge and this was not.

The figure is useful for exactly one reason: Texas counts every operator the same way, every two weeks. Tesla tells no one its fleet size; Texas says Tesla holds 2,295 authorizations and Waymo 1,535. The risk is the same fact: it is the easiest number on the site to misread as a fleet. So the caveat is one sentence in one constant, used by all three forms of the figure, and a test counts that it appears three times in the component.

The owner chose "show both" under Tesla's fleet cell: the press figure (300+ Cybercabs in Austin) and the Texas count, each labeled. The scoreboard shows the Texas line only under an empty cell. The data files carry it for every operator that has one, Waymo included, as a row with its own status. That is a deliberate difference between the page and the files: a second number in a filled cell reads as a disagreement to a person, and a statused row does not to a program.

On /fleet the comparison first had report links only in its header. The live check requires a source link in every row that holds a figure on that page, and it would have failed on the first deploy. Each number now links to its report, which is the site's rule anyway. The test strips the links and confirms the check then fails.

The reader has since run (the evening of December 27): a dry run read all four published reports, each reconciling with its own totals and matching the counts read by hand earlier (Tesla 1,080, 1,306 and 2,295; Waymo 1,259, 1,321 and 1,535; Zoox 63, 63 and 85), and the real run then stored 24 figures, six companies in four reports. Not verified until this is deployed: these pages against those stored rows.

## Fix: the fleet page said regulator counts were not shown (2026-12-27, Claude build)

Found by looking at the live `/fleet` page after lane 36b deployed. The page's introduction still read "Regulator registrations are not shown yet", three screens above a new table of exactly that. Lane 36b added the section and did not reread the page it was adding to. The sentence now says the regulator's count is shown separately at the foot of the page, links to it, and says it is not a fleet size and not part of the table. The older fleet test had pinned the old sentence word for word, which is how a stale line survives a green test run; it now pins the new claim.

Checked on the same visit, with real data: the homepage shows both lines under Tesla's fleet cell (300+ Cybercabs in Austin, press; 2,295 authorized in Texas, regulator), Tesla is still "1 of 4 disclosed", and the `/fleet` comparison matches the reader's log for all six companies in all four reports.

## Lane 41b: the subscribe box, hidden (2026-12-27, Claude build)

Plan: `plans/lane-41-subscribe.md`. The owner chose to have the box built now and kept hidden until his domain, mailing address and Resend key exist. This is that: a form in the footer of every page, a confirmation email, confirm and unsubscribe pages, a one-click unsubscribe address for mail programs, and a counts-only admin page. Nothing shows and nothing can send until four settings are in place.

Every rule is in one file with no I/O (`lib/subscribe.ts`): the database, the sender and the clock are handed in. That is what let the plan's tests be written against behaviour (what row exists, what was sent, what the caller was told) instead of against mocks of a database client.

Three decisions went past the plan.

The plan said tokenized confirm and unsubscribe routes. A route that acts when its address is opened is acted on by every corporate mail scanner that opens links to check them. So both links open a page with one button, and the standard one-click header points at a separate address that only acts on a POST.

The plan's switch was one setting. A switch thrown on a Sunday night before the key is saved would put a form on every page that fails for every visitor. The box is open only when the switch and everything a send needs are all present, and the admin page lists what is missing by name.

The owner approved a Resend package. Sending one email is one HTTPS request, so there is no package.

What I could not do: send a real email, or click a real link. There is no key and no domain. The tests cover the logic with a fake sender, and the Vercel preview proves it compiles. The first real proof is the owner signing up on his phone once the four settings exist, and the launch checklist says so. I also could not run a production build here (the font download is blocked in this environment), so the preview build is the build check.

One number for the owner: Resend's free plan stops at 100 emails a day. If launch day brings more sign-ups than that, the rest are told to try again later. Nothing is lost, and the paid plan has no daily limit.

Accuracy pass: the launch checklist said the subscribe box was "not started" and the key should be set "in Vercel and GitHub". It is built, and only Vercel needs the key; both lines are corrected.

Codex review of pull request 137 found that the one-confirmation-an-hour rule was a read followed by a write: two sign-ups for one address arriving together both read "nothing sent lately" and both sent. On the free plan's 100 emails a day that is also a way to burn the allowance. The right to send is now claimed in the database in a single conditional update before the email goes, and given back if the send fails. The test fires five sign-ups at once and counts one email. Writing it showed my fake store allowed two rows for one address, which the real table refuses; the fake now behaves like the table.

Second round on pull request 137. Giving the claim back after a failed send was right when the send was refused and wrong when it was merely unanswered: a timeout after the service had accepted the email, then a retry with a new key, is two emails. The key was built from the clock. It is now built from what is stored (the row, its link, the send before it), so a retry names the same confirmation and the service drops it, and the key changes only when a send succeeds or the link is replaced. This rests on Resend's documented behaviour: a key is remembered for 24 hours and an email already sent under it is not sent again. Its docs do not say what happens to a key whose first request was refused. If the service were to replay that refusal, a person refused once (say, past the daily limit) would stay refused under that key for up to a day. That cannot be tested without a key, so it is on the list for the owner's first real sign-up: one refused send, then a retry.

Third round on pull request 137: the confirm step read the row by its token and then wrote by its id. Leave and sign up again inside that gap and the old link confirms the new sign-up. The token is now part of the write's own condition. Three rounds, one lesson each time: on this table every rule has to be in the statement that writes, because a rule checked in a read before it is only true for the moment of the read.

Fourth round: the claim was atomic, but the email was still built from the row read before it. I had noticed that gap while auditing after round three and judged it harmless, which was wrong: the person gets a dead link and cannot ask for another for an hour. The claim now returns the row it wrote and the email is built from that.

## Lane 42a: the voice guide and page openings (2026-12-27, Claude build)

Plan: `plans/lane-42-voice.md`; guide: `plans/voice.md`. The owner asked for the site's wording to be rewritten with Ben Thompson as the coach and supplied five of his pieces. He also said what not to take: this is a data site, so no essays. His choices: the takeaway first on every page, no speaker, all four areas of the site, shipped page by page.

What was taken from the samples is habit, not style. He puts the point first. He never leaves a number without the thing to compare it to. He names an idea once and keeps the word. What was left out is his length, his first person, his dashes, and the reversal ("it was not X, it was Y"), which the owner dislikes.

The decision that shaped the build: a takeaway written by hand goes stale the day a figure changes, and a stale first sentence on a scoreboard is worse than none. So each page's first sentences are computed from the data the page already loads (`lib/takeaways.ts`). The homepage reads the leader from the table; the code holds no operator's name, and a test checks that. The fixed lines moved to one file (`lib/page-copy.ts`) so the wording can be read and changed in one place.

The guide's mechanical rules are a checker (`lib/voice.ts`) and a test. It runs the computed sentences across more than 500 inputs. That found two things on its first run: a third sentence I had not budgeted for, and "One of the other three disclose", a verb that did not agree. The checker cannot tell whether a sentence is good; it keeps the exact rules from eroding.

Three older tests pinned sentences that moved; each now checks the same promise at its new home. One line was added to AGENTS.md under Style and voice, pointing at the guide.

Not in this pull request: the deep dive, landscape and methodology drafts and the small print. Two of those drafts are out of date since the Texas series landed (they say Texas publishes nothing comparable and that regulator data is not shown). They are corrected in 42b and 42c. Nothing the owner wrote in Admin is touched by any of this.

Codex review of pull request 140 found two sentences that said more than the data. The earnings sentence worked out "silent" documents by subtraction, so a document that had not been read, or was read and had nothing published, could be called silent, and one unread document produced "all documents say something". The fleet sentence called every figure outside company and regulator a press figure, including a community estimate. Both now count each state by name: documents by their own four states, fleet figures by press and community apart. Nothing is a remainder. Rewording the fleet sentence for the extra kind put it over the guide's budget, which the check caught, so it was rewritten shorter ("Of six operators, three have a company or regulator figure, one only a press figure and two none.").

Second round on pull request 140, the same lesson twice more. The fleet sentence said an operator "states" the largest fleet, when the leading figure can be a regulator's count; it now names who stands behind it, in the same words as the evidence column ("company" or "regulator"). The earnings sentence said a document with no matching passage has "no passage about" robotaxis, when an older reading searched only for Waymo and Other Bets; it now says "no passage that matched the search", and the line under it says documents are stored whole and searched, which is what happens. A first sentence is a claim, and each one has to be no wider than the column it summarises.

Third round: "the largest fleet on file" was false whenever a press or community figure on the same page was larger, since those are never ordered against company figures. The sentence now opens "Among company and regulator figures".

After the second round I read the other four sentences for the same fault before asking again. Three were wider than their data. The cities sentence now says operators "confirmed as carrying public riders", because its count leaves out press reports. The changelog sentence says changes "logged", because edits to wording are not logged, and for its first 30 days it says "since the log began" in place of "in the last 30 days". The data sentence says "cells marked not disclosed" in place of "blanks", the site's own term.

## Lane 42b: voice pass on deep dives, landscape and small print (2026-12-27, Claude build)

Plan: `plans/lane-42-voice.md`. The second of three. The drafts for the Waymo, Tesla and Zoox deep dives and the three landscape essays were rewritten to the guide: the point first, shorter sentences, no reversal. Every figure, date and named fact in them is unchanged. Nothing the owner wrote in Admin is touched; these are the drafts the site shows where he has not written his own.

How the small print was chosen: a throwaway script read every sentence in the public pages and components and ran the checker over it. It flagged nine places in pages and a dozen glossary entries (over-long sentences, one "we", one "our", "actually" three times, one reversal, one question). Those were rewritten. The rest of the small print was read and left alone, because it was already short. The check now also covers the drafts, the glossary and the Texas caveat, so they stay that way.

Reading every sentence turned up five that were no longer true, which matters more than their style:

- The Tesla deep dive said "Texas and Florida publish no comparable series". Texas now publishes authorized vehicle counts, shown on this site. It says Texas publishes those counts and no trip counts.
- The landscape note on Tesla said the same of both states. It now says neither publishes trip counts.
- A document page said "Every extracted statement was accepted or rejected by hand". Verified quotes have been approved by rule since automatic publishing. It says "published or turned down".
- The glossary entry for Other Bets said analysts estimate Waymo's financials by subtraction and "This site does exactly that". Nothing in the code does, and the methodology says nothing is estimated. It now says the site makes no such estimate.
- The glossary entry for fleet said "Waymo has not disclosed precise fleet counts; estimates are derived from permit filings". The scoreboard carries a company figure for Waymo's fleet. The sentence is replaced with how operators count differently.

The checker read "Jaguar I-PACE" as a speaker. A hyphen beside the word now rules it out, with a test.

Left for 42c: the methodology draft (its "What is not here yet" still says regulator data is not shown) and the two earnings drafts, one of which still says every quote is "checked again by a human before it was published".

## Lane 42c: voice pass on the reference pages (2026-12-27, Claude build)

Plan: `plans/lane-42-voice.md`. The last of three: the methodology draft, the two longer drafts on the earnings page, and the one-line states a document can be in.

Most of this pull request is correction. These pages describe how the site works, and the site changed under them.

- The methodology's "What is not here yet" said regulator records are not shown. Texas counts are. It has a short "Regulator data" section naming the two series that are shown and where, and the list of what is missing is now only what is missing.
- The earnings method draft said "Quotes are approved by hand, one at a time" and that only paid rides and total trips publish by rule, never city or fleet counts. Since lanes 10 and 16, verified quotes publish by rule, and a company's figure for any of the four measures publishes when two models agree. The draft says that, in the methodology's own words, and links to it.
- The Alphabet introduction said every quote was "checked again by a human before it was published". That sentence is gone.
- A document that had not been read yet said nothing would publish "until a human has checked it". It says "Stored, not yet read."
- A document with no matching passage said it had "no passage mentioning Waymo or Other Bets", on every filer's documents, including Tesla's and Baidu's. It says "No passage in this document matched the search", which is true of an old reading and a new one.

The two earnings drafts moved from the page file to `lib/page-copy.ts` so the check can read them. They are shown only while the matching Site content row is empty, as before. If a row holds the old text, the live page still shows it: this pull request cannot and does not change what is stored.

The checker treated a heading as the start of the next sentence, which inflated counts in the methodology. A heading or list item is now its own sentence.

Left alone on purpose: the subscribe pages, the privacy lines and the data page's reading rules. Read against the guide, they were already short, had no speaker, and each said one thing.

Codex review of pull request 142: my fix for headings split on every line break, so a 30-word sentence wrapped onto two lines would have passed the 28-word limit. That loosened the check while fixing it. Headings and list items are now their own blocks, a blank line ends a paragraph, and a single line break inside a paragraph or list item is read as a space. A test wraps a 30-word sentence both ways and expects it to fail.

## Lane 42d: one line found on the live look (2026-12-28, Claude build)

After the three voice pull requests merged I read the changed pages in a browser. The headline of a Tesla document with nothing found now read "No passage in this document matched the search", and four lines below it the provenance still read "no Waymo or Other Bets passages found in the document". The same stale claim in a second place, which the first fix did not reach because it is a string inside the page and not the shared line. It is now one function: the first reading (schema v1) searched only for Waymo and Other Bets and still says so; every later reading says "no passage in the document matched the search".

## Lane 43a: short source dates and new-tab source links (2026-12-28, Claude build)

Plan: `plans/lane-43-maps-and-financials.md`. The owner asked for the scoreboard's source dates to read month and year, and for a source link to open a new tab.

The date under a scoreboard figure is its source link, so shortening it shortens the link. "Dec 22, 2026" became "Dec 2026". The day is not dropped from the site: the tooltip on the number still gives the full date, and I added the full date to the tooltips of the two lines under a fleet cell, which did not have it.

He asked about the scoreboard. I applied the new tab to every link that leaves the site, on every public page. Fourteen source links stayed in the same tab and nineteen already opened a new one, with no rule behind which did which. One rule is easier to learn than two. Links inside the site still stay in the tab. Links in text he writes in Admin follow the same rule by their address.

A test reads every `<a>` in the public pages from the source and fails if one that leaves lacks the pair. It treats any address it cannot prove is internal as leaving, so a new source link cannot be added without it.

Left as they were: full dates on the operator pages, the fleet page and the changelog, and the sentence on the homepage that gives the date range of the figures.

## Lane 43b: Waymo's announced cities on the map (2026-12-28, Claude build)

Plan: `plans/lane-43-maps-and-financials.md`. The owner pointed at Waymo's own rides page: it lists cities as "Up Next" that were not on the Waymo map, and he wants them shaded.

What the page says, read in a browser on 2026-12-28: fifteen cities under "Serving Riders In" and seventeen under "Up Next". Of the seventeen, three were already on file as announced, each from Waymo's own post (Detroit, Sacramento, Washington DC). The other fourteen are in `data/cities/2026-12-up-next.json`: Baltimore, Boston, Charlotte, Chicago, London, Minneapolis, New Orleans, New York, Philadelphia, Pittsburgh, Portland, Seattle, St. Louis and Tokyo.

Two reasons they were missing from the map, and both needed a change:

1. They were not on file. The city status route could create a row only in a metro area some operator was already on file for, by copying it. Chicago has no such row. An entry can now state its own metro area, country and coordinates. The route still fetches the page and confirms the evidence before it writes: here, that the city is an entry of the HTML list directly under the heading "Up Next". A test lays a page out the way Waymo's was and checks that Dallas, which Waymo serves and which is on the page twice, is not confirmed as upcoming.
2. The Waymo map dropped any city with no launch date. It now draws an announced city as a small hollow marker, and the state takes the lightest shade, which the landscape map already did.

Three rules in the route were adjusted to read Waymo's list, each narrowly. A list item names its city across punctuation ("Chicago, IL" names Chicago). A quote may be a list's heading when a list item is given, with a floor of six characters and two words; a quote that stands alone still needs twenty. And `create` takes exactly one of `metro_like` and `place`.

An announced city is not a city live. The scoreboard, the city ranking and the Waymo page's "cities served" all count public and waitlist statuses only; a test pins each. One line did read wrongly once these rows exist: the cities index says "1 on record, 1 confirmed" for a city Waymo has only announced. It now adds "none carrying riders yet".

The coordinates are city centres, a point for the marker. No service area is claimed.

Not done here: the rows are not in the database until the "Update city status sources" workflow runs on this file after merge, dry run first. London and Tokyo are plotted but sit outside the map's opening view, so the sentence above the map names them.

The first dry run against Waymo's live page failed all fourteen, usefully: "the quote is too short to prove anything". That message is from the quote check shared with the review pipeline, which refuses anything under ten characters, and "Up Next" is seven. I did not lower that floor. A heading is now confirmed by a second list check that is stricter than the one a sentence gets: the heading must be the whole of the text block directly above the list, where a sentence only has to be in that block. A test shows the shared check still refusing "Up Next", and shows the same words inside a longer sentence passing the old check and failing the new one.

Found before any row was written, while reading the landscape map for the next lane: that page reads Waymo's cities by company and everyone else's by program, and joins the two lists. Waymo's old rows have no program. A row the route creates is given one. So each of the fourteen would have come back from both readers and been drawn twice, with two lines in the list under the map. The page now joins the lists by row id.

Codex review of pull request 145, two findings, both right. First, the map counted any row marked announced and called it a city "Waymo has announced", including one typed into the admin with no source. An announced city is now drawn only with a source, a date and a company or regulator tier; anything less is left off the map and out of the count. Second, and it would have stalled the write: when a source already has a stored copy, the entry must also be found in that copy, and that branch still used the shared quote check alone. All fourteen entries share one source, so the first would have been written and the other thirteen refused. Today's page and the stored copy now go through one function, `confirmOnPage`.

After lane 43b merged, the "Update city status sources" workflow wrote the fourteen rows: 14 updated, 0 already in place, 0 skipped. Each was confirmed on Waymo's live page in that run before it was written.

## Lane 43c: maps on the Tesla and Zoox deep dives (2026-12-28, Claude build)

Plan: `plans/lane-43-maps-and-financials.md`. The owner asked for a Mapbox map on the Tesla and Zoox deep dives, similar to Waymo's.

Similar, and not the same, for one reason. Waymo's map draws a circle sized to each city's disclosed service area. No service area for Tesla or Zoox is on file with a source, and a circle of a size I chose would be a figure nobody stated. So these maps are markers and state shading, which is what the landscape map does for the same reason.

The map plots the city records the page already counts in its sentences: a source, a date and a tier, or the city is not drawn. Marker shape is the status. Colour is who drives: the operator's ink, or gray for a city where a person drives every car. That matters on Tesla's map. Its Bay Area service is open to the public with a human at the wheel, and without the rule California would take the same shade as Texas. A test runs the shading on two stand-in states and checks that Texas is shaded and California is not.

One thing I could not see from here: which rows have coordinates. Rows the city route created from another row (San Antonio and Fort Worth for Tesla) took a metro area and no point. So a row with no point is placed at its city's centre from a short table in the code, and a city in neither place is named under the map. Nothing is dropped without a word.

The sentence above the map is written from the plotted cities, and the list under it gives each city with its status and its evidence, so the map's content is in the page as text.

Not looked at yet in a browser: that comes after merge. Not done: a click on a marker does not open the city's page.

Review, round 1 (Codex, one finding, fixed). A waitlist or employee city was drawn as a filled dot, while the legend shows it as a ring, so a reader could not tell it from a city open to the public. Only a public city is filled now; a limited one is a thick ring and an announced one a thin ring, as the legend says. A test pins the two paint rules beside the legend's two borders.

## Lane 43d: the Waymo revenue build (2026-12-28, Claude build)

The first model on the site, at `/waymo/financials`, linked from the weekly rides section of `/waymo`. Kyle's answers: quarterly and annual; a straight line between disclosures, marked as a model; $20 a ride, and the reader can change it; a revenue build only, with no Other Bets comparison and no costs.

What it stands on. Only weekly paid ride counts that Waymo or Alphabet stated, each with a source on file. A count from the press or an investor letter is listed under "Not used" with the reason. The read is by Waymo's company id.

The arithmetic. The weekly pace between two disclosures is the straight line between them. Rides in a quarter are the area under that line. Nothing is modelled before the first disclosure or after the latest, so the first and last quarters are part quarters and say so ("Q4 2026, to Dec 22"). Revenue is rides times the fare. The run rate in the opening sentence is the latest disclosed count times 52 times the fare.

The three marks. A disclosed count is a link to its source with its date. The fare is an input labelled "assumption". Every other number sits in a column headed "model" and is never bold.

Kept apart from the record. AGENTS.md has a new data principle, the methodology a "Models" section, and the rule log a version 1.1. A test fails if the scoreboard, the data files, the changelog, the fleet or city pages or the computed takeaways import the model.

The fare. Waymo discloses none. The page says $20 is the site's assumption and gives no rationale, because none was supplied; inventing one would be writing a source that does not exist. Open for Kyle: a sentence of his own on why $20.

Found while testing: the download rounded revenue from unrounded rides, so its revenue column did not equal its rides column times its fare column. It is worked from the rides as written now.

Not done: a monthly view, a chart of the build, a fare that differs by year, anything from Alphabet's segment table.

Self-audit before review (two changes). The earliest count on file, 10,000 a week in August 2023, carries a note that San Francisco rides were not yet charged, and the build multiplies every count by a fare. The count is still used; a note on file that says the rides were not all paid is now shown beside its count on the page and in the download, and the method says the build treats every count as paid. Only that kind of note is shown, because other notes on these rows describe the record on the day they were written and go stale. Second, a company figure whose tier was set by hand to a press report was listed as "not stated by Waymo or Alphabet", which is wrong; it has its own reason now. The sentence "Several counts were stated as floors" counted something the data does not mark, and was replaced by the rule itself.

Review, round 1 (Codex, one finding, fixed, and two more found while fixing it). The live site check follows download links and held every `.csv` to the scoreboard file's header, so the build's file would have failed the check on every run. The check has rules for the model file now: the header the build writes, whole rows, a readable period, positive values, and revenue equal to rides times the fare. The scoreboard file's rules are unchanged. Found beside it: a latest count dated on a quarter's first day was in no row of the quarter table, and is now listed in the last row with its date; two counts dated the same day were drawn as a slope across the next stretch, and are a step now.

Review, round 1, the other finding (Codex, P1, taken in full). Flagging the August 2023 count was not enough: a revenue build that multiplies a count including free rides by a fare has put a price on rides nobody paid for. The count is not used now. It is listed under "Not used" with the note on file, and the build starts at the first count of paid rides, June 25, 2024 on the seeded rows. This replaces the "still used, note shown beside it" choice in the self-audit above. A pushed commit also went out with one test red (the link test could not read a download link written as a constant); the link is written out again and the test is green.

## Lane 44: the revenue build as a statement, and brand colors (2026-12-28, Claude build)

Two asks from Kyle after he saw lane 43 live. Plan: `plans/lane-44-statement-and-colors.md`.

The revenue build is one table now, laid out as an income statement: a column for each quarter, oldest on the left, each year's total in a tinted column after its last quarter, and a row for each line of the build. Rides are in thousands and dollars in millions, said once. The revenue line is ruled above and twice below. The line names stay pinned while the periods scroll, and the table opens on the latest period. The fields and the arithmetic did not change.

Looked at before review, for the first time in this project: a local dev server with a throwaway fixture page, photographed with the workspace's own Chrome at desktop and phone widths. Two things were found that way and fixed. On a phone the label column left room for two periods; it is narrower and three show. The rules between rows stepped by a pixel where the pinned column met the scrolling cells, because the small lines had a fractional line height; they carry a whole-pixel one now. The fixture page and the `.next` folder were removed before the commit.

Operator colors moved into one file, `lib/operator-colors.ts`, and toward each brand: Waymo blue, Zoox green-teal, Uber black, Avride purple, WeRide teal, Apollo Go blue, Pony.ai dark blue, May Mobility green, DiDi orange. Tesla's red is unchanged. The file says which were checked and which were not. Three were checked against published listings (Waymo, WeRide, and Zoox's logo guide); the rest are from memory or Kyle's recollection. Avride and Apollo Go, and Zoox and WeRide, were first too close to tell apart; each pair was moved and a test now holds every pair 25 apart in CIE Lab.

Not seen: the recolored maps drawn. The cloud browser has no WebGL.

Review, round 1 (Codex, one finding, fixed). The date under a stated count dropped its year, since the column's heading gives it. A latest count dated on a quarter's first day sits in the column before, so a count of January 1, 2026 showed in "Q4 2025" as "Jan 1". A date keeps its year when it differs from its column's.

## Lane 44b: Zoox in Amazon's orange (2026-12-28, Claude build)

Kyle's word after seeing the palette. Zoox moves from its vehicle's green-teal to Amazon's orange, `#FF9900`, on the landscape map, its legend, the CPUC chart and the Zoox deep dive map. DiDi was 28 from it in CIE Lab, inside the test's limit but close to the eye, so DiDi moves a step redder, to `#F25C2A`, 35 apart. DiDi's color was from memory either way.

## Lane 45: the landscape map (2026-12-28, Claude build)

Three asks from Kyle. Plan: `plans/lane-45-landscape-map.md`.

The map is the first section of `/landscape` after the opening, and the gap above it is smaller. Its markers are a little smaller. And no marker hides another: Waymo was under Tesla's marker in the Bay Area because both rows carry the same point, and at the opening zoom San Jose is seven pixels from San Francisco. Markers that would overlap on screen are now set side by side, or on a ring when there are three or more, and worked out again after each zoom.

Checked without a map: the function is pure and tested, and a stand-in picture of the opening view, drawn from the same function with the cities at their real coordinates, showed every operator in the Bay Area, Las Vegas, Dallas, Austin and Miami. The real map has still not been seen drawn.

## Lane 46: the deep dive maps match (2026-12-28, Claude build)

Kyle's word on the offer at the end of lane 45. The Waymo map and the Tesla and Zoox maps now use the landscape map's marker sizes and spread overlapping markers the same way, through one shared function (`spreadOnMap`), so the three cannot drift apart. On the Waymo map live and announced cities are spread together and service areas stay at their true place.

He also asked for the maps above the lists of cities on the deep dives. On `/waymo` the map was under the launch timeline and the California chart; it is now first in the Operations section. On `/tesla` and `/zoox` it was already above both city lists, so nothing moved.

Still not seen drawn. The cloud browser has no WebGL.

## Lane 47: the World view (2026-12-28, Claude build)

Kyle asked whether the landscape map should cover places outside the United States, and offered country shading. Plan: `plans/lane-47-world-view.md`. His choices: one map with a switch, and the United States as one country on the World view.

The landscape page now has one map with two views. World shades each country by the rule that shades a state, from the country code on each city row. The outlines are Natural Earth's, public domain, cut to 197 KB and fetched when the view opens.

The marker rule changed on the way. Lane 45 gave every city its own marker and set overlapping ones on a ring. On a phone the World view puts forty United States cities in sixty pixels, and a ring of forty is wider than the country. Within a group each operator now gets one marker for its cities there. A first stand-in picture showed neighbouring groups' rings landing on each other, so groups are joined until no two markers touch. The second set of pictures, four cases, had none touching.

Removed: the second map under "China and the export", replaced by a line that points to the World view.

Still not seen drawn. The cloud browser has no WebGL.

Review, round 1 (Codex, P1, taken in full). The first cut counted a "mixed" program as driverless in every country, as the state view does. Pony.ai is mixed: driverless in China, safety operators in Zagreb. Croatia came out "driverless, open to the public". Supervision is recorded per program, so nothing on file places a mixed program's driverless service in one country or another. On the World view only a program that is driverless in every market on record shades a country, and never in a human-driver city. The legend and the paragraph above the map say so. The state view is unchanged.

## Lane 48: the popup and the Waymo name (2026-12-28, Claude build)

Two asks. Plan: `plans/lane-48-popup-and-waymo-name.md`.

The landscape map's popup leads with the operator in bold; the city is the line under it.

"Waymo One" turned out to be written nowhere in the site's code: it is the display name on one program row. The fix route gets a new operation, `set_program_name`, guarded by the name it expects, and a one-fix file. The seed says "Waymo" as well. The slug stays `waymo-one`. The guard test listing the fix script's writes gains one entry.

Review, round 1 (Codex, P1, fixed). One place did write the name out: the landscape map's Waymo rows are joined by company, not by program, and carried "Waymo One" as a literal. The map, its legend and the city list would have kept the old name after the fix. That helper reads the program row's display name now, and a test fails if any file under `app`, `components` or `lib` writes "Waymo One". My first search for the name was cut off at fifty lines and missed it.

## Lane 49: latest disclosures and latest changes (2026-12-28, Claude build)

Two of the builds from Grok's second review that Kyle said to start. Plan: `plans/lane-49-home-latest.md`.

Under the homepage's scoreboard: the five newest stated figures, each as its verified quote with its document, and the five newest changelog lines with a link to the rest. Both are built from reads the site already makes for `/earnings` and `/changelog`, and both reuse those pages' own components, so neither can say something those pages do not. A direct CSV and JSON link sits under the table.

Looked at on a local fixture page at phone width before review. The rendered sections are run through the live site check's rules for `/` in a test.

A first draft swallowed a failed read and left the list out. That is the quiet failure this project has been bitten by, so a failed read throws, as the rest of the homepage does.

## Lane 49b: the two lists, tightened after the live look (2026-12-28, Claude build)

Three things the first live look showed, none of which the tests could have: the lists were correct and not useful. Two of five disclosures were revenue and capex. The heading promised the latest disclosures while the list can only hold earnings documents, so Waymo's newest figures were absent. And all five changes were one run of fourteen announced cities. The list is operating figures only, the heading says where it draws from, and a run of cities that took the same status on one day is one line. Details in `plans/lane-49-home-latest.md`.

## Lane 50a: columns for the California mileage split (2026-12-28, Claude build; the owner merges the migration)

Plan: `plans/lane-50-utilization.md`. The second outside review asked for utilization and empty miles. Before promising either I read what the regulator's file holds against what the site keeps. The monthly table the scraper has parsed since module 2.2 has fifteen columns and the scraper keeps two. Among the thirteen it drops are the three the request needs: miles waiting for a request, miles driving to a pickup, and miles with a passenger on board, as CPUC defines them in Appendix A of Decision 20-11-046. In Waymo's first quarter of 2026 they sum to the filed total within a hundredth of a mile, so the split is the total, taken apart, and not a second measure that could disagree with it.

The owner chose new columns over storing the figures as ordinary disclosed metrics. The second route needed no migration and would have written some eighty lines into the public changelog for figures nobody had changed.

Six columns, all nullable, all null for every row that exists. A null is "not on file". A check on each refuses a negative and nothing else: a zero is a real filing (a carrier with no wheelchair-accessible requests files zeros today, and a pilot could file zero waiting miles). `trips_total` is there because `rides_per_week` is the count divided by thirteen and rounded down, and miles per trip should be cut from the count the carrier filed, not from a rate this site rounded.

The waiting-time column is left out. The decision gives its unit as hours between one trip ending and the next starting, summed over vehicles. Without a count of vehicles in service the site has nothing honest to say with it, and a column should not be added for a number no page can yet explain. The raw files are archived, so it can be read later without scraping again.

Tested the same way as 0023 and 0024: all 24 earlier migrations in an in-memory Postgres with one existing row, the acceptance test run first to see it fail, then the migration twice, then the test, the policy check and the three previous migrations' tests, then as the `anon` role (reads the row, an update changes no rows). Row count and the sums of the two existing numeric columns are the same before and after.

Nothing reads or writes the columns yet. Lane 50c does both once the production workflow has applied this. `lib/supabase/types.ts` gains the columns there.

## Lane 49c: targets stay off the homepage filings list (2026-12-28, Claude build)

The list's rule was "a quote a fleet, city, ride or mile number was read from". Pony.ai's pipeline of over 4,000 vehicles is such a quote, and it sat one line under the company's fleet of 2,768 as if both were counts of cars on the road. Its Guidance label was true and too quiet. Asked on a card, the owner chose to drop targets from the list.

`operatingFigure` now refuses a quote filed as guidance, whatever number it carries. Nothing is removed from the record: the quote is on its document's page as before. The intro gains one sentence so a reader who knows the filing does not wonder where the target went.

## Lane 50b: Waymo's paid rides per vehicle per day (2026-12-28, Claude build)

Plan: `plans/lane-50-utilization.md`. The half of the utilization build that needs nothing new in the database: Waymo states a weekly paid ride count and a fleet size, and on December 22, 2026 it stated both in one post.

It is a model, though it has no assumption to change. Waymo did not state the two numbers to be divided, both are floors, and the fleet is every vehicle it counts, in service or not. So it follows the revenue build's rules: the word "model" on its line and in its first sentence, nothing bold, nothing on the scoreboard or in the data files, a methodology version (1.2).

A fleet size is set against the ride count stated the same day. Where there is none, it is set against the pace on the straight line between the counts either side, which is the revenue build's line, and that pace is marked as a model value of its own and shown to the nearest thousand. A fleet size dated before the first count or after the latest gets no figure. A nearest-count rule ("within a month") was the alternative and was not taken: it would carry a count to a date it was not stated for and call the result disclosed.

The ride counts are handed to the new read by the page, from the revenue build's own list. Two reads of the same table with two copies of the rule would drift.

Whole numbers. 925,000 over 7,000 is 18.9 a day, and the nine tenths is not known.

Seen at phone width on a local page with stand-in figures (three fleet dates, one press-reported row): the table holds three dates without scrolling at 500 pixels, and the model marks sit under the numbers they belong to. What production shows depends on which fleet rows are filed as company disclosed, so the first live look is the real check.

One existing test was re-pointed: `test-waymo-revenue.ts` pinned the methodology's current version to 1.1. It now finds version 1.1 by its number and the new test holds the current one.

Codex review found that the "Fleet sizes not used" list printed every excluded figure, including one with no source on file. Being left out of a model does not excuse a number from needing a source. The revenue build's own "Not used" list, merged in lane 43d, had the same hole. Both lists are now written by one function (`notUsedLine`): a figure with no source is named by its date and withheld, one whose date or count cannot be read is named without either, and only a sourced, readable figure is printed. No row in production is known to be in either state; the hole was in the code.

## Lane 50c: California miles with and without a passenger (2026-12-28, Claude build)

Plan: `plans/lane-50-utilization.md`. Migration 0025 was merged by the owner and applied to production by the production workflow (run 52419564299) before this was opened.

**The scraper.** It now keeps what it used to drop: the three mileages, passengers carried and passenger miles, and the exact trip count. Three decisions:

- A cell that is missing, blank or "REDACTED" is null. The existing `toNumber` turns anything unreadable into zero, which is tolerable for a trip count the run then sanity-checks and wrong for a figure whose zero means something. The new columns use their own reader.
- A quarter's figure exists only when all three months have it. Two months summed would be a smaller number filed under the quarter's name.
- Old rows fill themselves. A row with no exact trip count has not been read since the columns were added, and the run goes back for that quarter even though it would otherwise skip it. After one run no row is in that state, so this costs one pass.

Codex review caught the one unreadable cell this left alone: a month's trip count. `toNumber` reads "REDACTED" as zero, three months are still found, and the quarter's count comes out as two months' worth with three months of miles over it. A quarter with an unreadable monthly trip count now stops, as a partial filing does, before anything is archived or written. That closes the same hole in the weekly trip rate, which had it before this lane.

A figure a later read cannot find never replaces one on file. CPUC renames files and folders nearly every quarter, and a renamed column would otherwise blank a figure that had been filed and read correctly, on the two newest quarters, every week. The stored value stays and the run logs which columns it could not read again. A restated figure still replaces the stored one.

Reading the code for this turned up a way the run could have doubled the series: both reads of existing rows ignored their error and treated a failed read as an empty table, after which every quarter is "new" and is inserted. Naming a column in the select that the database does not have yet is exactly such a failure, which is why this pull request waited for the migration to be live. Both reads now stop the run.

**The page.** The filed lines are the record and are shown as filed, to the mile, each quarter's heading linking to its filing. Under a ruled total sit three derived lines. Derived is a new word on the site and deliberately not "model": nothing is assumed, a reader with the filing gets the same number. It is still not something a carrier states, so it carries its mark and stays off the scoreboard and out of the data files. Methodology 1.3 records the third kind.

A quarter is shown only if its three mileages add up to the total the same filing gives, within half a percent. In both real Waymo quarters and the real Zoox quarter kept as fixtures they agree to the cent. The check is there for the filing that one day does not.

The three shares are rounded so they read as one hundred. Rounded one at a time, Waymo's first quarter of 2026 is 57, 14 and 29, which is fine; a quarter at 54.5, 22.5 and 23 would read as 101.

Tested on the real filings: `test-cpuc-miles.ts` builds its rows by running the fixture files through the scraper's own parser and `splitColumns`, so the page is tested on what the scraper will actually store. Seen at phone width on a local page with two real quarters and stand-ins for the rest: the table opens on the newest quarter, the label column stays put, and a single-quarter table (Zoox) carries no scroll hint.

One thing in the real data to know about: Waymo's passengers per trip is 1.26 in the first quarter of 2026 and 1.58 in the second. Passenger miles jump the same way. Both are as filed. Whether Waymo changed how it counts is not something the filing says.

Not done: the waiting-hours column, Nuro (no template filing), and any state but California.

## Lane 50d: a quarter whose split will never arrive (2026-12-28, Claude build)

After #159 merged the California scraper ran once on main (run 52423625195, no errors) and filled the split for Waymo's six quarters from Q2 2025 to Q3 2026. The live page then showed one line the tests could not have: "Not shown: Q1 2025: the split has not been read from this filing yet." Q1 2025 is on file from before the scraper's file pattern begins, so no run will ever read it, and "yet" promised one would. The line now says the split is not on file for that quarter, which is true of it and of any quarter waiting for a run.

The Zoox page showed two more things. Its older table gave 35,672 trips for the second quarter of 2026 and the new table under it gave 35,684. The series has always been stored as a weekly rate, trips over thirteen rounded down, and four places multiplied it back up, losing as many as twelve trips a quarter. The count as filed is on the row now, so `quarterTrips` (`lib/cpuc-trips.ts`) returns it, and the landscape chart, the Waymo page's California chart and figures and the Zoox table all read through it. The old arithmetic remains only for a row not yet read again.

And the new table's total was the three mileages added up, which for Zoox's first quarter of 2026 is 121,301 where the filing's own total, shown in the table above, is 121,297. The table now shows the filing's total, marked filed, and a line under it names any quarter whose three mileages add up to something else. The shares are still worked out from the three mileages, since those are what they divide.

Codex review, on the total: a quarter whose filing gives no total of its own still shows the three mileages added up, and the line called that filed. Such a cell is now marked "added up" and the line's label says so.


## Lane 51a: one public fact from the job heartbeat (2026-12-28, Claude build; the owner merges the migration)

Plan: `plans/lane-51-freshness.md`. The owner asked for the data-freshness page from the roadmap and agreed to merge its migration the same evening.

The page needs one fact per scheduled job: when it last ran successfully. `job_runs` has it and is closed to the public for a good reason, since its `detail` column holds error text. Three ways to get the fact out were weighed. Reading the table with the service role from a public page would work today and would put the site's most privileged key behind a public route, where a later edit could print a whole row. A policy letting anon read the table would publish `detail`. A function that returns two timestamps per job publishes exactly what the page shows and nothing a later edit can widen without a migration. The function it is.

It is security definer with a fixed search path, stable, and granted to anon. What becomes public that was not: five job names and two timestamps each. The pull request says so in those words, because this is the first deliberate opening onto a closed table.

Only a run with status `ok` counts as a success. An `empty` run finished without error and fetched nothing, and this project has twice mistaken that for health.

Tested as 0023 to 0025 were: the 25 earlier migrations in an in-memory Postgres, the acceptance test failing first, the migration twice, the test, the policy check and the two previous migrations' tests. Then two broken versions of the function, to see the test catch them: one without security definer (anon would get nothing) and one that also returns `detail`. Both fail.

Nothing calls the function yet. Lane 51b builds the page.

## Lane 52: Waymo financials, two notes and one popup (2026-12-28, Claude build)

Plan: `plans/lane-52-financials-name-and-notes.md`. Four answers the owner gave on a card after lane 50.

The page's name. "Waymo revenue build" was the name of one of three things on the page. The page is now Waymo financials and the revenue build is its first section. The site map's line for it used to open "A model, not a record", which stopped being true the moment a regulator's table went on the page; it now says which two parts are models and that the third is filed. The address is unchanged, so nothing that links to it breaks.

The caveat first. "About 19 paid rides per vehicle per day" reads as a statement about a working car. The fleet Waymo states includes cars that carry nobody, and that was the third paragraph. It is now in the first sentence.

The passenger note is computed, not written. A sentence about Waymo's second quarter of 2026 typed into the page would be right today and would sit there after the next filing made it stale or after another quarter deserved the same line. The rule is a fifth or more between neighbouring quarters, and the line says what moved, that it is as filed and that the filing gives no reason. On today's rows it fires for Waymo once. A missing quarter between two is not a step.

One popup. The landscape map led with the operator and the three deep dive maps led with the city. All three now call one function. Moving the Waymo map onto it also closed a hole: that map wrote a city's name into the popup as markup. Only the owner can edit a city's name, so it was a hole nobody could reach, and it is the kind that is cheap to close and expensive to explain later.

Not seen: any map. The cloud browser cannot draw them. The popup's markup is tested as a string; how it looks on a phone is the owner's to check.

## Lane 51b: the data-freshness page (2026-12-28, Claude build)

Plan: `plans/lane-51-freshness.md`. Migration 0026 was merged by the owner and applied to production (Production database run 52429076468) before this was opened.

`/data/freshness` lists each scheduled source with its last successful read, how often it is checked and the newest record on file from it. It is linked from `/data` and from the "Last updated" line in every page's footer, which until now was a date with nothing behind it.

The jobs are not listed twice. The page takes them from `JOB_EXPECTATIONS`, the list the admin health page judges by, and adds only the words a reader sees. A job added there without words here fails a test.

"Late" needed care. The obvious rule, older than the schedule, would have called the transcripts job broken most of the year: it runs weekly and most weeks no company holds a call, so its last successful read is often a month old while it is perfectly healthy. The admin page already allows each job a number of quiet runs. The public window is the schedule times one more than that allowance, so the two pages cannot disagree about whether a job is well.

A late source is said in words with both numbers, how many days and what the limit is. Nothing is green or red. A reader should be able to judge the lateness, and a colour asks them to take the site's word.

Sources with no schedule are named as such: company statements and press reports are entered as they are found. Leaving them off silently would let the page imply that everything on the site is checked on a timer.

Seen at phone width on a local page with stand-in dates, one source late. What production shows depends on the real runs, so the first live look is the check.

A mistake in the making, caught before review: with this page half built I switched to the lane 52 branch to bring it up to date, and `git stash` left the new, untracked files in place. The merge commit there swept them in with `git add -A` and I pushed it with the suite failing. The files were removed from that branch in the next commit, before the review ran. Untracked work is stashed with `-u` from now on, and a merge commit stages named files.

## Lane 51c: a source whose log is too young to judge (2026-12-28, Claude build)

The first live look at `/data/freshness` read: "Four of five scheduled sources were read successfully within their schedule. One has no successful read on record." The one was earnings call transcripts, beside a newest call of October 29. Every word was true. The heartbeat began on December 22, the weekly transcripts job has run once since, and it found no new call, which is not a success. It still read as a broken job, and `/admin/health` calls that same job healthy.

The function already returns when each job's log begins. A source with no success whose log is younger than its limit is now "waiting": the cell says none yet, the day the log began and the limit, and the first sentence says it is inside its limit. Once the log is older than the limit and there is still no success, it is "never", as before. So the public page and the health page agree, and no second migration was needed.

Two paragraphs were added under the list: that for earnings calls a check which finds no new call is not a successful read, and that the log of reads began in December 2026. A first draft of the first one said a successful read is one that "gave the job something new". That is wrong for the California and reading jobs, which count a correct empty answer as a success, and it was corrected before it shipped.

## Lane 53: launch readiness pass (2026-12-28, Claude build)

Plan: `plans/lane-53-launch-pass.md`, which lists what was looked at, what was fixed and what was left.

Two things on `/waymo` that only reading the live page would show. The sentence above the California chart ran a 2025 total into a 2026 change with a comma, so the year's trips seemed to be falling a year later. And the milestones stopped in August: a reader arriving at launch in January would see a flagship page whose last dated event was five months old, on a site whose claim is that it is current. Two milestones were added from Waymo's own posts. The September post does not say whether rides in the three new cities were paid, so the milestone does not say it either.

The same paragraph said California is Waymo's largest market. Probably true, and nothing on file states it, so it is gone.

The checklist had drifted further than any page. It still told the owner to merge a migration that was applied the day before and described two maps on a page that now has one. A checklist that is wrong in small ways gets skimmed, and the three items that matter (the maps nobody has seen, and two judgment calls) would have been skimmed with it.

The desktop browser on the owner's computer came online for a few minutes during this pass. It could have drawn the maps. The computer was offline again before the first page loaded, so the maps are still his to check.

## Lane 54: the obvious quotes in the inbox (2026-12-28, Claude build)

Plan: `plans/lane-54-inbox-obvious.md`.

The owner widened one rule: obvious approvals and rejections in the review inbox may be done for him. "Obvious" needed a definition that was not an agent's opinion, and one already existed. The inbox report sorts every waiting quote, and its rules were written and reviewed before anyone wanted to act on them. The new fix operation `review_mention` runs those same rules on the row at the moment of the write and does only what they advise. An approval that would put a figure on the scoreboard is refused however clear it looks; that stays in Admin.

Reading the report's reject group found something the report does not say. A rejection is remembered by measure and value, so rejecting the fragment "20 million." would also hold back Apollo Go's 20 million rides when a fuller quote states it. Four of the five advised rejections carry a figure. They are left for the owner with that reason, and only the heading with no figure is rejected.

The guard test on what the fix script may write is widened on purpose, with the reason in the test: a quote's status, and a document's reviewed mark.

## Lane 55: preparing a preview for a few industry readers (2026-12-28, Claude build)

Plan: `plans/lane-55-preview-prep.md`.

The owner wants to know whether the people he sends a preview to open it. The site had promised, in a test as well as in its privacy lines, to carry no tracking package. That promise was about cookies and about following people, and it can still be kept: Vercel's count sets no cookie and resets its visitor hash every day. So the guard was not removed. It now allows this one package by name, and only while the site says in plain words what it counts.

Read as a first-time reader, the site's weakest point is not wording. Baidu leads the Cities live row with 28, a number Baidu calls a footprint, while the site's own rule holds back the newer 30 for being a footprint and its own city list shows 3. That is a scoreboard decision and is left for the owner, with the other findings, in the reading packet.

Fixed here: the methodology page's missing tab title, and one Baidu quote cut mid-sentence.

## Lane 56: three decisions from the cold read (2026-12-28, Claude build)

Plan: `plans/lane-56-preview-fixes.md`.

The fix route had one ban with no exception: a fix could never change which source a figure cites. The ban existed because a swapped citation is the easiest way to make a number look better sourced than it is. The owner wanted two figures moved off a stock site's copy and onto the company's filing, which is the opposite case. So the ban became a proof: the new operation takes no address at all, only the name of a filing already on file, and it refuses unless words from that filing's stored copy state the figure.

A converted figure is now printed to three digits. The note on Baidu's miles had said since it was written that the value "is our arithmetic and must be labeled as converted", and the scoreboard printed nine digits of it anyway.

Baidu's "28 cities" was not changed. The owner questioned the finding, and nothing on the scoreboard moves on a question.

## Lane 57: the WeRide note after the source fix (2026-12-28)

- Both source fixes of lane 56 applied (runs 52450484823 and 52450601172): WeRide's fleet and Baidu's miles now cite the companies' 6-Ks on SEC.gov. Baidu's stored filing did contain the words given.
- Seen on `/fleet` afterward: WeRide's note still read "Read from a third party's copy". `data/fixes/2026-12-28-weride-note.json` rewrites that sentence and drops a raw ISO date; the floor and robotaxis-only sentences are unchanged.
- `plans/launch-checklist.md`: item 10 (the maps) is closed; Kyle confirmed them on his phone.

## Lane 58: the author in the footer, a regulator paragraph that cannot go stale (2026-12-28)

Plan: `plans/lane-58-footer-and-regulator.md`.

- Every page's footer reads "By Kyle Getsiv" (the owner's choice of 2026-12-28).
- The landscape regulator paragraph quoted first-quarter trip counts two quarters after they were current. Fixed text there is now framing only; `regulatorLatest` writes the newest filed quarter from the rows, as the deep dives already do for their facts.

## Lane 59: the China paragraph with sources, and Baidu's cities (2026-12-28)

Plan: `plans/lane-59-china.md`.

- The landscape page's China paragraph was the one place on the site where figures stood with no source. Each claim that a source supports is kept and linked. Three claims no source supported as written are cut, and so is every figure: a number on a page needs a source row, and a linked sentence needs only to be true to its source.
- Baidu's own release for the third quarter of 2026 states a status for Shenzhen and Hong Kong. Hong Kong is entered through the city route. Shenzhen is not: the route could not confirm its sentence on the SEC page in four dry runs, and nothing is written on an unconfirmed quote. Three other cities are named in the press only inside footprint counts and are not entered.

## Lane 60: what Alphabet reports, above the Waymo model (built 2026-12-28, pushed 2026-12-29)

Plan: `plans/lane-60-other-bets.md`.

A page called Waymo financials had no reported financial figure on it. The owner asked for one line: Alphabet's Other Bets revenue, marked as the segment and not Waymo alone. The figures were already on the site as approved table readings, so nothing new is entered. The work is in the choosing: the loss row has the same label, a release prints the prior year beside the current one, and a 10-Q prints nine months beside three. Each of those is a test.

Built on the evening of December 28 and held back a night: Vercel's daily deployment limit had been reached after five quick pushes to test one city quote. Pushed once the limit cleared, in one push.

Live on 2026-12-29 after pull request 172: ten quarters, Q3 2023 to Q3 2026, newest $372 million. Live site check run 52589755828: 122 pages, 0 problems, 18 of 18 rendered.

## Lane 61: a 10-Q row with no year in its heading (2026-12-29)

Plan: `plans/lane-61-other-bets-prior-year.md`.

- Seen live after lane 60: the line jumped from Q4 2025 to Q3 2026. Q2 2026's reading was on file and approved, but the 10-Q's heading as stored names no year, so lane 60 could not place its column.
- Such a row is now used only when the cell before the figure equals the same quarter a year earlier, as that quarter's own filing reported it under a heading with years. A row placed this way never places another.
- Q1 2026 stays absent: no revenue reading of it is on file, and a quarter is never worked out from a six-month total.

Live on 2026-12-29 after pull request 173: eleven quarters; Q2 2026 reads 382 and links to the 10-Q's page. Live site check run 52592646807: 122 pages, 0 problems.

## Lane 62: Zoox's Las Vegas date and a press city count beside the page's own records (2026-12-29)

Plan: `plans/lane-62-zoox-las-vegas.md`. The owner's yes of 2026-12-29.

- The Zoox page read "launched Sep 2025, open to all Aug 2026". Las Vegas opened to any adult on launch day; August 2026 is when fares began. The seed had put the fare date in `public_access_date`. New fix op `city_open_since_launch`: it sets the open date to the row's own launch date and nothing else, so no date is typed.
- The owner asked for a note naming which three cities the press report counts. The cited article gives no count, a snapshot's note is shown nowhere, and the route never edits a snapshot. Built instead: a computed line under a press or community count of cities live, stating the page's own sourced records when they differ. A company's own count gets no such line.
- Found and left for the owner: Zoox's fleet figure of 105 cites an article that states no fleet size; by the seed's note it is the fleet covered by the July 2026 recall.

Lane 62 live on 2026-12-29 after pull request 174: the date fix applied (run 52601600151, open date 2026-08-10 became 2025-09-10); `/operators/zoox` read "Las Vegas, launched Sep 2025" and the line under the cities cell. Site check run 52601797816: 122 pages, 0 problems.

## Lane 63: Waymo, Tesla and Zoox in the first three columns (2026-12-29)

Plan: `plans/lane-63-column-order.md`. The owner's instruction of 2026-12-29.

- `FIRST_COLUMNS` places the three operators with a deep dive first, in the owner's order. The rule (rows led, paid rides, name) orders the rest.
- The overall leader used to be "the first column, if it leads a row". It is now decided by the rule before any column is placed, so placement cannot hand the mark to a column that leads nothing.
- Methodology version 1.5 and the methodology draft say the new rule; `AGENTS.md` records it.

## Lane 64: Zoox's markets and a cities figure of one (2026-12-29)

Plan: `plans/lane-64-zoox-markets.md`. The owner's two card answers of 2026-12-29. Data files only.

- Los Angeles and Atlanta are entered as announced from Zoox's own city pages, which offer a sign-up list and state no riders. The test-fleet cities are not entered: the site has no status for a test fleet with no riders.
- The two city pages on zoox.com are drawn by script and the city route read almost no text from them, so both entries cite the Where to Ride list, which the page serves as text (dry run 52606470281 confirmed both).
- The owner chose to show 1, press, in Zoox's cities live cell. Not built: the site's own test requires a figure to be a number its quote states, and no report states one. A commit with that candidate was pushed with the test failing (the suite was run but its result not read before the push); it was removed in the next commit and nothing merged over it.

Lane 64 live on 2026-12-29 after pull request 176: Los Angeles and Atlanta written for Zoox (run 52607601359, "2 updated").

## Lane 65: the order of a deep dive, section links, Financials on the Waymo page (2026-12-29)

Plan: `plans/lane-65-deep-dive-order.md`. The owner's ask of 2026-12-29.

- `/waymo`: the ribbon moves directly under the big ride count and drops the ride count; a row of links to Trajectory, Operations, Milestones and Financials follows; the opening paragraphs move below the links.
- A Financials section at the foot of `/waymo` with one button to the financials page. The page was reachable before only from a sentence inside the trajectory section.
- `/tesla` and `/zoox` get the same row of links, built from the sections each page has.

Lane 65 live on 2026-12-29 after pull request 177. Seen at phone width on `/waymo`: 925,000, then 15 / 10.5M / 66.7M in one row, then four links. Site check run 52611432479: 122 pages, 0 problems.

## Lane 66a: the schema for a vehicles section (2026-12-29)

Plan: `plans/lane-66-vehicles.md`. The owner asked for a vehicles section on each deep dive and answered two cards.

- Migration 0027 adds `vehicles` (words, one source per row) and `vehicle_facts` (one sourced number per row). The split exists because a number on this site needs its own source, date and tier.
- A third party's cost estimate can be stored, marked as an estimate; the table refuses a company figure marked that way.
- The plan file holds the research so far, with links, and a proposed cost pick for each vehicle that the owner confirms before anything is entered.

## Lane 66b: the route that enters vehicles (2026-12-29)

- `data/vehicles/<name>.json` holds vehicles and, under each, its numbered facts. `scripts/update-vehicles.ts` fetches every page an entry cites, confirms every quote, checks that the vehicle's page names the vehicle, stores each page and only then writes `vehicles` and `vehicle_facts`. Dry run by default.
- The check that matters most is in `factStatesValue`: the number must sit just before the thing counted. The refresh route's looser rule (the value is a number the quote states) is right for one figure per quote and wrong here, where one sentence lists three counts.
- Research changed three entries before the first push. The Hyundai Ioniq 5 cites Waymo's own post of 2024-10-04 (company tier), not a press page. The Zoox robotaxi cites the TechCrunch report of its public launch (2025-09-10) for the vehicle and the 2020 unveiling report for seats, speed and battery, so "in service" rests on a page that says riders can hail it. Tesla's Model Y was added from TechCrunch's launch report (2025-06-22).
- Cost per vehicle is left out. The estimates found run from about $75,000 to about $125,000 for the Ojai and $150,000 to $200,000 for the Jaguar I-PACE, and the one dated page that states a figure in a quotable phrase credits Morgan Stanley with the higher pair. The owner picks before any cost is entered.
- `lib/supabase/types.ts` gained the two tables by hand, as after earlier migrations.
- The drawings were flattened onto white, turned to 16 greys and cut to 1200 pixels wide: 0.4 to 1.1 MB each became 53 to 109 KB.
- Codex review, pull request 179: "twenty-four cameras" verified four cameras. The check now refuses a number that is the tail of a larger number expression, words between the number and the thing that change the count ("four of five", "four to six", "four more", "4 million"), and a cost written as a difference, a range or a multiple ("$75,000 less per unit", which is in one of the pages cited).
- Second Codex finding on 179: "between $50,000 and $75,000" verified $75,000. The second figure of a pair is now refused, and an entry's bound must be the quote's own: "up to 75 miles per hour" is entered as at most 75 (the Zoox top speed in the first file was corrected), "about" as approximate, "at least" as a floor.
- Third Codex finding on 179: a fact citing its own page was checked for its quote only. Every cited page must now name the vehicle. The 2020 report on the Zoox robotaxi calls it "the Zoox vehicle", so an entry may list other names in `also_called`.
- Fourth Codex finding on 179: "no fewer than 13" was read by its tail, "fewer than", as a ceiling. Bound phrases are now matched longest first.
- Fifth round on 179: a battery needs kilowatt-hours (a "133 kilowatt motor" is power), and neither end of a range of counts ("between 4 and 6 cameras") is an exact count. Added without being asked: another currency's dollar and a price per month or year are not a vehicle's cost.

## Lane 66c: the vehicles section (2026-12-29)

- The route was dry-run on main after 66b merged (run 52625485336: six entries, every quote confirmed) and then run with write (run 52625900117: six vehicles and eight numbers entered). The plan and pull request 179 said seven vehicles; the count is six (three Waymo, two Tesla, one Zoox).
- `lib/vehicles.ts` shapes rows into cards and `components/deepdive/Vehicles.tsx` draws them. A card shows only what is on file. It does not print "not disclosed" for a number nobody has entered, since that phrase on this site is a finding about the company.
- The section's first sentence is counted from the cards ("2 in service, 1 announced.").
- The Waymo page became an async page so the row of section links can leave out "Vehicles" when there is none.
- No cost per vehicle is shown yet: none is on file until the owner picks between the estimates.
- Codex review, pull request 180: the labels had no explanations. "Lidars", "Radars", "Battery" and "Driving system" are now glossary terms with tooltips. Found while adding them: the existing glossary entry for the sixth-generation Waymo Driver said it was first deployed in 2023 and powers the Jaguar I-PACE fleet. The sources entered today put it on the Ojai and the fifth generation on the I-PACE. The entry was corrected; nothing on the site used it.

## Lane 67a: cost per vehicle, the owner's pick (2026-12-29)

- The owner chose Morgan Stanley's estimate over Gary Black's and Freda Duan's. It is the only one on a dated page with a sentence that can be quoted: The Next Web, 2026-05-28.
- `data/vehicles/2026-12-29-cost.json` repeats the Ojai and the Jaguar I-PACE unchanged and adds one cost each, marked as an estimate, approximate ("roughly", "approximately" in the sentence), stated by Morgan Stanley.
- No code. The cards already print an estimate with who made it.

## Lane 67b: Waymo unit economics, and the page's new name (2026-12-29)

- The owner asked for unit economics built from vehicle cost, revenue and utilization, on the structure of Freda Duan's Robonomics model. He chose the financials page for it and renamed the page "Estimated financials and unit economics".
- Her model gives a ratio of remote workers to cars and a price per kWh, and no cost for a worker and no energy per mile. Those two inputs start at this site's assumption beside a public figure (Bureau of Labor Statistics median pay for customer service representatives; the EPA rating for the Jaguar I-PACE), and are marked as this site's.
- The vehicle's cost comes from `vehicle_facts`, so it carries its source and its "estimate by" onto the page. Lane 66c's card view gained the number itself for this.
- The result lines are named for what they are: what is left before the vehicle's cost, and what is left for costs not listed. At the starting values that is most of the fare, because the list of costs is short. Calling it a margin would have been a claim about Waymo's profit that nothing on file supports.
- Two tests that named the page were re-pointed to its new name.

## Lane 68a: the vehicle cards, the owner's second pass (2026-12-29)

- The owner asked for the sketch to float with no box, border or caption; "source" as the one word after each data point; "~" for "about"; no driving system, top speed or battery; "Estimated cost" as the label; the Jaguar I-PACE above the Ojai.
- The drawings had been flattened onto white in lane 66b, which is what made the box. They are re-exported from his files with transparency kept: 22 to 46 KB each.
- What the visible source line used to say (publisher, date, "press", "estimate by Morgan Stanley") is now the link's hover text and its screen-reader name, so nothing is lost to a reader who wants it.
- The order is data: a file through the vehicles route, with only `sort_order` changed.
- Cost for the other four vehicles is not entered. Wells Fargo's figures (Cybercab, Zoox) are only on pages that summarize a summary; Ark Invest's Cybercab figure and the Ioniq 5 figures measure different things. The owner picks.
- Tests rewritten for the new look are all in `scripts/test-vehicle-views.ts`, written earlier the same day; `scripts/test-unit-economics.ts` expects "~".

## Lane 68b: figures above the Financials button (2026-12-29)

- The owner asked for a ribbon of numbers above the link to the financials page: run-rate revenue, the last twelve months, the best payback between the vehicles, and "maybe even the profit on a $20 trip".
- All four are model values. `ribbonTiles` works them out with the financials page's own functions at its starting inputs, and the Waymo page makes the same reads, so a figure in the ribbon is the figure on the page.
- The twelve-month figure is the area under the revenue build's line for the 365 days to the latest disclosed count. It is left out when the counts on file do not reach back a year.
- The fourth tile is "Left from a $20 ride". It is the unit economics remainder per ride, which leaves out depots, field staff, support, software and overhead, so it is not named a profit.
- `WaymoFinancialsTeaser` stays a plain component that takes the tiles, so it can still be rendered in a test without a database.

## Lane 69a: finance terms, and a depot line (2026-12-29)

- The owner: "use language and terms more common among finance professionals. They don't say things like 'revenue left after...'". He chose contribution margin over vehicle-level EBITDA and gross margin. Contribution profit is the honest fit: by definition it stops before fixed costs and overhead.
- The earlier wording rule (never say profit or margin) is replaced. The tests now pin the finance labels and forbid only claims the model cannot support: net income, EBITDA, gross margin.
- He also asked for a line for the costs left out, with a sourced default. The one usable figure found is a depot input of $40 per vehicle per day in a Stout Street Capital working paper. It covers depot turnaround and field response and also some cleaning and charging labor, so it partly overlaps the cleaning line. It is entered as this site's assumption beside that source, and the reader can change it.
- With the depot line in, rider support, mapping, R&D and corporate overhead are what the note lists as excluded.

## Lane 69b: cost for the Cybercab and the Zoox robotaxi (2026-12-29)

- The owner chose Wells Fargo's estimates for both, and no cost for the Hyundai Ioniq 5 or the Model Y.
- The figures were found only on secondary pages. The trade-press report of the note (Automotive World, 2026-12-23) states no dollar cost. The file cites The Inference, 2026-12-21, which credits Wells Fargo in a sentence that can be quoted. The owner accepted the weak page until a better one turns up; the file's note says so.
- The Cybercab's figure has no "about" in the sentence. It is entered as approximate, which the route allows for a third party's estimate stated flatly.

## Lane 69c: one line for depot, cleaning and field operations (2026-12-29)

- The depot default double counted part of the cleaning line. The owner left the fix to judgment. The cleaning line and its inputs were removed and the depot line renamed, so a sourced bundle stands in place of two overlapping lines.
- At the test input of 30 rides a day this adds back $5,200 a year per vehicle to contribution profit.

## Lane 70a: fewer explanations (2026-12-29)

- The owner asked for the explanations and "how to read it" parts to go, with footnotes and small disclaimers allowed. This lane does his two examples and the blocks most like them.
- What was kept is what qualifies a number: the hollow-marker sentence, the fleet caveat on rides per vehicle, and one line on the financials page saying which figures are disclosed, assumed and modelled.
- Three tests pointed at removed paragraphs. Each now checks the thing the paragraph was about, with the reason beside it.
- The same pass over the rest of the site is lane 70b.

## Lane 70b: fewer explanations, the rest of the owner's picks (2026-12-29)

- He chose the lines under page headings, the earnings method section and the data and freshness pages, and left the deep dive intros alone. Caveats become one small line.
- The data page's list was the only place the Texas caveat ("it is not a fleet size") appeared there, so the small print carries it.
- The latest-disclosures line keeps "Targets are left to the document pages", since the list leaves targets out and a reader would otherwise not know.
- Four assertions pointed at removed lines; each now checks the caveat that remains.
- Codex review, pull request 189: two links still pointed at the removed earnings section. The method text moved to `/methodology` ("How company quotes are produced"), where a method belongs, and the document pages link there.

## Lane 70c: the screenshots and a sweep (2026-12-29)

- The owner sent the landscape map paragraph and the lines under the scoreboard as examples of too much text. Lanes 70a and 70b had searched for "how to read" by name and missed both, so this lane listed every paragraph of 150 characters or more on a public page and went through the list.
- The landscape map already has a program legend and a shading legend, so the paragraph restating them went whole.
- Written findings were not cut: they are the research, and whether to shorten them is the owner's call.

## Lane 70d: keep going (2026-12-29)

- The date range above the scoreboard repeated what every cell already shows, so it went with the two hints beside it.
- The regulator comparison, the Tesla box and the China passage stayed. They state findings with sources; cutting them is a different decision from cutting instructions.

## Lane 71a: no old marks (2026-12-30)

- The owner's reasoning: the date is already beside every figure, so a second mark for age adds nothing.
- The data files keep `older_than_100_days`. It is a field someone may already read, and removing it is a separate decision.

## Lane 71b: a drawing beside the title (2026-12-30)

- The pick is by vehicle slug, read from the same rows as the cards, so a drawing cannot appear for a vehicle that is not on file.

## Lane 71c: flat deep dive maps (2026-12-30)

- The owner preferred the landscape map. The difference was one option: the landscape map named its projection and the other two did not.
- He chose to keep each deep dive's own map (service areas, hollow markers) and only flatten it.

## Lane 71d: wider on desktop (2026-12-30)

- Six text pages used to narrow the container itself, which centred their column away from the header's left edge. They now keep the container and narrow the content.
- Not seen at desktop width before merge: preview deployments are behind a login. Checked on the live site after.

## Lane 72a: Tesla list prices (2026-12-30)

- The owner asked for the Cybercab's cost to become $29,990. That figure is Tesla's sale price, so it is entered as a list price and labeled as one (his pick on a card), not as a cost.
- A price from Tesla's own site cannot be checked by the route, which reads pages from a workflow that Tesla's site turns away. A press page that reports the posted price is cited instead.

## Lane 72b: unit economics assumptions (2026-12-30)

- Waymo's figure is agents on duty at any time, not headcount. Costing a seat for every hour of the year is what makes an hourly rate and an on-duty count fit together.
- Waymo's same statement gives over four million miles a week for 3,000 vehicles, about 69,000 miles a vehicle a year. The miles input stays at 35,000 because the owner did not ask to change it; he has been told.
- Codex (P1, pull request 197): the first version printed "about 70 agents on duty, 3,000 vehicles" in the input's label and called the input disclosed. Those are company figures with no record behind them. Fixed by showing the input as an assumption that links to the statement, like the energy and depot inputs.

## Lane 72c: the model as an Excel workbook (2026-12-30)

- No package was added. An .xlsx is a zip of XML, and the workbook needs only numbers, text, dates, formulas and a dozen styles.
- The build's arithmetic is laid out as a grid, one row per straight line between two disclosed counts and one column per period, so each cell is an ordinary formula a reader can follow. An array formula would have been shorter and opaque.
- Checked once in LibreOffice with recalculation forced: all 246 formulas of a sample workbook matched their stored values, and changing the fare and the rides input moved every dependent figure. CI cannot run a spreadsheet, so the test carries its own evaluator for the eight functions used.
- A soft reset onto main from a branch that had not been rebased staged the reversal of four merged pull requests. Caught before any commit. A stacked branch is replayed with `git rebase --onto main <base>` first.
- Codex (P1, pull request 198): the unit economics sheet carried paid rides per vehicle per day as a bare number, with nothing to trace it to. The sheet now works it out from the stated fleet size, shown with its source link, and the paid ride count for that day on the first sheet.

## Lane 71e: one leftover sentence (2026-12-30)

- Lane 71a searched pages and components for the old marks. The sentence lived in the text written for language models, which no page test reads.

## Lane 71f: no sideways scroll from hidden table text (2026-12-30)

- Found by looking at the live financials page at desktop width: a scroll bar under the whole page, about 110 pixels of travel, with nothing visible past the edge. The by-quarter table has hidden "None stated" spans in its last columns.
- The cloud browser runs no script, so the element could not be measured. The cause was reasoned from the layout and is confirmed only by the scroll bar going away after deploy.

## Lane 73a: deep dive titles (2026-12-30)

- The Waymo page had no heading of its own: it opened on the ride count. It now has an h1 like the other two.
- Four figures at the old type size do not fit two to a row on a phone, so the ribbon's type steps down there.

## Lane 73b: miles per vehicle (2026-12-30)

- The earlier 35,000 came with the borrowed layout. Waymo's own post implies about twice that, and the owner chose the company's figure as the basis.

## Lane 74: the mark beside the name (2026-12-30)

- The owner first asked about three drawings. A mock at phone size showed three were wider than the wordmark; he chose two, and one on a phone.
- As drawn, the lines are thin and partly transparent and read faint at 26 pixels. The files raise the lines' opacity; nothing is redrawn.

## Lane 75: one mark, no operator's (2026-12-30)

- Two vendors' vehicles in the masthead of a site that compares six operators sat badly with the owner within the hour. He made a vendor-neutral drawing instead.
- A heavily simplified version read as a child's drawing. The approved one keeps the precise lines and changes only the wheels and handles.

## Lane 76: the mark moves left, and a tab icon (2026-12-30)

- The owner chose left and flipped: a vehicle that faces the name reads as arriving at it, and a logo before a name is the usual order.
- The outline drawing was tested at 16 pixels and was a smudge on a light tab and invisible on a dark one. The tab icon is a second, solid drawing of the same vehicle that he had made for that size.
- The home-screen icon is a full square with no transparency: a phone cuts its own corners and paints see-through areas black.

## Lane 77a: withdrawing what the inbox approval published (2026-12-31)

- Approve in Admin publishes a quote's number with the quote. The owner cleared the inbox before a preview and fourteen figures went up; four reached the scoreboard and the live site check went red.
- No route could take a figure down. Rejecting in Admin does, but it hides the quote as well, and the owner asked for it to be done for him.
- The figure is found by what the changelog prints (program, measure, value, date, day added), because no agent can read a quote's id once it is approved.
- A quote's words must be at least twelve characters, so the two rows that rest on "20 million." and "22 million." are named by the cut sentence beside them.
- Not checked word for word, and kept: WeRide 1,800, Pony.ai 1,400, Waymo 300 million.
- Codex P1, taken: a quote linked to a figure does not show that approving it made the figure, because approval links to a figure already on file. The row must now match what the approve path itself writes for that document, field by field.

## Lane 77b: a guard on Approve (2026-12-31)

- The review rules existed and the Admin page did not consult them. The fix is to ask the same function the inbox report prints from, so the page and the report cannot disagree.
- The owner keeps the last word: a ticked box on one card publishes a held number. There is no such box on Approve all.
- Ten figures were withdrawn before this merged (Apply data fixes run 53034107064, 10 applied, 0 refused).
- Left alone: a figure label can pair a converted value with the quote's own unit ("242,000,000 autonomous kilometers"). The stored readings are not consistent enough for a display rule to be right for all of them.
- Codex P2, taken: the box showed only on a waiting quote, so a quote approved without its number lost the one way to publish it later. It now shows until the number is published.

## Lane 78: agents may read before launch (2026-12-31)

- A closed robots.txt kept search engines out and also every assistant a reader might paste the link into. The two are separated: robots.txt lets agents in, the noindex marks keep search listings out.
- Naming a short list of assistants was the tighter choice. The owner took the wider one because a reader's assistant that is not on the list would still be refused.
- The sitemap is the one thing left for the switch to move in robots.txt, so the live check can still tell the two states apart.
