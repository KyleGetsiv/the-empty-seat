# architecture.md

Living state of the codebase, refreshed at the end of every module that
changes schema, routes, components, conventions, integrations, or debt.
Read this at the start of every planning conversation. Not the plan
(dev-plan.md), not the working agreement (CLAUDE.md): it answers "what
currently exists." Per-table schema detail lives in `schema.md`.

Accuracy beats brevity here. Past roughly 500 lines, ask what has gone
stale, not which explanation to delete: cut facts before reasons, since
a component list is re-derivable from the repo and a rationale is not.
See the architecture maintenance block in CLAUDE.md.

---

## Last updated

Module: public visibility rule for table fragments (lib/prose.ts)

Module: lane 43c, maps on the Tesla and Zoox deep dives

Module: lane 43d, the Waymo revenue build (the first model on the site)

Module: lane 44, the revenue build as a statement; one table of operator colors (44b: Zoox in Amazon's orange)

Module: lane 45, the landscape map: first on its page, smaller markers, overlapping markers set side by side

Module: lane 46, the deep dive maps match the landscape map; the Waymo map sits above its city timeline

Module: lane 47, the landscape map's World view: a switch, country shading, one marker per operator where cities crowd

Module: lane 48, the operator first in the landscape map's popup; a fix operation for a program's display name

Module: lane 49, latest disclosures and latest changes on the homepage (49c: targets stay off the filings list)

Module: lane 50a, six columns on ride_estimates for the California mileage split (migration 0025)

Module: lane 50b, Waymo paid rides per vehicle per day (the second model)

Module: lane 50c, California miles with and without a passenger; the scraper keeps the mileage split (50d: trips as filed everywhere; the filing's own total)

Module: lane 51a, a public function over the job heartbeat for the freshness page (migration 0026)

Module: lane 52, the page is Waymo financials; one popup function for every map; a computed note where passengers per trip jumps

Module: lane 51b, the public data-freshness page (51c: a source whose log is younger than its limit is waiting, not never)

Module: lane 53, launch readiness pass: the California chart's sentence, two Waymo milestones, the checklist brought up to date

Module: lane 54, the fix route can decide a quote waiting in the inbox, only as the inbox report advises and never where a figure would publish

Module: lane 55, visit counts (Vercel Web Analytics, cookieless, admin paths dropped), the line that says what is counted, a title for the methodology page

Module: lane 56, a figure can be pointed at a filing on file that states it; a converted figure is shown to three digits (methodology 1.4); the fare sentence cites Obi

Module: lane 57, WeRide's fleet note brought in line with its new source; launch checklist item 10 closed

Module: lane 58, the footer names the author; the landscape regulator paragraph's counts are written from the newest filed quarter

Module: lane 59, the landscape China paragraph links every claim and states no figure; one Baidu city from Baidu's own release

Module: lane 66a, two tables for the vehicles section of the deep dives (migration 0027)

Module: lane 66b, the route that enters vehicles and their sourced numbers

Module: lane 66c, the vehicles section on the Waymo, Tesla and Zoox deep dives

Module: lane 67a, cost per vehicle for Waymo's two vehicles in service (data only)

Module: lane 67b, Waymo unit economics (the third model); the financials page renamed

Module: lane 68a, the vehicle cards' second pass (the owner's look) and the Waymo order

Module: lane 68b, model figures above the Financials button on the Waymo deep dive

Module: lane 69a, unit economics in finance terms, with a depot and field operations line

Module: lane 69b, Wells Fargo's cost estimates for the Cybercab and the Zoox robotaxi (data only)

Module: lane 69c, the unit economics cleaning line folded into depot and field operations

Module: lane 70a, explanation blocks removed from the Waymo map, the financials page and the landscape page

Module: lane 70b, the same on the scoreboard, fleet, cities, changelog, earnings, data and freshness pages

Module: lane 70c, the landscape map paragraph, the lines under the scoreboard, and a sweep of every long paragraph

Module: lane 70d, the last lines that point at what is beside them (landscape drafts, the homepage's two small lines)

Module: lane 71a, no "old" or "May be out of date" marks on any page

Module: lane 71b, a vehicle drawing beside each deep dive's title

Module: lane 71c, the deep dive maps are drawn flat

Module: lane 71d, a wider page on desktop; text keeps its reading width

Module: lane 72a, list prices for Tesla's vehicles

Module: lane 72b, unit economics: remote assistance from Waymo's stated staffing, cost by the hour, no credited author

Module: lane 72c, the Waymo models as an Excel workbook with live formulas

Module: lane 71e, the summary for language models no longer says old figures are marked

Module: lane 71f, a wide table's region contains the hidden text inside it

Module: lane 73a, one title block for the three deep dives; the Waymo page gets a title and a four-figure ribbon

Module: lane 73b, unit economics: miles per vehicle set beside Waymo's own statement

Module: lane 74, a mark beside the site's name: the Zoox robotaxi and the Cybercab

Module: lane 75, the header mark is one robotaxi that is no operator's vehicle

Module: lane 76, the header mark sits before the name, and the tab icon is the site's own

Module: lane 77a, the fix route can withdraw a figure published from an earnings quote

Module: lane 77b, Approve in Admin publishes a number only when the review rules pass it

Module: lane 78, any agent may read the site before launch; search listing stays closed
Date: 2026-12-31
Commit: lane 78 work

---

## Schema

### Tables

Per-table detail is in `schema.md`: what each table means, the convention
it encodes, and its gotchas. Column lists are in `supabase/migrations/`
and `lib/supabase/types.ts`. The cross-cutting notes below stay here
because they are conventions, not reference.

### Cross-cutting schema notes

- **Subscribers (0024, lane 41a):** `subscribers` and `subscribe_attempts`
  have RLS on and no policy at all, which is a third kind of table beside
  public-read and admin-gated: service role only. `check-policies.sql`
  expects an empty policy list for both. Nothing reads or writes them
  until lane 41b.
- **Public change log (0023, lane 40a):** `public_changes` is written by
  triggers on `disclosed_metrics`, `competitor_snapshots`, `cities` and
  `waymo_mentions`, beside the existing audit triggers. Anon may read
  entries that are not `hidden` and nothing may write it through the API.
  It has no foreign keys by design, so `lib/changelog-data.ts` reads names
  and links in separate queries and never joins.
- **RLS model:** public SELECT on all tables except `milestones`
  (published only for anon), `waymo_mentions` (approved only for anon,
  0012), `audit_log` (admin only) and the two closed tables from 0014,
  `proposed_changes` and `job_runs` (no anon policy at all); writes require
  `is_admin()` (SQL fn in 0001 reading `app_metadata.is_admin` from the
  JWT; set via service-role client or dashboard).
- **Audit triggers:** `audit_trigger_fn()` on every UUID-pk table
  (companies, sources, cities, milestones, fleet_snapshots,
  ride_estimates, financial_periods, disclosed_metrics, operator_programs,
  competitor_snapshots, proposed_changes). Not on `job_runs` (it is itself
  a log), nor on `site_content` (text pk),
  `operator_program_roles` (composite pk), or `audit_log`.
- **updated_at triggers:** companies, cities, milestones,
  financial_periods, site_content, disclosed_metrics, operator_programs,
  competitor_snapshots.
- **Disclosed metrics convention (2.3):** point-in-time disclosures in
  `disclosed_metrics`; `attribution` separates company-confirmed from
  third-party; headline surfaces use company rows only, charts render
  filled vs open dots. The `site_content` `latest_*_disclosed` text
  convention is retired.
- **external_keys convention:** cities.external_keys is a jsonb map from
  source slug to that source's city id; populated lazily by scrapers.
- **Migration history:** 0001 initial; 0002 site_content; 0003 drop
  site_content trigger; 0004 cities unique (company_id, name); 0005
  service_area_geojson; 0006 external_keys + GIN; 0007 VMT; 0008
  disclosed_metrics; 0009 cities 'employee'; 0010 operator programs,
  roles, competitor_snapshots; 0011 ride_estimates program_id + tier;
  0012 earnings_events, waymo_mentions; 0013 extraction usage columns.
  0016 (2026-12-22): function `approve_proposed_metric`, which publishes
  a proposed figure and settles its proposal in one transaction; service
  role only; no table changes. 0017 replaces it to refuse a proposal
  with no quote or one flagged `quote_unverified`. 0018 adds
  `cities.status_source_id` and `cities.status_as_of` (nullable, no backfill). 0019 lets
  `earnings_events.event_type` also be `6-K` or `20-F` (widening only). 0020 adds
  `cities.status_source_tier` (nullable, the four tier values). 0021 adds
  `waymo_mentions.auto_approved_at` (nullable; set when approved by rule). 0022 adds
  `cities.human_driver` (boolean, default false; no row marked by the migration).
  0027 (2026-12-29, lane 66a) adds `vehicles` and `vehicle_facts`: the vehicles a ranked
  operator runs or has announced, and each number about one as its own sourced row.
  0025 (2026-12-28, lane 50a) adds six nullable columns to `ride_estimates` for the
  CPUC mileage split (`trips_total`, `vmt_period_1`, `vmt_period_2`, `vmt_period_3`,
  `passengers_carried`, `passenger_miles`); no backfill, nothing reads them until 50c.
  0026 (2026-12-28, lane 51a) adds the function `public_source_checks()`: per scheduled
  job, when its last 'ok' run finished and when its first run started. Security definer,
  callable by anon, the only public view of the closed `job_runs` table; no table changes.
  0014 (2026-12-22, rebuild schema lane, additive):
  `waymo_mentions.subject_company_id`, `disclosed_metrics.source_tier`
  with its trigger, `proposed_changes`, `job_runs`; 0015 corrects that
  trigger's update rule (same pull request). Applied to staging by
  CI. Production: applied by `production-db.yml` when that workflow
  merged (owner approved 2026-12-22); check its latest run before relying
  on the new columns in production.
- **Closed tables:** `proposed_changes` and `job_runs` have no anon policy
  at all. `scripts/check-policies.sql` (CI database job) fails unless RLS
  is on and each has exactly its admin policies; add a table there when it
  must not be readable by anon.

---

## Routes

### Public routes

All ISR 3600s with on-demand revalidation from the relevant admin
mutations.

| path | renders | data |
|------|---------|------|
| / (lane 7) | WhoIsAhead: the scoreboard for the six ranked programs | competitor_snapshots, disclosed_metrics, cities |
| /waymo | ThesisHero, Thesis, KeyStats, NationalTrajectory, Operations, RecentMilestones | ride_estimates, disclosed_metrics, site_content, cities, milestones |
| /tesla, /zoox (lane 34) | OperatorDeepDive from the operator profile's data: intro, figures, city timeline, cities by status, regulator section (Zoox: CPUC chart and table), earnings quotes, milestones, partners, what is not disclosed | getOperatorProfile's reads, milestones, ride_estimates, site_content |
| /deep-dives (lane 34) | index of the three deep dives; the header's "Deep dives" link | none (`DEEP_DIVES` in `lib/deep-dives.ts`) |
| /milestones, /milestones/[id] | Waymo-only listing with tag chips, no longer linked from any page (owner's decision, 2026-12-27, until he rewrites it); detail with source and annotation (404 for drafts), which links back to its operator's deep dive | milestones, sources |
| /methodology, /methodology/sources | methodology_body markdown; auto-generated source list by publisher | site_content, sources |
| /landscape | intro, OperatorTable, SupervisionStrip, regulatory section (CpucComparisonChart + Tesla sidebar), US OperatorMap, China/export + world map, methodology | operator_programs, roles, competitor_snapshots, ride_estimates, cities, site_content |
| /earnings (4.6a, 4.6b) | intro, derived corpus strip, DisclosurePosture matrix, filterable timeline grouped by fiscal period, extraction methodology section | earnings_events, approved waymo_mentions, site_content |
| /earnings/[slug] (4.6a) | permalink: statements and table figures under separate headings, provenance block (source, model, chunks, review state). generateStaticParams over every event; 404 on unknown or colliding slug | earnings_events, approved waymo_mentions |
| /cities, /cities/[slug] (lane 9) | city index ranked by confirmed operators; pages for the top five, computed on each render | cities with status source, date and tier |
| /data (lane 38) | what the data files hold, a table of their columns, the CC BY 4.0 license line and a citation with a copy button (`DataPageBody`) | the homepage's read (`getScoreboardExport` in `lib/data-export-data.ts`), plus `sources` titles by URL |
| /data/scoreboard.csv, /data/scoreboard.json (lane 38) | route handlers, ISR 3600s: the scoreboard as one row per operator per measure, in the homepage's order, plus a row per partial figure. The JSON adds the license, the measures, the reading rules and the not-ranked list | same as /data |
| /sitemap.xml, /robots.txt, /llms.txt (lane 39a) | `app/sitemap.ts` (every route in `STATIC_ROUTES`, the two data files, operator profiles, the top city pages, every earnings permalink), `app/robots.ts` (blocks everything until `SITE_PUBLIC` is `true`, then allows all but /admin and names the sitemap), `app/llms.txt/route.ts` (a plain-text guide: how to read a figure, the data files, the pages) | `lib/site-map.ts` (pure); slugs from `RANKED_PROGRAMS`, `getCityPages`, `getEarningsEventIndex` |
| /changelog (lane 40b) | what changed, newest first, by UTC day: figures added, updated, corrected or removed, city statuses, and earnings quotes grouped per document (`ChangelogBody`); states the day the log began | `public_changes` (newest 400), `companies`, `operator_programs`, `sources` by id, the earnings event index |
| /fleet (lane 13) | the scoreboard's fleet figure per ranked operator and every fleet figure on file | competitor_snapshots, disclosed_metrics, operator_programs |
| /scoreboard (lane 1, 2026-12-22) | intro with a computed "figures date from X to Y" sentence, Scoreboard for the six ranked programs with stale markers and a supervision note on the miles row, unranked list of emerging programs. NOT the homepage and NOT in the nav until the snapshots are refreshed (lane 6) | latest competitor_snapshots per program, via lib/supabase/public.ts |
| /operators/[slug] (lane 2, 2026-12-22) | one page per ranked program (six slugs, `dynamicParams = false`, anything else 404): header, the four scoreboard figures through the same cell the scoreboard renders, cities grouped by status, up to 10 approved earnings mentions about the lead company, partner roles. NOT in the nav; reached from the operator names on /scoreboard | lib/operators.ts via lib/supabase/public.ts |
| /preview/scoreboard (bake-off A) | Scoreboard on fixture data under a "Fixture data, not real operators" banner; `notFound()` when `VERCEL_ENV` is `production`, noindex. For judging layout on a Vercel preview; delete once the scoreboard reads real data | lib/scoreboard-fixture.ts, no database |

Not yet built: /unit-economics, /financials, /safety, /outlook.

### Admin routes

Outer `app/admin/layout.tsx` is a passthrough (keeps `/admin/login`
public); the auth gate is `app/admin/(protected)/layout.tsx` (session
check, redirect to login). All mutations use `supabaseAdmin` and
revalidate "/" at minimum (2.6); milestones also /milestones; sources
/methodology/sources; site-content /methodology(/sources); programs and
snapshots /landscape; earnings review /earnings plus
`revalidatePath("/earnings/[slug]", "page")`, since a literal path does not
cascade to a child dynamic route (4.6a).

| path | purpose |
|------|---------|
| /admin/login, /auth/callback | magic link auth, Supabase callback |
| /admin | dashboard with row counts |
| /admin/{cities, companies, sources, fleet-snapshots, ride-estimates, financial-periods, disclosed-metrics, snapshots} | full CRUD (list, new, [id]); disclosed-metrics and snapshots show attribution/quality badges |
| /admin/milestones | CRUD plus publish toggle |
| /admin/earnings | events list with per-event pending/approved/rejected/dropped counts; filters (processing status, type, review state, period) via searchParams; "Review next unreviewed" jump |
| /admin/earnings/[id] | review queue: approve/reject/save per mention, mention status filter, needs-a-number guard, bulk approve (skips metric mentions with no number), metric promotion to disclosed_metrics on approve, drop log, reprocess, next-unreviewed link; event flips to 'reviewed' when no pending remain |
| /admin/earnings/[id]/source | the stored document rendered as extraction passages, cited passage highlighted; toggle between the passages extraction read and the full document |
| /admin/programs | CRUD with company x role checkbox matrix (roles replaced wholesale on save) |
| /admin/site-content, /admin/site-content/[key] | list + create key; edit (upsert) |
| /api/cron/scraper-health | daily Slack freshness report (deployment quarters, pilot rows, pending, overdue). Lane 5A: also reads `job_runs` and sends one WARN listing every scheduled job that is late, failing or on an empty streak; silent when all are healthy; a failed read is an error message and a 500 |
| /api/og/[kind]/[id] (4.6b) | social card renderer. Takes an id, never card text: a free-text endpoint would let anyone stamp arbitrary words on the site's branding, unfixable once share URLs circulate. Node runtime (fs reads the fonts). 6.4 and 7.1 add a `kind`, not a caller |

---

## Components

### components/sections/

- **PageShell:** async server component; nav and footer with
  "Last updated" from `getGlobalLastUpdated()`. Nav links only routes
  that exist (Scoreboard, Waymo, Landscape, Cities, Fleet, Earnings;
  Methodology as a meta-link on desktop and in the footer). From `lg` up
  the header is one pinned row. Below `lg` (lane 30) the links sit on
  their own row under the title and wrap, so all of them are on screen,
  and the header is not pinned. History, so it is not undone: a
  `slice(0, 4)` hid whichever section shipped last (4.6a), and the single
  scrolling row that replaced it hid the last two links on a phone with
  nothing to say so (found 2026-12-26).
- **ThesisHero:** hero with animated ride count (ThesisHeroCounter,
  client, Framer Motion). Prefers `getLatestDisclosedWeeklyRides()` over
  CPUC; caption reflects which. Serif pending state when both null.
- **Thesis:** renders `thesis_paragraphs` from `site_content`, else null.
- **KeyStats:** 4-tile band. Tile 1 prefers disclosed worldwide rides
  (`getLatestDisclosedWeeklyRides()`), CPUC fallback with derived label;
  tile 2 cities count (from `cities`, not disclosed_metrics); tiles 3/4 CPUC
  trips and miles scoped (2.2) to the latest complete calendar year, labels
  from data. All tiles use `<Metric>`; `--` when no data.
- **Operations:** server component. Fetches Waymo cities and CPUC
  quarterly data; composes CityLaunchTimeline, QuarterlyTripsChart,
  CoverageMapClient, methodology footnote.
- **NationalTrajectory:** server component (2.3), id="trajectory" between
  KeyStats and Operations. Renders DisclosedRidesChart over the
  weekly_rides series with framing copy and a footnote naming the latest
  company figure and the 1M target source.
- **RecentMilestones:** five most recent published milestones as
  MilestoneCards with "View all" link; null if none. id="milestones".

### components/ui/

- **Container, Prose, Heading, Button, Card:** design system primitives.
- **Deep dives** (lane 34): `/waymo` is its own page of sections;
  `/tesla` and `/zoox` are `components/deepdive/OperatorDeepDive.tsx`
  over `getOperatorProfile`, so a figure, city or quote there is the same
  row the profile and scoreboard show. Narrative is four drafts in
  `lib/copy-drafts.ts`. A section with nothing to show is left out.
  MILESTONES BELONG TO A COMPANY: every read filters by `company_id`
  (`getMilestonesForCompany`, `RecentMilestones`, the `/milestones`
  index). An unfiltered read shows one operator's history under
  another's name.
- **Scoreboard cells** (lane 32, owner's decision 2026-12-27): on the
  homepage `CellBody` runs `compact`: the number (`~` for a rounding, `+`
  for a floor, read by `figureBound` from the reviewed note), then the
  date as the link to the source, then "· press" (or regulator,
  community) when the figure is not the company's and "· old" past 100
  days. The tier's meaning, the date's meaning, the note and the stale
  sentence are in the number's tooltip. The operator profile does not
  pass `compact` and prints all of it. Do not add a line to the compact
  cell without the owner: he asked for it to be this short.
- **Milestones by fix file** (lane 35): `add_milestone` in the fix
  route inserts one dated, sourced event for a program's lead company,
  published. Insert only; a matching date and headline means it has run.
  The owner approved sourced milestones written live on 2026-12-27; he
  edits and deletes in the admin. One event, one source that states it:
  an event whose best source was a fan site was left out. OPEN: `milestones`
  has no evidence-tier column, so a figure in a milestone is attributed
  in its wording and by the publisher shown on its card. A column needs a
  migration and the owner's merge. Milestone reads
  filter by company since lane 34; do not write one before that is live.
- **Partial figures** (lane 33): what is known of a figure that is not
  disclosed as a whole ("300+ Cybercabs in Austin"). Stored in
  `disclosed_metrics` under its own metric name, `fleet_size_partial`,
  with `scope` saying what it covers, so no reader that asks for
  `fleet_size` can pick it up: it never fills, ranks or counts toward a
  cell. Proposed with `Candidate.partial` (`lib/refresh/propose.ts`),
  never published by rule (`partial_figure` in `decideAutoApply`), read by
  `partialLines` (`lib/scoreboard-data.ts`) and shown by
  `components/scoreboard/PartialLine.tsx` only under an empty cell. Do
  not "simplify" this into a scoped `fleet_size` row: that publishes one
  city's count as the operator's fleet.
- **WideTable** (lane 30): the wrapper for every public table. A
  scrolling, labeled, focusable region with a one-line "Scroll sideways"
  hint shown below the width at which the table fits. A new public table
  goes inside it; `scripts/test-phone-layout.ts` fails otherwise.
- **MentionQuote** display rules (lane 31): a quote that opens
  mid-sentence gets a leading ellipsis (`opensMidSentence`, `lib/prose.ts`);
  the kind chip follows the figure's metric where the stored type is a
  money type or "other" (`chipTypeLabel`). Display only; stored rows and
  the disclosure table's counts are unchanged.
- **Tooltip** (Radix, 8s auto-dismiss, mobile tap); **Metric** (value +
  info icon, tooltip with explanation/source/as-of); **Term** (dotted
  underline, glossary lookup by key).
- **MarkdownBody:** react-markdown + remark-gfm + rehype-raw; HTML
  comments pass through invisibly. Admin-authored content only, so
  rehype-raw is safe here.

### components/charts/

- **DisclosedRidesChart (client, 2.3):** Recharts ComposedChart, epoch-ms
  axis. Company disclosures: monotone line, filled dots; third-party: open
  dots, no line (so Tiger Global's 450K sitting above Waymo's own 400K reads
  correctly). Dots link to source; 1M end-2026 target as a dashed
  ReferenceLine.

### components/admin/

- **ConfirmDeleteButton (client):** two-step delete confirm for admin
  server-action forms (first click arms, second submits; disarms on blur or
  5s), replacing confirm() dialogs, which cannot work on server component
  forms. Used by every admin delete form (2.6).
- **MentionCard (client, 4.5):** one reviewable mention. Client only so
  the needs-a-number guard can track the type select and value input live:
  a metric-type mention with no number cannot be approved until a value is
  entered or the opt-out is ticked. The server action arrives as a prop, so
  the card is still a form post.

### components/operators/ (lane 2, 2026-12-22)
- `OperatorProfileView.tsx`: the whole profile from data already read; no
  clock, no data access, so it renders from a fixture as well as the database.
- `DisclosedFigures.tsx` (reuses the scoreboard's `CellBody`, so a figure
  cannot render differently on the two pages), `CityGroups.tsx`,
  `ProfileMentions.tsx`.

### components/scoreboard/ (bake-off A, 2026-12-22)

- **Scoreboard:** server component rendering `buildScoreboard()` output as
  a real table: operators as columns, the four measures as rows, row
  leaders bold, the overall leader's column in a 4px accent border, "Not
  disclosed" for null cells, a tier chip (Tooltip), as-of date and source
  link per disclosed cell, "N of 4 disclosed" per column. Scrolls sideways
  on narrow screens with the measure column sticky, inside a labeled,
  keyboard-focusable region with a "scroll sideways" hint. Optional
  props (lane 1): `staleCells` marks figures as possibly out of date,
  `cellNotes` adds a line under a figure, `measureLabels` renames a row.
  Rendered by `/scoreboard` and the fixture preview; NOT on the homepage
  or in the nav.

### components/landscape/ (3.3)

- **OperatorTable (client):** one row per program, public-serving first then
  by weekly rides. "not disclosed" for nulls; `~` on press-reported or
  estimated counts; cities as "public / total"; supervision pill;
  disclosure-quality badge with as-of month, tooltip with notes and source;
  partner roles under the operator name.
- **SupervisionStrip:** three bands (driverless public paid; supervised or
  not yet public; human is legal driver) from `isDriverlessPublic()` and
  the `human_is_legal_driver` supervision value.
- **CpucComparisonChart (client):** Waymo deployment-tier vs pilot-tier
  quarterly CA trips on a log scale (solid vs dashed); regulatory data
  only, from `getCpucComparison()`. Serif pending state until pilot rows
  exist.
- **OperatorMap (client) + OperatorMapClient:** lighter map than the Waymo
  CoverageMap: markers only, one color per program (`programColor()`),
  solid/ringed/hollow by status, hover popups, `region` prop 'us' |
  'world' (naturalEarth for world). US frame also draws the state presence
  fill, gated on program supervision; world frame does not. Client wrapper
  renders the program and state legends.

### components/earnings/ (4.6a)

- **EventCard:** one source document on the timeline. With approved mentions:
  period, type, date, the statements-and-figures mix, two previews, permalink
  and source links, plus "review in progress" until the event settles to
  `reviewed`. Silent: a thin muted row carrying its `presence` sentence.
- **MentionQuote:** one approved quote that is genuinely prose. Serif
  blockquote, speaker as `<cite>`, mention-type chip, and a figure chip
  reading "(published)" in accent when the mention promoted. `compact` for the
  timeline, full for the permalink.
- **DisclosurePosture (4.6b):** register by fiscal quarter over every approved
  mention, as a shaded but readable `<table>` rather than a chart. Server
  component, no client JS. Counts are always printed, so shading is decorative
  and an empty quarter reads as empty. **EarningsTimeline (4.6b, client):** the
  `?q=` filter; must sit in a Suspense boundary because of `useSearchParams`.
  **TimelineGroups:** the grouped list, rendered by the server as that
  boundary's fallback and by the filter with a narrowed list, so the two
  cannot diverge.
- **TableReading:** a quote that is a row from a financial table. Leads with
  the figure from `extracted_metric`, identifies it by the table's own section
  and row labels, demotes the row as filed to an audit line. Never a
  blockquote. **Mention:** dispatches on `isTableReading()`.

### components/milestones/

- **MilestoneCard:** shared by the listing and landing page. Date, tag
  chips (`tagLabel`), headline, body preview (line-clamp-3), annotation.
  `linked` prop wraps in a Next.js Link.

### components/operations/

- **CityLaunchTimeline (client):** vertical accordion of cities with a
  launch_date, ascending. Status badges (2.4): Public accented,
  Waitlist/Employee outlined, Announced/Paused muted. One panel open at a
  time, Framer Motion height animation.
- **QuarterlyTripsChart (client):** Recharts LineChart of CPUC quarters,
  signed QoQ growth in the tooltip. Framing paragraph sums the latest
  complete year from data (2.2), verb matching the sign; footnote derives
  the next CPUC due date from lib/cpuc-calendar. Pending state when empty.
- **CoverageMap (client):** Mapbox via CoverageMapClient (dynamic, ssr
  false). One uniform dot per city (solid public, ringed limited), colored
  by cohort; cities with sq_mi also get a true-to-scale polygon that
  emerges from behind the dot on zoom, halo fading by z8. State presence
  fill beneath at 0.35 opacity. Wrapper legends state shading, dot color
  (cohort ramp via `getBucketLegend`), and dot shape.

---

## Libraries and integrations

### lib/

- **home-latest.ts (lane 49, pure):** the two lists under the homepage's
  scoreboard. `latestDisclosures` picks the newest approved quotes that
  state an operating figure (fleet, cities, rides, miles; a quote filed as
  guidance is a target and is left out, 49c) out of
  `getEarningsTimeline()`, newest document first, two per document, five
  in all; `latestChanges` takes the newest lines of `buildChangelog`,
  folding cities that took the same status on one day into one line and
  skipping the oldest day of a capped read. Drawn by `components/home/LatestDisclosures.tsx` (through
  `components/earnings/Mention.tsx`) and `components/home/LatestChanges.tsx`
  (through `Change`, exported from `ChangelogBody`), loaded by
  `components/home/HomeLatest.tsx`, which `app/page.tsx` renders under
  `WhoIsAhead`. Kept out of `WhoIsAhead` because the scoreboard's
  "changed" marks must never read the changelog's capped list.
- **sections/SectionNav.tsx (lane 65):** the row of links under a deep
  dive's opening that jump to its sections. Plain anchors. On `/waymo` the
  list is written in the page (Trajectory, Operations, Milestones,
  Financials); on `/tesla` and `/zoox` `OperatorDeepDive` builds it from
  the sections present, so an absent section gets no link. A new section
  on a deep dive needs its link added here.
- **sections/WaymoFinancialsTeaser.tsx (lane 65):** section `#financials`
  at the foot of `/waymo`: what the financials page holds and one button
  to it. It prints no figure on purpose.
- **sections/KeyStats.tsx, `ridesShownAbove` (lane 65):** on `/waymo` the
  ribbon sits directly under the big ride count and holds three figures;
  the ride count is not repeated.
- **scoreboard.ts, `FIRST_COLUMNS` (lane 63):** Waymo, Tesla and Zoox take
  the first three scoreboard columns in that order (the owner's decision of
  2026-12-29); every other column follows by rows led, then paid rides, then
  name. Placement only: bold cells, rows led and the overall leader's mark
  are still decided by the figures. The data files follow the same order.
- **deep-dives.ts, `cityRecordsNote` (lane 62):** under a "Cities live"
  figure from the press or a community count, the page's own sourced city
  records are stated beside it when they differ ("This page's city records
  show one city open to the public."). Never under a company or regulator
  figure, never when an open city's record has no source. Passed to
  `DisclosedFigures` as `citiesNote` by the operator profile and the deep
  dive. Reason: the Zoox cell read 3 above a sentence counting one, and
  the cited article gives no count, so no hand-written note could be true.
- **data-fixes.ts, `city_open_since_launch` (lane 62):** the one fix op
  that touches a city. It sets `public_access_date` to the row's own
  `launch_date` on a public city still holding an open date in the
  expected month, and requires the cited page to be a source on file. No
  date is typed. The fix route still cannot change a figure's value, date
  or tier.
- **other-bets.ts (lane 60):** `otherBetsRevenue` picks each quarter's
  reported Other Bets revenue from approved Alphabet table readings already
  on the earnings pages, under strict rules (Alphabet's document, the Other
  Bets row outside the loss section, read as revenue for the document's own
  quarter, column check clean, the figure one of the row's cells). Two
  filings that disagree withhold the quarter. A row whose heading names no
  year is used only when the cell before the figure equals the year-earlier
  quarter as its own filing reported it (lane 61). Shown by
  `components/waymo/OtherBets.tsx` above the revenue build on
  `/waymo/financials`, each figure linked to its filing's page. Disclosed,
  never a model input; `scripts/test-other-bets.ts` fails if a model file
  imports it.
- **landscape-types.ts, `regulatorLatest` (lane 58):** one sentence from
  the newest quarter each California carrier has filed, shown under the
  regulator paragraph on `/landscape`. The paragraph's draft is framing
  only and states no count. `SITE_AUTHOR` (`lib/site.ts`) is the name in
  the footer of every page (`PageShell.tsx`).
- **data-fixes.ts, `set_metric_source` (lane 56):** the fix route can
  point a figure at the source row of a filing already on file, named by
  filer, type and fiscal period. `decideMetricSource` refuses unless the
  figure still cites the expected host, exactly one filing matches, and the
  words the fix gives are found in the filing's stored copy. No address is
  typed and no source is inserted. Value, date, tier and note are untouched.
- **figure-bound.ts, `shownValue` (lane 56):** a figure whose reviewed note
  carries the refresh route's "Converted:" mark is printed to its first
  three digits, a floor rounded down. Display only: `formatBounded` and the
  profile figure in `Scoreboard.tsx` use it; rankings, data files and
  citations read the stored value.
- **visits.ts (lane 55):** `VISIT_LINES`, the two sentences that say what
  the site counts about a visit, shown on the methodology page at all
  times, and `isCountedPath`, which keeps admin, sign-in and API paths out
  of the count. The count itself is `@vercel/analytics`, loaded only by
  `components/site/VisitCount.tsx` from the root layout, and collects
  nothing until Web Analytics is switched on in the Vercel project.
  `scripts/test-subscribe.ts` allows this one counting package and no
  other, and only while the lines are shown. Plan
  `plans/lane-55-preview-prep.md`.
- **data-fixes.ts, `review_mention` (lane 54):** the fix route can approve
  or reject one quote still waiting in the review inbox, named by the eight
  id characters the inbox report prints and by its opening words.
  `decideMentionReview` allows only what the report itself advises
  (`recommendMention`, worked out again from the live row), and an approval
  only where `approvalPublishesFigure` (`lib/review/triage.ts`, the admin
  page's own rule) is false. It writes `review_status`, and on an approval `auto_approved_at`, so the
  approval is listed on `/admin/auto-published` with its undo. It marks a
  document reviewed once nothing in it is waiting. "Needs your eye"
  is always refused. Owner's yes of 2026-12-28; plan
  `plans/lane-54-inbox-obvious.md`.
- **data-fixes.ts, `set_program_name` (lane 48):** the fix route can
  change the name a program is shown under (`operator_programs.display_name`),
  guarded by the name it expects to find; never the slug. Every page reads
  a program's name from that one column, so "Waymo One" became "Waymo"
  by one fix, `data/fixes/2026-12-28-waymo-name.json`.
- **country-tiers.ts (lane 47, pure), country-fill-layer.ts and
  `public/world-countries.json`:** the World view's shading.
  `computeCountryTiers` gives each country (the ISO code on its city
  rows) the highest tier any city has reached, by `tierForStatus`, the
  states' rule; the United States is one country. `boundsOf` frames the
  view. The outlines are Natural Earth, 110m plus 50m shapes for small
  places, a code and a name each. `landscape-markers.ts` words a marker
  that stands for several cities. The landscape page has one map,
  `OperatorMapClient`, with a United States / World switch; each view
  mounts its own `OperatorMap`.
- **marker-spread.ts (lane 45, pure):** `spreadOverlaps(points, gap)`
  takes markers in screen pixels and sets apart any that would overlap:
  two side by side, three or more on a ring, a lone one untouched.
  `MARKER` holds the landscape map's marker sizes.
  `spreadOnMap` wraps it for a map, taking the map's own project and
  unproject. `groupOverlaps` (lane 47) is the landscape map's version:
  within a group one marker per operator, groups joined when their
  markers would touch. Each map runs its function at load and on every
  `zoomend`: `components/landscape/OperatorMap.tsx` groups (cities
  sorted by program then name); `components/operations/CoverageMap.tsx` (live and
  announced cities as one set; service areas stay true) and
  `components/deepdive/DeepDiveMap.tsx`. State shading keeps each city's
  true point everywhere.
- **operator-colors.ts (lane 44, pure):** the one table of operator
  colors, by program slug, each close to the operator's brand, with the
  source of each and how sure it is in the file's header. `programColor`
  for maps and legends, `companyColor` for the CPUC chart's company
  keys, gray for an operator with no color. Used by
  `components/landscape/OperatorMap.tsx`, its legend, the CPUC chart and
  `deepDiveInk`. `colorDistance` (CIE Lab) backs a test that keeps every
  pair 25 apart. The Waymo deep dive's own map and the state shading
  stay on the site's navy.
- **waymo-revenue.ts (lane 43d, pure) and waymo-revenue-data.ts (the one
  read):** the Waymo revenue build at `/waymo/financials`, the first and
  only model on the site. `usableDisclosures` keeps a weekly ride count
  only when it is the company's, in the company tier, with an https
  source and no note saying its rides were not all paid
  (`notAllPaidNote`), and names every other row as not used with a
  reason. `paceOn`
  is the straight line between two disclosures and null outside them;
  `ridesBetween` is the area under it; `buildQuarters` and `buildYears`
  cut that into calendar quarters and years, clipped to the disclosed
  span and flagged `whole` or not. `readFare` validates the reader's fare
  ($1 to $200, default $20, the owner's choice). The read filters by
  Waymo's company id. Since lane 44 the build is drawn as a statement:
  `statementColumns` gives a column per quarter, oldest first, with each
  year's total after its last quarter, and the component draws a row per
  line (stated counts, average pace, rides, fare, revenue) with the line
  names pinned and the table opened at its latest period.
  `components/waymo/RevenueBuild.tsx` is a client
  component rendered on the server at the default fare, so every figure
  is in the HTML; typing a fare reworks the dollar columns in place. The
  CSV route beside the page is the build at the default fare. Rule
  (AGENTS.md, methodology "Models", version 1.1): a model value is
  labeled "model", never bold, and never on the scoreboard, in a ranking,
  in the data files or in the changelog. `test-waymo-revenue.ts` fails if
  any of those files imports the model.
- **waymo-utilization.ts (lane 50b, pure) and waymo-utilization-data.ts
  (the one read):** Waymo's paid rides per vehicle per day, the second
  model, on `/waymo/financials` under the revenue build
  (`components/waymo/Utilization.tsx`, a server component). `usableFleet`
  takes the `fleet_size` rows on file for Waymo and keeps those the company
  stated on its own page, by the ride counts' rule; a regulator's count and
  a press report are listed as not used. `utilization` sets each against
  the ride count stated the same day, or against the pace on the straight
  line between the counts either side (a model value, shown to the nearest
  thousand); a fleet size dated outside the counts gets no figure. The
  ride counts are the revenue build's own `used` list, passed in by the
  page, so the two models cannot stand on different counts.
  `RideDisclosure.floor` (read from the reviewed note by
  `lib/figure-bound.ts`) lets the sentence say "more than". Whole numbers
  only. Methodology version 1.2. `test-waymo-utilization.ts` fails if a
  record file imports it or anything in the section is bold.
- **cpuc-miles.ts (lane 50c, pure) and cpuc-miles-data.ts (the reads):**
  how a carrier's California miles divide, from the six columns migration
  0025 added to `ride_estimates`. `milesQuarters` shows a quarter only when
  it has a trip count, all three mileages, an https link to its filing, and
  mileages that add up to the filed total within half a percent; any other
  quarter is listed with the reason. Filed lines (trips, Period 3, 2, 1,
  their total) are the record. The lines under them (share with a
  passenger, miles per trip, passengers per trip) are **derived**: one
  filed number over another from the same filing, nothing assumed; marked
  "derived", kept off the scoreboard, rankings and data files (methodology
  1.3). Drawn by `components/cpuc/MilesSplit.tsx` on `/waymo/financials`
  (Waymo's deployment rows) and `/zoox` (the Zoox program's pilot rows).
  `components/ui/OpenAtEnd.tsx` opens a statement-shaped table at its
  newest column; `WideTable` gains `fitsFrom="always"` for a table that
  needs no hint.
- **source-checks.ts (lane 51b, pure) and source-checks-data.ts (the
  reads):** the public page `/data/freshness`
  (`components/data/FreshnessBody.tsx`). One entry per job in
  `JOB_EXPECTATIONS`, the list `/admin/health` uses; `SOURCE_WORDS` adds
  the reader's wording and a test fails for a job without any. A source is
  current, late, waiting (no success yet and a log younger than its limit,
  51c) or never read: late when its last successful read is older
  than `cadenceHours * (toleratedEmptyRuns + 1)`, the tolerance the health
  page gives it. The last success comes from `public_source_checks()`
  (0026) through the public client; `job_runs` is never read directly and
  the service role is not used. The newest record per source comes from
  public tables. Linked from `/data` and from the footer's "Last updated"
  line; read by the live site check.
- **map-popup.ts (lane 52, pure):** `popupHtml(operator, city, lines)` is
  the popup of every city marker on every map: operator bold, city under
  it, gray lines after, everything escaped. `OperatorMap`, `DeepDiveMap`
  and `CoverageMap` call it and write no popup markup themselves
  (`test-map-popup.ts`). `CoverageMap` takes the operator's name as a prop,
  read from the company row by `Operations.tsx`.
- **Waymo financials (lane 52):** `/waymo/financials` is headed "Waymo
  financials"; the revenue build is its first section (`#revenue-build`),
  then `#rides-per-vehicle`, then `#miles-split`. `passengerSteps`
  (`lib/cpuc-miles.ts`) finds neighbouring quarters where passengers per
  trip moved by a fifth or more, and `MilesSplit` prints one line for each.
- **cpuc-trips.ts (lane 50d, pure):** `quarterTrips(row)` is a CPUC
  quarter's trip count: `trips_total` as filed when the row has it, else
  the old `rides_per_week * 13` (up to twelve short). Every page that shows
  California trips reads through it (`lib/landscape.ts`,
  `components/sections/Operations.tsx`, `KeyStats.tsx`); a test fails if
  one rebuilds trips from the weekly rate. The mileage table shows the
  filing's own total (`shownTotal`) and names any quarter whose three
  mileages add up to something else (`totalGaps`).
- **The scraper and the split (lane 50c):** `parseMonthCsv` reads the
  split's columns by header name and yields null for one that is missing or
  not a number; `aggregateQuarter` sums a figure only when every month has
  it; `sameSplit` makes a row with a missing or restated split count as
  changed; `needsSplit` (exact trip count missing) sends the run back to a
  quarter it would otherwise skip, once; `keepStoredSplit` keeps a stored
  figure when a later read cannot find it (a renamed column must not blank
  a filed figure). Both reads of existing rows now
  stop the run when they fail: read as "nothing on file", a failed read
  would have inserted every quarter again.
- **deep-dive-map.ts (lane 43c, pure):** the cities a deep dive's map
  plots: the same sourced records the page's sentences count
  (`hasStatusSource`), each at its own point or, for a row with none, at
  its city's centre from a small table in this file. A city with neither
  is named under the map. `deepDiveMapLine` writes the sentence above the
  map from the plotted cities. `components/deepdive/DeepDiveMap.tsx` draws
  markers and the shared state shading; a city where a human drives is
  gray and never shades its state. No service area is drawn. Registered
  in `chart-tables.ts` beside `MapCityList`.

- **waymo-map.ts (lane 43b, pure):** which Waymo city rows the operations
  map plots. A launched city as before; an announced city as a hollow
  marker with no launch date, cohort colour or service area. The state
  shading gives it the lightest step (`state-tiers.ts`, unchanged). Nothing
  that counts cities live reads "announced" (`CARRYING` in `city-pages.ts`,
  `getCitiesServed` in `KeyStats.tsx`). `restLabel` in `city-pages.ts` is
  the short line on the cities index and says when a confirmed city
  carries nobody yet.
- **refresh/city-status.ts, `create.place` (lane 43b):** the city status
  route could create a row only in a metro area already on file
  (`metro_like`). An entry can now state the metro area, country and
  coordinates itself, for a city in a metro area new to the site. A quote
  that introduces a list may be the list's own heading ("Up Next"), since
  the list check that follows is the stricter one.

- **links.ts (lane 43a, pure):** `isOutsideLink(href)` and the attribute
  pair every link that leaves the site carries (`target="_blank"
  rel="noopener noreferrer"`). `MarkdownBody` branches on it for links in
  owner-written text. `scripts/test-source-links.ts` reads every `<a>` on
  the public pages and fails if one that leaves lacks the pair.
  `formatMonthYear` in `components/scoreboard/Scoreboard.tsx` is the
  scoreboard's short date ("Dec 2026"); the full date stays in the tooltip.

- **voice.ts, takeaways.ts, page-copy.ts (lane 42a, all pure):** the
  site's wording. `takeaways.ts` builds each page's first sentences from
  the data the page already loaded (who leads the scoreboard, the
  largest stated fleet, the city with the most operators, how many
  documents are silent, what changed in 30 days); it holds no operator's
  name. `page-copy.ts` holds the fixed lines, headings and search
  descriptions for those pages, so wording is reviewed in one file.
  `voice.ts` is the checker for the rules in `plans/voice.md` that can be
  stated exactly (no speaker, no listed word, no reversal, no dash as
  punctuation, no question, sentence and intro budgets). It cannot judge
  quality. Since lane 42b the check also covers the deep dive, Waymo and
  landscape drafts in `copy-drafts.ts`, every glossary entry and the Texas
  caveat, and since lane 42c the methodology draft, the two earnings
  drafts (now in `page-copy.ts`) and the document-state lines.
  `components/ui/LinkedSentence.tsx` links one phrase of a
  `page-copy` sentence. Owner text in `site_content` still wins over any
  draft.

- **subscribe.ts (lane 41b, pure), subscribe-env.ts, subscribe-store.ts
  (server-only), email/resend.ts:** the subscribe box. `subscribe.ts`
  holds every rule (settings, address check, the confirmation email,
  `requestSubscription`, `confirmSubscription`, `unsubscribe`) with the
  database, sender and clock passed in. `subscribe-env.ts` answers "is it
  open?" without loading the service-role client (the footer of every page
  asks). `subscribe-store.ts` is the only code that touches `subscribers`
  and `subscribe_attempts`, with the service role. Form:
  `components/subscribe/SubscribeForm.tsx` (no JavaScript), posted to
  `app/(public)/subscribe/actions.ts`. One-click unsubscribe:
  `app/api/unsubscribe/route.ts`. Counts: `/admin/subscribers`.
- **texas-authorized.ts (lane 36b, pure), texas-authorized-data.ts:** the
  Texas DMV count shaped for display. `isTexasRow` is the one filter;
  `texasSeries` (one operator, newest first), `texasLatest`, `texasMatrix`
  (companies by report, for /fleet). `ScoreboardLiveInput.authorized`
  carries the newest count per ranked operator through the shared read
  (`readMetricsByCompany` now also asks for `tx_authorized_vehicles`).
  Components: `components/regulators/TexasAuthorized.tsx` (cell line,
  operator series, company comparison). Data files: status `authorized`.
- **data-fixes.ts:** gains `set_source_title` and `decideSourceTitle`
  (2026-12-27, approved by the owner that day): the fix route may correct the
  title a source is listed under, matched on the exact old title, and
  nothing else about a source.
- **changelog-feed.ts (lane 40c, pure):** `changelogAtom` turns the days
  `buildChangelog` returns into an Atom document (newest 100 entries).
  Served by `app/(public)/changelog/feed.xml/route.ts`, hourly, from the
  same read as the page. Ids are tag URIs and row ids, independent of the
  site's domain. `LOG_BEGAN` moved to `lib/changelog.ts` (the component
  re-exports it). The site check reads the feed as a machine file.
- **scrapers/txdmv.ts (lane 36a, pure), txdmv-run.ts, pdf-text.ts:** the
  Texas DMV "Company and Vehicle Summary Report". `pdfTextItems` returns a
  PDF's text with coordinates (`pdfjs-dist`, a development dependency used
  only by scheduled jobs). `parseTxReport` assigns each name to the count
  nearest it in height and accepts a reading only if it reconciles with
  the report's own printed totals. `planTxMetrics` turns it into
  `disclosed_metrics` rows, metric `tx_authorized_vehicles`, tier
  regulatory. `runTxdmvScrape` takes its fetchers and database as
  arguments. Runner: `scripts/run-scraper-txdmv.ts`; workflow
  `scrape-txdmv.yml` (Tuesdays and Fridays, dry run on demand); heartbeat
  `scrape-txdmv`. Nothing on the site reads the metric until lane 36b.
- **refresh/polite-fetch.ts:** `fetchBytesAllowed` (lane 36a) fetches a
  file as bytes under the same robots.txt and per-host wait rules as
  `fetchAllowed`.
- **data-export.ts (lane 38, pure) + data-export-data.ts:** the data files.
  `scoreboardExportRows(input, board, today, sources)` takes exactly what
  the homepage renders (`ScoreboardLiveInput` and `buildScoreboard`'s
  output) and returns one row per operator per measure in the homepage's
  order, plus a row per partial figure. A blank is status "not disclosed"
  or "withheld" with a null value, never zero. `toCsv` (RFC 4180, formula
  guard on text fields), `toExportDocument` (JSON with license, measures,
  reading rules), `datasetCitation`, `LICENSE` (CC BY 4.0, the owner's
  decision of 2026-12-27). `getScoreboardExport()` makes the homepage's
  read and one read of `sources` by URL for titles.
- **changelog.ts (lane 40b, pure) + changelog-data.ts:** `buildChangelog`
  turns `public_changes` rows into days of entries; every lookup is
  lenient because the log has no foreign keys. `changedCellKeys` returns
  the scoreboard cells whose shown figure (same number, same date) the log
  wrote in the last 30 days; `WhoIsAhead` passes them to `Scoreboard` as
  `changedCells`, and the compact cell prints "changed".
- **methodology-versions.ts (lane 40b):** the methodology's version and its
  log of rule changes, newest first. A rule change adds an entry in the
  pull request that makes it.
- **citations.ts (lane 38b, pure):** `figureCitation` (null for an
  undisclosed, withheld or unsourced figure; a press or community figure
  says the company did not state it), `eventCitation`, and `FIGURE_ANCHOR`,
  the id each figure carries on `/operators/[slug]`. `CiteDisclosure`
  (`components/ui/`) is a `details` element, so it opens with JavaScript
  off; `DisclosedFigures` renders one under each citable figure when given
  `cite`, and the earnings permalink ends with a "Cite this" block.
- **chart-tables.ts (lane 39b):** `BROWSER_DRAWN`, the registry of every
  component that draws in the browser (three Recharts charts, two Mapbox
  maps), the server component that carries what it plots as text, and
  every file that renders it. `FiguresDisclosure` (`components/ui/`) is
  the `details` wrapper; `DisclosedRidesTable`, `QuarterlyTripsTable`,
  `CpucComparisonTable` and `MapCityList` are the text. A new chart or map
  fails `scripts/test-chart-tables.ts` until it is registered with one.
- **site.ts (lane 38, 39a):** `siteOrigin()` and `isSitePublic()`, the one
  definition of each, used by the root layout, `proxy.ts`, `robots.ts`, the
  sitemap and the data files. Each variable is read by name, never through
  the `process.env` object, because `proxy.ts` depends on it.
- **site-map.ts (lane 39a, pure):** `STATIC_ROUTES` (every public page
  without a parameter; a test walks `app/` and fails on a page that is
  neither listed nor in `EXCLUDED_ROUTES`), `sitemapEntries`,
  `robotsRules`, `llmsText`, `datasetJsonLd`. `DatasetJsonLd`
  (`components/data/`) renders the markup on `/` and `/data`.
- **figure-bound.ts (lane 38):** `figureBound`, moved out of the scoreboard
  cell so the cell and the data files read one rule; the cell re-exports it.
- **state-tiers.ts (client-safe) + state-fill-layer.ts:** the state fill.
  Tier from `cities.status` (public 3, waitlist/employee 2,
  announced/paused 1), gated by `supervisionCountsAsDriverless`;
  `computeStateTiers` ray-casts against `public/us-states.json` with a bbox
  prefilter, highest tier wins, warns in dev when a city matches no state.
  `addStateFill` inserts fill and outline below the base water layer and
  no-ops if the fetch fails. Ramp #EDF2F7/#C6D4E2/#9FB6CC.
- **last-updated.ts:** `getGlobalLastUpdated()` max timestamp across data
  tables (PageShell footer). **milestones/tags.ts:** `MILESTONE_TAGS` (8
  slugs) + `tagLabel()`, single source of tag vocabulary. **cohorts.ts:**
  `getCohortBucket()` / `getBucketLegend()` for CoverageMap coloring.
  **notify.ts:** `notifySlack(message, level)`. **site-content.ts:**
  `getSiteContent(key)`. **glossary/index.ts:** 23 terms.
- **cpuc-calendar.ts:** pure filing-calendar logic (deadlines May 1/Aug 1/
  Nov 1/Feb 1, overdue-with-grace, label parsing); dependency-free.
  Scraper and extraction internals (why each parser looks the way it does)
  live in `build-log.md`; these bullets say what exists.
- **scrapers/cpuc.ts:** `runCpucScrape()` over cpuc.ca.gov quarterly zips.
  Deployment tier (2.2) upserts Waymo ride_estimates, restatements in
  place, Slack WARN past grace; pilot tier (3.4) writes per-program rows
  for `PILOT_CARRIERS` (Zoox, Nuro), DRIVERLESS data only, a miss reported
  with its reason (no folder, no driverless month-level data), never as an
  error. File choice is `pickDeploymentMonthFile()` / `pickPilotMonthFile()`
  over `isMonthLevelFile()` + `inDriverlessFolder()` (fix(2.2)), tested
  against every zip layout in `__fixtures__/cpuc-zip-listings.json`;
  `zipAvailability()` decides posted vs not. **cpuc-xlsx.ts** reads Zoox's
  pre-Q2-2026 xlsx. Non-template filers (Aurora, Tensor, WeRide, Nuro's
  Drivered workbook) out of scope.
- **cpuc-calendar.ts** also holds `classifyMissingQuarter()` (fix(2.2)):
  ingest_failing / pending / overdue / unknown, from the zip's availability
  and the calendar. scraper-health uses it.
- **scrapers/sec-edgar.ts (4.2):** `runEdgarScrape({since?})` over the
  submissions API for `EDGAR_FILERS`; 10-K, 10-Q, 8-K item 2.02 only;
  dedupes on accession_number; primary doc plus EX-99.1 to Storage;
  creates sources and 'pending' events. Needs SCRAPER_USER_AGENT.
- **operators.ts (lane 2, 2026-12-22):** `getOperatorProfile(slug)` and the
  pure helpers behind it: `groupCitiesByStatus`, `mentionSubjectId`,
  `selectProfileMentions` (drops anything not approved, a third guard after
  RLS and the query filter), `profileFigures` (lane 1's mapping, so figures
  match /scoreboard). Returns null for an unranked slug before any read.
- **scoreboard-copy.ts (lane 2):** the "recorded" date label and the
  "Autonomous miles" row label, shared by /scoreboard and the profiles.
- **scoreboard-data.ts, per-figure rows (lane 6, 2026-12-22):**
  `figuresForProgram(snapshot, metrics)` is now the one place an
  operator's four cells are decided, for `/scoreboard` and the profiles
  alike. Per measure it shows the better of the snapshot column and the
  newest `disclosed_metrics` row for the lead company: company or regulator
  over press or community first, then the newer date, a tie to the
  per-figure row. Slugs in `METRIC_FOR_MEASURE` (`fleet_size`,
  `cities_count`, `autonomous_miles_cumulative`, `weekly_rides`). A row
  with no source link or an unknown tier is never shown. Cells from a
  per-figure row are labeled "as of"; snapshot cells stay "recorded".
- **scoreboard-data.ts (lane 1, 2026-12-22):** maps the latest
  `competitor_snapshots` row per program to scoreboard cells
  (`snapshotToCells`, `programsToScoreboardInput`), with
  `tierForQuality()` (earnings_disclosed counts as company_disclosed,
  estimated as community_tracked so it cannot lead; an unknown value
  throws), `isStale()` / `staleCellKeys()` (over 120 days, reference date
  passed in) and `asOfRange()`. `RANKED_PROGRAMS` and `EMERGING_PROGRAMS`
  are the launch set by program slug. `getScoreboardLiveInput()` is the
  only database read. A snapshot with no usable source URL is withheld
  (`hasUsableSource`, `withheldMeasures`): its figures are not shown or
  ranked, and the cell reads "Withheld: no source on file". One tier per
  snapshot row, so an operator's four
  cells share a tier: a known limit until figures carry their own tier.
- **scoreboard.ts (bake-off A, 2026-12-22):** `buildScoreboard()`, pure.
  Row leader is the highest eligible value (null never leads and is never
  zero; community-tracked values are shown but cannot lead; ties make every
  tied operator a leader). Columns order by rows led, then paid rides, then
  name; the first column is the overall leader only if it leads a row. No
  blended score. **scoreboard-fixture.ts:** six invented operators for the
  preview, never real names or figures. Spec:
  `plans/bakeoff-a-scoreboard.md`.
- **scrapers/transcripts.ts (4.3):** `runTranscriptScrape({fromYear?})`
  discovers Motley Fool transcripts via their monthly sitemaps, parses
  current and pre-2025 layouts to speaker turns, writes page.html plus
  turns.json and 'pending' events; a 429 or blocked page aborts the run.
- **scrapers/transcripts-ir.ts (4.13):** parser and ingest for Alphabet
  Investor Relations event pages, for the quarters Motley Fool never
  publishes (Q3 2024, Q1 2025, Q2 2026). Not a scraper: abc.xyz answers
  non-browser requests with a Cloudflare challenge and we do not work around
  it, so a person saves the page from a browser and
  `scripts/ingest-ir-transcript.ts --file ... --url ... --period ... --date ...
  [--write]` reads that file. Writes the same `SpeakerTurn[]` at the same
  Storage keys as the Fool parser, so extraction, the source viewer and the
  public pages need no change. `checkIrIngest` refuses the wrong quarter, the
  wrong URL, a challenge page or a short parse before anything is stored.
  `textOf` in `transcripts.ts` is exported for it.
- **extraction/ (4.4, 4.5):** `schema.ts` (zod contract, version, model,
  prices); `text.ts` (document to labelled passages `p{i}`/`t{i}`, table
  rows prefixed with caption and header, relevance filter plus one
  neighbour, ~12K chunks, `verifyQuote`); `extract.ts` (forced tool use,
  shape repair, per-mention validation, speaker from the passage not the
  model, injectable `ModelCaller`, drops described not counted);
  `drop-log.ts` (4.5, convention below); `run.ts` (`runExtraction({limit,
  eventId, includeFailed, reprocessBelowVersion})` dedupes identical
  metric/value/period mentions, replaces only pending rows on re-run,
  records usage, writes the drop log, Slack cost line). Zero relevant
  passages = 'extracted', 0 mentions, 0 model calls. Entry
  `scripts/run-extraction.ts`; tests 21/6/9/14 across the four suites.
- **job-runs.ts (lane 5A, 2026-12-22):** `recordRun(job, fn)` writes a
  `running` row to `job_runs`, runs the job, and finishes the row `ok`,
  `empty` or `failed`. Zero rows fetched is `empty` unless the job states
  why zero is expected. If the row cannot be written the job runs anyway
  and Slack is told. Also the four pure mappings from each job's result to
  a heartbeat (`cpucOutcome`, `edgarOutcome`, `transcriptOutcome`,
  `extractionOutcome`), which is where "is zero expected" is decided.
- **job-health.ts (lane 5A):** pure `assessJobs(runs, expectations, now)`
  giving each job `healthy`, `late`, `empty_streak` or `failing`, plus
  unknown job names; `JOB_EXPECTATIONS` (cadence, tolerated empties,
  timeout per job, keyed by workflow file name); `unhealthySummary`.
- **refresh/propose.ts (lane 6, 2026-12-22):** the pure rules for turning
  a researched candidate into a proposal: `robotsAllows` (RFC 9309
  matching), `quoteInPage` (the same page-to-text step and normalizer the
  inbox uses at approval, so a quote that passes here passes there),
  `buildProposal` (validated by the inbox's own `validateDisclosedMetric`,
  always `gate_decision: inbox`), `runFailed` (proposing nothing is a
  failure). `scripts/propose-refresh.ts` does the fetching and writing.
- **review/apply-plan.ts (lane 5C, 2026-12-22):** pure `planApply(proposal,
  payload, ctx)`: what approving a proposed change would do (insert,
  update or refuse, with reasons). Holds the table whitelist
  (`APPLY_TABLES`, today only `disclosed_metrics`), the figure validation,
  the stale-target and duplicate checks, and plain words for the publish
  gate's reasons. Everything that can refuse an approval is here and tested.
- **review/inbox.ts (lane 5C):** service-role reads and writes behind
  `/admin/review`. `approveProposal` reads the proposal, checks its quote
  word for word against the stored source document (`sources.storage_key`,
  same normalizer as extraction), asks `planApply`, then makes one call to
  the database function `approve_proposed_metric` (0016, 0017), which
  publishes the figure and settles the proposal together. A source with no
  stored document cannot be approved. `rejectProposal`.
- **admin-health.ts (lane 5B, 2026-12-22):** `getAdminHealth(now)`, the
  service-role reads behind `/admin/health` (job assessment plus data
  freshness). Every read throws on error; a failed count is never a zero.
  `admin-health-view.ts` holds the pure display rules (a job with no rows
  is "Never run" whatever else is true; unhealthy rows first).
- **job-health-read.ts (lane 5A):** `readJobRuns(client, expectations)`,
  per job because Supabase caps a response at 1000 rows. Service role only.
- **publish-gate.ts (Bake-off B):** `decidePublish()` checks two model
  readings, the primary quote verification result, source tier and published
  history. It returns all review reasons in rule order before considering
  a duplicate (`noop`) or a new fact (`publish`). Only
  `scripts/test-publish-gate.ts` calls it. Extraction and promotion are unchanged.
- **earnings-mentions.ts (4.5, client-safe):** `MENTION_TYPES`,
  `METRIC_PROMOTION` (ride_count -> weekly_rides, city_count ->
  cities_count, fleet_size -> fleet_size), `REVIEW_STATUSES`,
  `EVENT_TYPES`, `PROCESSING_STATUSES`: one vocabulary for the review
  queue's client components and the zod enums in extraction/schema.
  **earnings-review.ts (4.5, server):** `getMentionCountsByEvent()` and
  `getNextUnreviewedEventId(excludeId?)` (oldest event still pending).
  **earnings-promote.ts (fix(4.5), 4.12, server):** `decidePromotion()`
  (pure, tested) now takes an already-resolved slug and filters candidates on
  `metric`; `promoteMetric()`, `withdrawPromotion()`. Slug resolution lives in
  `resolvePromotionSlug()` (earnings-mentions.ts) so deciding WHICH quantity a
  quote describes and deciding whether that quantity is already on record are
  separate, separately tested problems.
- **earnings-card.ts (4.6b, client-safe):** `cardHeadline()` picks a social
  card's headline: prose first, then a figure rendered as a figure, then the
  presence sentence. Extracted from the route so the "a table row never
  reaches a card" rule is testable without importing next/og; a card travels
  without the page around it, so the 4.6a mistake would be worse there.
- **earnings-posture.ts (4.6b, client-safe):** collapses the 11 mention types
  to 4 registers and builds the quarter matrix; `buildPostureMatrix()`,
  `shadeStep()`. A test asserts every type in MENTION_TYPES has an explicit
  register, so a new type cannot vanish into "other". **earnings-search.ts
  (4.6b, client-safe):** `mentionHaystack()` builds the filter index from
  PRESENTED parts, never raw `quote_text`, so the synthesized bracket-and-pipe
  boundary is never matchable; plus `filterEvents()`. Tests:
  `test-earnings-posture.ts` (12), `test-earnings-search.ts` (11).
- **earnings-table.ts (4.6a, client-safe):** reads back the
  `annotateTableRows` prefix. `parseTableReading()` returns columns, section,
  row label, and regrouped cells, or null for prose; plus
  `partitionMentions()` and `describeMentionMix()`. Tests:
  `scripts/test-earnings-table.ts` (12), pinned to real Q2 2026 10-Q rows.
- **earnings-slug.ts (4.6a, client-safe):** `eventSlug()` over (company slug,
  fiscal_period, event_type), `findBySlug()` (returns collisions rather than
  picking one), and period grouping (`periodGroupKey` maps `FY 2025` to the
  `Q4 2025` group, `periodSortValue`, `periodGroupLabel`).
  **earnings-types.ts (4.6a, client-safe):** `PublicMention`,
  `PublicEarningsEvent`, `EventPresence`, `presenceFor()`, `PRESENCE_COPY`;
  same split as landscape / landscape-types. **earnings-public.ts (4.6a,
  server):** `getEarningsTimeline()`, `getEarningsEventIndex()`,
  `getEarningsEventById()`, `getEarningsEventBySlug()`, `summarizeCorpus()`.
  Whole corpus in two queries, `cache()`d so metadata and body share one read.
  Tests: `scripts/test-earnings-slug.ts` (12).
- **disclosed-metrics.ts:** reads `disclosed_metrics`.
  `getLatestDisclosedWeeklyRides()` = latest COMPANY row with source
  (hero, KeyStats; null falls back to CPUC); `getDisclosedSeries(metric)`
  = full arc, all attributions (NationalTrajectory).
- **landscape.ts (server) + landscape-types.ts (client-safe):**
  `getLandscapePrograms()` joins programs, roles, latest snapshot, source;
  `getLandscapeCities()` and `getWaymoCitiesForMap()` feed the map;
  `getCpucComparison()` builds deployment-vs-pilot series (3.4).
- **supabase/:** server.ts (session client), admin.ts (service role,
  server-only), browser.ts (anon), public.ts (4.6a: anon, cookieless, for
  public ISR reads), types.ts (generated by `supabase gen types typescript
  --linked`, regenerated through 0013 on 2026-09-30; the hand patches it
  replaced had missed `cities.service_area_geojson` and the
  `ride_estimates.program_id` Insert/Update fields).

### External integrations

| service | status | env vars | notes |
|---------|--------|---------|-------|
| Supabase | live | NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY | linked project, RLS enabled; Storage bucket `scraped-raw` (private) holds raw scraped CSVs; Site URL = prod Vercel URL, Redirect URLs include localhost wildcard for dev magic links |
| Mapbox | live | NEXT_PUBLIC_MAPBOX_TOKEN | CoverageMap (1.2.c) |
| Resend | built, switched off (lane 41b) | RESEND_API_KEY, SUBSCRIBE_FROM, SUBSCRIBE_MAILING_ADDRESS, SUBSCRIBE_OPEN | confirmation email for the subscribe box, one HTTPS request, no package (`lib/email/resend.ts`). The form shows only when all four are set and SUBSCRIBE_OPEN is exactly `true`. Free plan: 100 emails a day. Set by the owner in Vercel; never in a chat |
| Slack | live (prod) | SLACK_WEBHOOK_URL | production channel in Vercel; dev URL retained in .env.local |
| Anthropic API | live (4.4) | ANTHROPIC_API_KEY, EXTRACTION_MODEL (optional), EXTRACTION_PRICE_IN/OUT (optional) | `@anthropic-ai/sdk`, tool-use extraction, default `claude-sonnet-5` |
| Vercel Cron | live | CRON_SECRET, SCRAPER_USER_AGENT (fix(2.2), for scraper-health's HEAD to CPUC) | scraper-health daily; rotated in 1.6 |
| GitHub Actions | live | Supabase URL + service key, SCRAPER_USER_AGENT, SLACK_WEBHOOK_URL, ANTHROPIC_API_KEY | scrape-cpuc weekly Mon 13:17 UTC; scrape-edgar daily 14:07 (`since`); scrape-transcripts weekly Wed 15:11 (`from-year`); extract-earnings hourly :37 (`event`, `limit`, `include-failed`); all UTC, dispatch inputs in parens. Inputs reach the shell through env and positional args, never string interpolation. `ci.yml` (2026-12-22) runs on every pull request and on pushes to main, two jobs. (1) typecheck, lint, `npm test` (every `scripts/test-*.ts` that needs no database, with a floor on the file count). (2) Database tests (not serialized; safe only while the one-open-migration-pull-request rule holds): `supabase db push` of the branch's migrations to the staging project `empty-seat-staging`, seed `supabase/seed.sql` if `companies` is empty, then `scripts/test-rls.ts`. Job 2 requires three secrets and fails without them: `STAGING_DB_URL` (session-pooler connection string), `STAGING_SUPABASE_URL`, `STAGING_SUPABASE_ANON_KEY` (the publishable key). Then `scripts/check-policies.sql`, `scripts/test-0014.sql` and `scripts/test-0016.sql` (rolled back, leave no rows). Production is never touched by `ci.yml`. `production-db.yml` (2026-12-22) is the only path to the live database: on a merge to main that changes `supabase/migrations`, it dry-runs, refuses any migration numbered 0013 or lower, applies, then verifies row counts are unchanged, the newest migration is recorded, and `check-policies.sql` passes; needs the `PROD_DB_URL` secret; a pull request that edits the workflow rehearses it on staging without applying |
| GitHub API | live (4.5; token set 2026-09-30) | GITHUB_DISPATCH_TOKEN, GITHUB_REPO, GITHUB_DISPATCH_REF | admin reprocess button dispatches extract-earnings.yml for one event; fine-grained PAT with Actions read and write |
| SEC EDGAR | live (4.2) | SCRAPER_USER_AGENT | data.sec.gov submissions API + Archives; fair-use headers; Alphabet CIK 0001652044 |

---

## Conventions adopted

- **Pending-state pattern:** section + Container always rendered; pending
  branch is a serif paragraph, no Card.
- **Cohort coloring** via `getCohortBucket(launchDate)` (CoverageMap).
- **Revalidation:** server actions call `revalidatePath`; DB-level ISR
  triggers deferred. A script writing straight to the database bypasses
  this, so its change stays invisible until ISR expires or an admin
  mutation runs. **Smooth scroll** + `scroll-mt-20`; **lazy-loading**
  via `next/dynamic` `ssr: false`; **admin mutations** via `supabaseAdmin`
  server actions in page files, error pattern `Failed to <verb> <table>
  row: ${error.message}` thrown before revalidate/redirect.
- **Em dashes:** forbidden everywhere. Commit prefix: `feat(N.N)`.
  **Derived copy:** dates and "next filing due" computed from data or
  lib/cpuc-calendar, never hardcoded (2.2 rule).
- **Client/server lib split:** client components import only from
  client-safe modules (landscape-types, cpuc-calendar, earnings-mentions);
  modules touching supabase/server are never imported by "use client".
- **external_keys:** scrapers write city ids under their source slug;
  disclosed sources get confidence 'high', estimated lower.
- **Editorial copy in site_content:** factual sections seeded with
  `// TODO: user to replace`; page components fall back to inline copy
  when a key is absent.
- **Public route layout (canonical):** `app/(public)/layout.tsx` wraps all
  `(public)` routes in PageShell; homepage at root is the exception.
- **Discoverability gate:** `SITE_PUBLIC=true` lifts noindex; `proxy.ts`
  sets `X-Robots-Tag`, root `generateMetadata` emits the `<meta>`, and
  `robots.ts` blocks every crawler. All three ask `isSitePublic()` in
  `lib/site.ts` (lane 39a); none reads the variable itself, and a test
  holds that. `robots.ts` is built at deploy time, so opening the gate
  takes the redeploy the launch checklist already calls for.
- **The model's reading of a quote is evidence, not a draft (4.12):**
  promotion keys off `extracted_metric.metric`, with `mention_type` only as
  the fallback when the model named no quantity, because `ride_count` covers
  both "400,000 rides every week" and "4 million trips to date" and the old
  map forced the weekly reading on both. A valid slug with no
  `disclosed_metrics` home promotes nothing rather than falling back.
  Approval no longer rewrites `extracted_metric`: it previously replaced the
  object wholesale on promotion, destroying the model's slug, unit and period
  at the moment it was overruled, which is also why already-promoted rows
  cannot be re-audited. The reviewer edits the number, never the model's
  account of what it measured.
- **Scope vocabulary is aliased, not reconciled (4.12):** all 17 seeded
  `disclosed_metrics` rows carry `scope 'US'` (Waymo was US-only when those
  figures were stated) while promotion writes `'worldwide'`, so promotion
  could never match a seed: it inserted, collided on the unique
  (company_id, metric, as_of) index, and the upsert overwrote the seed's
  scope, stated_by, notes and source. Hidden until now because the four
  promotions run so far all linked to pipeline-created rows.
  `COMPANY_WIDE_SCOPES` treats the two as equivalent. EXPIRES when Waymo
  carries public riders outside the US (Tokyo), at which point the data needs
  one vocabulary rather than an alias set.
- **Metric promotion is one row per figure (fix(4.5)):** a reaffirmation
  links to the existing (company, metric, value) row and appends to its
  notes; only an unseen figure inserts, and an earlier event re-dates the
  row. Promotion is withdrawn when a mention leaves a promoting type or is
  rejected, deleting the row only if no approved mention still cites it.
  `notes` carries no ids: the `<Metric>` tooltip can surface it publicly.
- **Absence in our database is not absence at the source (fix(2.2)):** a
  freshness check that sees no row must ask the source before saying "not
  posted yet", or a broken parser reads as a slow regulator, as it did for
  25 days in 2026. And a source's "not posted" is whatever it actually
  returns: CPUC answers an unposted quarter with a 302, so every zip fetch
  uses `redirect: "manual"` and only a non-HTML 200 counts as served. A
  query error is reported as an error, never as zero rows.
- **Map fill is tier, never count (1.2.c):** the state choropleth encodes
  the most advanced driverless service a state has reached, not deployment
  density; a count would put Tesla's safety-driver service on the same axis
  as Waymo's paid driverless, so supervised programs do not shade at all.
  No supervised band exists because every state hosting one also hosts
  driverless paid service. Legends say presence, never coverage.
- **Marker size encodes only what is measured (1.2.c):** size carries
  service area and nothing else. Encoding data availability as size made
  undisclosed markets the largest marks on the map (a fixed 8px pin against
  Phoenix's 3.9px at z4); absence is now the missing polygon. Any color or
  size channel on a map needs a legend row, or readers infer one.
- **Public reads use the cookieless anon client (4.6a):** `/earnings` reads
  through `lib/supabase/public.ts`. server.ts reads cookies, so an admin
  browsing a public page is authenticated against RLS and sees rows the public
  cannot, here unapproved LLM output rendering as published; it also opts the
  route out of static rendering. Mention queries filter `review_status` too,
  so leaking takes removing two guards.
- **An empty event states which empty it is (4.6a):** anon sees every
  `earnings_events` row whatever its `processing_status`, and the daily EDGAR
  action means an unreviewed filing usually exists. `presenceFor` separates
  awaiting review, no Waymo passages (`extraction_chunks = 0`), and reviewed
  with nothing approved. Rendering them alike would claim Alphabet was silent
  when nobody had looked: the 16 green CPUC no-ops again.
- **A table row is not a quotation (4.6a):** `annotateTableRows` prefixes
  rows with caption, headers, and section so the model can read bare numbers,
  and `verifyQuote` matches that prefixed text, so `quote_text` rightly stores
  scaffolding Alphabet never wrote. Published as a quote it read "[Three
  Months Ended Six Months Ended | Revenues:] Other Bets 373 382 823 793" in a
  blockquote. Public surfaces classify first: prose is quoted, table rows are
  readings led by the figure already in `extracted_metric`, row kept as an
  audit line. Stored quotes are never rewritten to read better, since a
  smoothed quote is indistinguishable from an invented one; the review queue
  keeps `quote_text` read-only for the same reason.
- **Generated images take an id, never text (4.6b):** `/api/og/[kind]/[id]`
  derives every string from the database. The shorter design,
  `/api/og?title=...`, is an open endpoint for stamping arbitrary words onto
  the site's branding, and it cannot be withdrawn once permalinks are shared.
  Fonts are vendored as woff in `app/api/og/_fonts/` because satori parses
  ttf, otf and woff but NOT woff2, and next/font/google never exposes a
  binary; both faces were verified to produce real outlines rather than
  silently falling back.
- **Permalink slugs are generated and matched, never parsed (4.6a):** derived
  from (company slug, fiscal_period, event_type), no column and no migration.
  Resolution generates slugs for every event and compares: parsing is
  ambiguous (`pony-ai` + `q1-2026` + `earnings-call` has no unique split) and
  generating detects collisions instead of picking one at random.
- **Extraction drop log (4.5):** every run writes
  `scraped-raw/extraction-logs/{event_id}/v{version}.json`, one entry per
  discarded quote (reason, chunk, locator), written even when nothing was
  dropped, so a missing log means "extracted before 4.5". Its quotes are
  model output and are labelled as such; a write failure warns, never fails
  the run. **Long admin work dispatches, it does not run in the request:**
  reprocess posts a workflow_dispatch to extract-earnings.yml, which a
  multi-chunk 10-K would outrun inside a Vercel function.

---

## Known gaps and debt

**Pre-launch:** see `pre-launch.md`. Resumption audit (2.1) fully resolved.

**Structural debt:**
- PENDING USER: magic-link prod click-through not re-verified since 1.6.
  Resolved 2026-09-30: types.ts regenerated, Baidu/Pony Q2 snapshots added,
  duplicate SCRAPER_USER_AGENT removed from .env.local and the Actions secret
  reset to `TheEmptySeat/1.0 (getsivkyle@gmail.com)`, GITHUB_DISPATCH_TOKEN
  set in Vercel Production and the reprocess button exercised end to end
  (see Section 0 findings).
- RESOLVED 2026-09-30: `cities_count 11 @ 2026-04-29` was an ORPHAN:
  pipeline-written, company-attributed, cited by no approved mention.
  Re-cited, not deleted. The figure is real (Pichai, Q1 2026 call:
  "operations in 11 major U.S. cities in total"); its only citing mention
  (cf8a539c) had been rejected and mistyped `revenue_reference`. Retyped to
  `city_count` and approved in the admin UI; promotion linked to the existing
  row, and the audit reports 0 orphans and 0 duplicates. Original finding,
  kept for the reasoning: It is the row the
  fix(4.5) comment in earnings-promote.ts is named after. That fix added
  `withdrawPromotion` so orphans stop being created but never removed this
  one, and nothing looked again until the 4.12 audit counted rows. Harmless
  today only because nothing renders `cities_count` (only `weekly_rides` is
  consumed, by NationalTrajectory), so it becomes visible the moment anything
  does. Decide by opening the Q1 2026 call: re-cite it by approving a mention
  that states 11 cities, or delete it. Note the site's own city roster read
  11 serving-rider cities in August 2026, so 11 in April 2026 may be early.
  `scripts/audit-promotion-mapping.ts` now reports orphans on every run.
- `disclosed_metrics` has no annual-total metric, so a full-year figure has
  nowhere correct to go. The Q4 2024 Pichai quote ("more than 4 million
  passenger trips" for 2024) sits approved and unpromoted for this reason;
  the model chose `cumulative_trips` only because no period-total slug
  exists. Adding one is what would let that figure publish.
- One mention holds one metric, so a quote stating two figures publishes at
  most one. The Q4 2025 call ("surpassed 20 million fully autonomous trips
  and are now providing more than 400,000 rides every week") published the
  weekly figure and dropped the cumulative one, which is separately seeded.
- The 33 backfilled events predate the drop log, so their dropped quotes
  (5 on the Q3 2025 call among them) exist only as counts; reprocessing
  produces a log, but the model is not deterministic and may drop a
  different set. Source-viewer passage ids are re-derived by the current
  parser, so a text.ts change can shift them out of step with old locators.
- Other public routes still read through `createSupabaseServerClient()`, so
  an admin sees draft milestones on `/milestones`: the bug 4.6a fixed, lower
  stakes. Moving them to `supabase/public.ts` is a small follow-up.
- Permalink identity rests on (filer, fiscal_period, event_type) being
  unique: true for the corpus, but unconstrained. A 10-K/A or second
  item-2.02 8-K in a quarter collides; the page 404s and logs.
- 4.6 is complete. The metrics-evolution view was replaced by
  DisclosurePosture during 4.6b: 162 approved mentions carry only 4 published
  figures, so an evolution of figures had nothing to show, and the homepage
  already charts the disclosed arc from `disclosed_metrics`.
- `metadataBase` (app/layout.tsx) falls back to Vercel's production host, so
  canonical and card URLs point at `.vercel.app` until `NEXT_PUBLIC_SITE_URL`
  is set with the custom domain in 6.1 (v3). Tracked in pre-launch.md.
- The OG card has never been rendered by a real deployment; it is verified
  only by offline font parsing and headline unit tests. Confirm one card in a
  share debugger before the 7.3 announcement (v3).
- No extracted-mention total on `earnings_events` (only `extraction_chunks`
  and `mentions_dropped`), and anon sees approved mentions only, so the page
  cannot tell "extracted several, approved none" from "extracted none".
  `PRESENCE_COPY.no_approved_mentions` is true either way; a
  `mentions_extracted` column would let it say which. Scheduled as 4.14.
- `is_published` DB-level ISR trigger not wired; city detail pages not
  built; `service_area_geojson` unused. `audit_trigger_fn` hard-coded to
  `NEW.id`; non-UUID PK tables excluded.
- Planned routes not yet built: /financials, /dispatch, /safety,
  /outlook, /unit-economics; admin /admin/review, /admin/dispatch,
  /admin/subscribers (dev plan v3, Phases 5 and 6). Pre-2025 CPUC baseline and CPUC
  incident_metrics not ingested (later phases).

**Section 0 freshness findings (2026-09-30).** The repo was idle
2026-08-20 to 2026-09-30. What went stale, what was fixed, what is open:

- RESOLVED in fix(2.2), 2026-10-01: **scrape-cpuc red on all 6 runs from
  2026-08-24; CPUC Q2 2026 missing.** CPUC renames the month-level file and
  its folder almost every quarter, and the 2.2 matcher fit only Q1 2026.
  Q2 2026 is now in: Waymo deployment 4,220,075 trips (324,621/week), Zoox
  pilot 35,684 driverless trips. Nuro is not ingested: its Q2 filing is a
  Drivered, non-template per-VIN workbook (65.66 miles, 27 passengers), the
  same out-of-scope class as Aurora and Tensor, so the pilot comparison is
  Waymo vs Zoox until Nuro files driverless template data. Detail in
  build-log.md.
- RESOLVED in fix(2.2): **the alerts reached Slack; nobody acted on them,
  and the health check misdescribed the failure.** Daily WARN "OVERDUE: Q2
  2026" from 2026-09-12, so the gap was attention, not alerting. But for the
  25 days before, it posted INFO "Pending at CPUC" while CPUC was serving
  the zip, and on 2026-09-13 a failed query read as 0 quarters with every
  quarter overdue. scraper-health now asks CPUC (HEAD per missing quarter)
  and says INGEST FAILING at once when the zip is live, and a query error is
  an error-level message and a 500.
- OPEN (lane 1): `competitor_snapshots.source_id` is nullable and
  `/admin/snapshots/new` accepts an empty source. The scoreboard withholds
  such rows, but `/landscape` still shows them. Either require a source in
  the form and backfill, or apply the same rule on `/landscape`.
- OPEN (lane 6): `disclosed_metrics` is keyed by company and the
  scoreboard by program, joined on the program's lead company. A company
  leading two ranked programs would show the same figures under both; none
  does today.
- OPEN (lane 6): comparing a snapshot's recording date with a per-figure
  row's as-of date is not like for like. It errs toward keeping a snapshot
  figure that may be older than it looks; it goes away as snapshots are
  replaced by per-figure rows.
- OPEN (lane 6, owner decision): `disclosed_metrics` has no column for
  "at least" or "approximately", and a figure that does not match its
  row's definition (a "footprint" that includes test cities) is stored as
  a plain number. The reviewed note is shown with the figure, but the
  number still ranks and can lead its row in bold. Excluding caveated
  figures from leading would change the ranking rule (owner-yes list).
- OPEN (lane 1): the scoreboard's dates are snapshot dates, when a figure
  was recorded, not when it was disclosed, and are labeled "recorded". A
  snapshot can carry forward an older disclosure, so staleness is
  understated. Lane 6 moves the scoreboard to per-figure rows in
  `disclosed_metrics` with true as-of dates.
- ON (2026-12-23, owner's yes): the hourly extraction runs with
  `EXTRACTION_SCOPE=all` (set in `extract-earnings.yml`). The EDGAR scraper
  ingests results 8-Ks from 2026-01-01 for Tesla, Amazon, Uber and Lyft
  beside Alphabet's full set (`EDGAR_FILERS`). Every mention is pending
  review. Baidu, Pony AI and WeRide are in `EDGAR_FILERS` too (results
  6-Ks; needs migration 0019): each 6-K's exhibit is opened and kept only
  if it is a results release, ordinary runs look back 30 days, and their
  20-F annual reports are not ingested. The transcript scraper still covers
  Alphabet only.
- (2026-12-24) The first 6-K backfill created 26 events; 13 were not
  results releases (Hong Kong board-meeting notices, a profit alert, a
  reporting-date notice). `looksLikeResultsRelease` now skips the Hong Kong
  disclaimer, and rejects those by title. `scripts/audit-6k-events.ts`
  (workflow "Audit 6-K events") lists every 6-K event and, with "remove"
  ticked, removes the ones that are not results and were never reviewed.
- OPEN (pre-existing, found in review 2026-12-24): the 8-K and primary
  document uploads in the EDGAR scraper do not check the upload result, so
  a failed upload can leave an event whose document is missing; later runs
  skip it as already known. The new 6-K path checks. To fix for the rest.
- RESOLVED 2026-12-23: `/earnings` is headed "What the companies say" and
  lists every filer; the Alphabet introduction and `DisclosurePosture` are
  a section fed Alphabet's events only. 8-K permalinks carry the document
  date (`eventSlug`), because Tesla files two results 8-Ks a quarter and
  the two collided and returned 404.
- OPEN (owner copy): the earnings introduction for all companies
  (`earnings_intro_all`, a marked placeholder) and the methodology text.
  The stored `earnings_methodology` copy, if the owner has saved one, was
  written when everything was approved by hand; since 2026-12-23 paid
  rides and trips can publish automatically, and the page's fallback text
  says so. A saved copy needs the same correction from the owner.
- OPEN: the timeline filter has no company filter.
- BUILT (lane 3 part A second half, 2026-12-23), now on, see above: the
  eight-speaker reading. With `EXTRACTION_SCOPE=all`: prompt
  `SYSTEM_PROMPT_ALL`, schema `WideMentionSchema` (adds
  `subject_company_slug` from the closed list in
  `lib/extraction/subjects.ts`; metric scope is `operator` or
  `parent_segment`), `subject_company_id` stored on each new mention,
  `extraction_version` 2. Unset (today, everywhere): prompt, schema and
  version 1 are unchanged, pinned by a hash test. Evaluated once on a real
  document (Tesla 8-K exhibit, 2026-12-23, write-nothing run): quotes all
  verified, four readings wrong, prompt and schema corrected the same day.
  The corrected prompt has not been re-run yet, and no Uber, Amazon, Lyft or
  foreign filer document has been read. (Since done: Amazon, Uber, Lyft
  and Baidu, see build-log.md.)
- (2026-12-23) GitHub does not honor the hourly extraction schedule: its
  scheduled runs historically start 5 to 14 hours apart. The health check
  now expects one within 24 hours (was 4). The "missed" runs after
  re-enabling on 2026-12-23 were this, not a broken schedule.
- (lane 3, 2026-12-23) `scripts/eval-wide-extraction.ts` and the manual
  workflow "Evaluate wide extraction" read one real EDGAR results filing
  with the eight-speaker reading and print the result. The job holds no
  database credentials and stores nothing. It is how the prompt and filter
  get tuned before `EXTRACTION_SCOPE=all` is set.
- BUILT, NOT WIRED TO ANY WRITE (lane 3 part C, 2026-12-23): the second
  reading. `lib/extraction/second-reader.ts` sends a passage and the
  filer's name to an OpenAI model (`SECOND_READER_MODEL`, default
  `gpt-6.2-sol`, Responses API, strict JSON schema, no tools) and validates
  the reply. `lib/extraction/agree.ts` `gateFigure` wraps
  `lib/publish-gate.ts` and adds: subject must match, confidence must be
  high, the figure must be the operator's own, the metric must be
  promotable, both models must agree on scope, units compared by claim
  words including geography (`unitKey`), periods compared as stated. Used only by the write-nothing evaluation (`--second`).
  Nothing publishes automatically: no code path calls `gateFigure` and then
  writes.
- OPEN (lane 3 part C, for the owner): two models agreeing is not proof a
  figure fits a row's definition (Baidu's 30-city footprint, 2026-12-23).
  The gate has a word list for the cities row (`definitionUnclear`) and
  refuses kilometers (`unitNeedsConversion`). A word list is a backstop.
  Whether cities and fleet counts should ever publish without a click is a
  question for the owner before automatic publishing is turned on.
- OPEN (lane 3): filings that break sentences across lines (Baidu's 6-K)
  yield fragment quotes. They verify but read badly. Fix belongs in
  `lib/extraction/text.ts`, which the source viewer shares.
- RESOLVED 2026-12-24 (lane 10): periods were compared as free text, so
  "now" against an empty period was a mismatch and agreement was rare.
  `periodsConflict` now reports a conflict only when both models name a
  year, quarter, half or month and the names differ.
- ON (lane 10 part 2, 2026-12-24, owner's card answers): with
  `AUTO_APPROVE_QUOTES=on`, `gateMentions` approves every verified quote
  that cannot become a scoreboard number (`mentionRoute` returns "quote":
  no figure, a quantity not published from filings, a partner's statement,
  part of a service, a target) and sets `auto_approved_at`. No second
  model is asked for these and no figure is published. A mention whose
  figure could be published goes through the gate: it publishes and is
  marked, or it stays pending with reasons. It is never approved as a bare
  quote. Never approved by rule: a quote the owner rejected in the same
  document, a mention a person decided in the meantime, a figure with no
  operator. The gate now covers all four scoreboard rows
  (`AUTO_PUBLISH_METRICS`: weekly rides, cumulative trips, fleet size,
  cities, cumulative driverless miles; miles became promotable). The
  wording guards in `definitionUnclear` replace the blanket hold: fleet
  quotes about production, capacity, deliveries, orders or plans; cities
  quotes about a footprint; miles quotes that do not say driverless or
  autonomous, say supervised, or give one period's distance. Pony AI and
  WeRide (`PURE_PLAY_FILERS`) keep only mentions with a figure or forward
  guidance; the rest are in the drop log as `commentary_not_kept`. Wide
  reading is extraction version 4. Kill switch: remove
  `AUTO_APPROVE_QUOTES: on` from `extract-earnings.yml`.
- ON (lane 9, 2026-12-24): `/cities` and `/cities/[slug]`
  (`lib/city-pages.ts`, `components/cities/CityViews.tsx`). The top five
  cities by operators carrying public riders get pages, derived on every
  build. A status counts only with a source, a date and a tier
  (`cities.status_source_id`, `status_as_of`, `status_source_tier`), and
  only company or regulator evidence is counted and ranked; press and
  community statuses are labeled and said separately. Existing city rows
  have none of the three, so every page says "no count is given" until
  statuses are sourced in the admin.
- RESOLVED 2026-12-24 (lane 11): quotes from line-broken filings (Baidu,
  Pony AI, WeRide) failed verification because a sentence spanned several
  one-line "paragraphs". `findQuote` (`lib/extraction/text.ts`) also
  accepts a quote that runs word for word across up to six consecutive
  filing paragraphs. Consecutive ids only, never transcript turns. The
  second model is given the joined text.
- ON (lane 70a, 2026-12-29): no section explains its neighbor. The
  owner's rule, written into `plans/voice.md`: a "how to read it" block
  adds little when the data points carry their sources; a caveat stays as
  small print under what it qualifies. Removed: the paragraph above the
  Waymo map (its hollow-marker sentence is small print under the city
  list), the "How to read it" section of `/waymo/financials` (one line of
  small print remains), two of four paragraphs under rides per vehicle
  (the other two are small print), and the "How to read this page"
  section of `/landscape` with the methodology page's link to it. The
  `landscape_methodology` text in Admin is no longer read.
  Lane 70b did the owner's next picks: the "how to read" lines under the
  scoreboard and changelog headings are gone; the fleet, cities and
  latest-disclosures lines are small print; the earnings "How these quotes
  are produced" section, the data page's "How to read a row" list and the
  freshness page's five paragraphs are each one line of small print that
  keeps the caveat (not zero, partial, Texas authorized is not a fleet
  size, what late means). The deep dive intros stay, by his choice.
  The earnings method text moved to `/methodology#earnings-quotes`.
  Lane 70c went through every paragraph of 150 characters or more on a
  public page: the landscape map paragraph and the homepage's cite and
  deep-dive sentences are gone (`PAGE_COPY.home.cite` and `.deepDives`
  removed), several intros are one line, and the remaining notes are
  small print. Written findings (landscape opening, regulatory and China
  passages, the deep dives' "not disclosed" notes) were left for the
  owner to decide.
  Lane 70d, on his word to keep going: the landscape intro draft is one
  paragraph, the regulator draft loses its "given below" paragraph, the
  supervision lead is one sentence, `PAGE_COPY.home.changesRead` is
  removed and `home.sources` is one sentence. The date range above the
  scoreboard is no longer printed; each cell carries its own date.
- ON (lane 71a, 2026-12-30): no page marks a figure as old. The owner had
  the scoreboard's "old" word, the sentence counting old figures, and the
  "May be out of date" and "No disclosure since" labels on the operator
  pages and `/fleet` removed: every figure shows its date. `CellBody` and
  `Scoreboard` no longer take `stale`, `staleSince` or `staleCells`.
  `isStale` and `staleCellKeys` stay for the data files and admin.
- ON (lane 71b, 2026-12-30): each deep dive shows one vehicle drawing
  beside its title, the owner's pick (`HEADER_VEHICLE` in
  `lib/vehicles.ts`: Jaguar I-PACE, Cybercab, Zoox robotaxi).
  `headerVehicle` returns null when the pick or its drawing is not on
  file, and `components/deepdive/HeaderSketch.tsx` then draws nothing.
  `/waymo` has no title, so the drawing sits beside the ride count in
  `ThesisHero` (prop `sketch`). Beside on desktop, under on a phone.
- ON (lane 71c, 2026-12-30): `DeepDiveMap` and `CoverageMap` name the
  Mercator projection, as the landscape map's US view does. Without a
  named projection mapbox-gl 3 draws a globe, which is what the owner saw
  on the deep dives. Markers and service-area shapes are unchanged.
- ON (lane 71d, 2026-12-30): `Container` is `max-w-5xl` up to the xl
  breakpoint, then `max-w-7xl`, then 90rem at 2xl (`CONTAINER_WIDTH`).
  The owner found the desktop layout forced into the centre. Tables,
  charts, maps, the header and the footer use the width; paragraphs keep
  `max-w-2xl`. A page of text passes `narrow` and gets a `max-w-3xl`
  column on the same left edge as every other page; no public page
  passes a `max-w-*` class to `Container` any more. Phone and tablet
  layouts are unchanged.
- ON (lane 72a, 2026-12-30): the vehicles route enters a list price
  (`list_price_usd` in `VEHICLE_FACTS`): the maker's own posted sale
  price, citable from a press page that reports it, never an estimate,
  never bounded, held to the dollar rules of a cost. A card shows the
  list price and, where one is on file, leaves a third party's cost
  estimate off (`cardFacts` in `lib/vehicles.ts`); the estimate stays in
  `vehicle_facts`. The route still removes nothing.
- ON (lane 72b, 2026-12-30): unit economics inputs. Remote assistance is
  `remoteCostPerHour` ($15) times `HOURS_PER_YEAR` over
  `vehiclesPerRemoteAgent` (43, from Waymo's statement of about 70 agents
  on duty for 3,000 vehicles, `REMOTE_SOURCE`). `InputBasis` is
  "site" for every input: each is this site's assumption, and the page
  prints the assumption and a link, never the company figures behind the
  link, which are not on file as records (Codex review, pull request
  197). An input with no source reads "assumption". The
  page credits no one, by the owner's decision; the provenance of five
  starting values is in the file's header comment. A vehicle's cost shows
  the word "source" (`costSourceDetail` is the link's hover text).
  Methodology version 1.7.
- ON (lane 72c, 2026-12-30): `/waymo/financials/model.xlsx` serves the
  revenue build and the unit economics as one Excel workbook, inputs in
  blue and formulas in black (the owner's request). `lib/xlsx.ts` writes
  the format with no package: XML parts in a zip with stored entries and
  its own CRC-32. `lib/waymo-model-workbook.ts` builds the two sheets from
  the page's own reads and starting values; each formula cell carries the
  value the page's functions give, and `scripts/test-model-workbook.ts`
  works every formula out again with a small evaluator and holds it to
  that value. Paid rides per vehicle per day is a formula on the sheet,
  from the stated fleet size (with its source) and the paid ride count on
  the first sheet. The workbook is a model's own file: it is not in
  `lib/site-map.ts`, the data files or the changelog. The CSV stays.
- ON (lane 71e, 2026-12-30): `llmsText` in `lib/site-map.ts` no longer
  says a figure over 100 days old is marked. Lane 71a removed the marks
  and missed this sentence; it was found by reading the live `/llms.txt`.
- ON (lane 71f, 2026-12-30): `WideTable`'s scrolling region is
  `relative`. Text hidden for screen readers (`sr-only`) is positioned
  absolutely; inside a table wider than its region it escaped the
  region's clip and made the whole page scroll sideways. Seen on
  `/waymo/financials` at 1,440 pixels wide while checking lane 71d.
- ON (lane 73a, 2026-12-30): `components/deepdive/DeepDiveTitle.tsx`
  draws the top of `/waymo`, `/tesla` and `/zoox`: the way back, the name,
  an optional line under it (`under` on `DEEP_DIVES`: "Subsidiary of
  Alphabet", none for Tesla, "Subsidiary of Amazon") and the vehicle
  drawing. No supervision level and no "part of" line under a title (the
  owner). `/waymo` no longer opens on the big ride count: `ThesisHero`
  and `ThesisHeroCounter` are deleted, and `KeyStats` always shows four
  figures, weekly rides first, two to a row on a phone.
- ON (lane 73b, 2026-12-30): the unit economics `milesPerYear` input
  starts at 69,000 (was 35,000), with the owner's yes. It is this site's
  assumption, set beside Waymo's statement of its fleet's weekly miles
  (`MILES_SOURCE`, the same post as the staffing input), and shown as
  "assumption, near" with the link. The post's figures are not printed.
  Charging per vehicle roughly doubles. The workbook reads the same value.
- ON (lane 74, 2026-12-30): the header shows two small vehicle drawings
  after "The Empty Seat", inside the home link (`HEADER_MARKS` in
  `components/sections/PageShell.tsx`, files in `public/brand`): the Zoox
  robotaxi and the Cybercab, 26 pixels tall, the owner's pick. Below the
  sm breakpoint only the Zoox shows. They are decoration (empty alt,
  aria-hidden). The files are the vehicle drawings resized with their
  lines darkened.
- ON (lane 75, 2026-12-30): the header mark is a single drawing,
  `public/brand/mark-robotaxi.png`: the owner's own blend of the site's
  vehicle drawings, tied to no operator. It replaces the Zoox and Cybercab
  marks of lane 74 and is the same at every width (`HEADER_MARKS` now has
  one entry; the phone-only rule is gone).
- ON (lane 76, 2026-12-30): the header mark is drawn before "The
  Empty Seat" and mirrored to face it. The browser tab and home-screen
  icons are the owner's solid drawing of the same robotaxi, off-white on
  near-black: `app/favicon.ico` (16, 32, 48), `app/icon.png` (512) and
  `app/apple-icon.png` (180, opaque). Next.js serves them by file name.
- ON (lane 77a, 2026-12-31): the fix route has `withdraw_earnings_figure`
  (`decideWithdrawFigure`, `lib/data-fixes.ts`): it removes one
  `disclosed_metrics` row that the public log shows was added on a named day
  and that an approved earnings quote rests on, and unlinks those quotes
  (rejecting them only on `quotes: "reject"`). It is the route's only delete.
  A figure with no quote behind it, older than the log, or not written by
  approving one of its own quotes (`rowIsPromotionOf`) is refused.
- ON (lane 77b, 2026-12-31): Approve on `/admin/earnings/[id]` publishes a
  quote's number only where `figureHold` (`lib/review/triage.ts`) returns
  null, that is, where the inbox report's advice is a plain approve. A held
  number is published only when "Publish the number as well" is ticked on
  that card (`publish_held`). "Approve all pending" never lifts a hold and
  leaves waiting what the report would reject. `latestDisclosures` shows a
  sentence once when a document holds it as a clause and in full.
- ON (lane 78, 2026-12-31): `/robots.txt` allows every agent in both
  states of `SITE_PUBLIC` (`robotsRules`); the switch now decides only
  whether the sitemap is named there. The noindex header (`proxy.ts`) and
  the meta robots tag (`app/layout.tsx`) are unchanged and keep the pages
  out of search results until launch.
- ON (lane 69a, 2026-12-29): the unit economics model speaks a finance
  reader's terms, at the owner's instruction: Revenue, the operating cost
  lines, Contribution profit, Depreciation, Contribution profit after
  depreciation, Contribution margin, Payback period; the ribbon reads
  Run-rate revenue, LTM revenue, Payback period, Contribution per $20
  ride. This supersedes lane 67b's "never called a profit or a margin".
  The guard that remains: nothing claims a figure after overhead (no net
  income, EBITDA or gross margin), and the note says contribution profit
  is not operating income. A seventh cost line, depot and field
  operations, starts at $40 per vehicle per day, this site's assumption
  beside a working paper's depot input. That figure already covers
  cleaning, so lane 69c removed the separate cleaning line and its two
  inputs: six cost lines, no double count.
- ON (lane 68b, 2026-12-29): the Financials section of `/waymo` shows up
  to four model figures above its button (`lib/waymo-financial-ribbon.ts`,
  `ribbonTiles`): run-rate revenue, the last twelve months, the fastest
  payback among the vehicles with a cost on file, and what is left of a
  $20 ride. Each is the financials page's arithmetic at its starting
  inputs, from the same reads, so the two pages agree. Each says "model",
  is large and never bold, and is left out when its inputs are missing.
  This reverses lane 65's "the section prints no figure": the owner asked
  for the figures there. The fourth is not called a profit, for the reason
  the unit economics section gives.
- ON (lane 68a, 2026-12-29): the vehicle cards as the owner wants them.
  The drawing floats: transparent PNG, no box, border or caption. A
  source is the one word "source"; publisher, date, tier and who made an
  estimate are the link's `title` and `aria-label` (`SourceLink.detail`,
  `sourceDetail`). An approximate number takes "~" (`factText`), which the
  unit economics table inherits. A card shows only `CARD_FACTS` (seats,
  cameras, lidars, radars, cost); the driving system, top speed and
  battery stay on file. A third party's cost is "Estimated cost"
  (`cardLabel`). The tier word is no longer visible text on a card: the
  owner's call, and a card is not a comparison or a ranking. The Jaguar
  I-PACE is first among Waymo's (`data/vehicles/2026-12-29-order.json`).
- ON (lane 67b, 2026-12-29): Waymo unit economics, the third model, on
  `/waymo/financials`, which the owner renamed "Estimated financials and
  unit economics" (address unchanged). `lib/waymo-unit-economics.ts` holds
  the arithmetic and the inputs; `components/waymo/UnitEconomics.tsx` draws
  it, server-rendered at the starting values and reworked in the browser
  as the reader types. One vehicle, one year: fares, five running costs in
  the order of Freda Duan's published model (credited, linked), then the
  vehicle's cost over its life, with a column for each vehicle in service
  that has a cost on file in `vehicle_facts`. Each input prints where its
  starting value comes from: hers, or this site's assumption beside a
  public figure (a remote worker's pay, energy per mile), which her model
  leaves open. The result is never called a profit or a margin: depots,
  field staff, support, software and overhead are not in it, and the
  section says so. Why that wording matters: at the starting values most
  of the fare is left, which is a property of a short list of costs and
  would read as a claim about Waymo's profit if it were named like one.
  Methodology version 1.6. Tests in `scripts/test-unit-economics.ts`.
- ON (lane 66c, 2026-12-29): the deep dives show a Vehicles section.
  `lib/vehicles.ts` reads `vehicles` and `vehicle_facts` through the public
  client and shapes cards (`buildVehicleViews`); `components/deepdive/Vehicles.tsx`
  draws them: the owner's drawing marked "Illustration" with no credit line
  (his call), the vehicle's words with their source, each number with its
  own source link, opening in a new tab. A press figure says "press"; a
  company's own says nothing. A number that is not on file is left off the
  card: "not disclosed" would be a finding about the company, and a missing
  row only means nobody has entered it. With no vehicle on file the section
  and its link in the row of section links are both absent. On `/waymo` it
  sits after Operations; on `/tesla` and `/zoox` after the city lists. The
  drawings are served as they are (`unoptimized`): they are already small,
  and this keeps them off the image optimizer's monthly count. Tests in
  `scripts/test-vehicle-views.ts`. First write, 2026-12-29 (run
  52625900117): six vehicles, eight numbers. Lane 67a adds cost per
  vehicle for the Ojai and the Jaguar I-PACE: Morgan Stanley's estimate as
  reported by The Next Web, the owner's pick of 2026-12-29, entered as an
  estimate and shown as one ("about $125,000, estimate by Morgan Stanley").
- ON (lane 66b, 2026-12-29): vehicles and their numbers are entered from
  researched files in `data/vehicles/`, applied by
  `scripts/update-vehicles.ts` (workflow "Update vehicles", manual, dry
  run by default, no database key in a dry run). Rules in
  `lib/refresh/vehicles.ts`, tests in `scripts/test-vehicles.ts`. For each
  entry every cited page is fetched and every quote confirmed before the
  first write, so a vehicle is never on file with half its facts. The
  vehicle's page must name the vehicle. A number's quote must state the
  number beside the thing counted ("four lidar sensors"), with at most two
  words between: a number that is merely somewhere in the quote would let
  "13 cameras, four lidar" enter 13 lidars. A cost must be written as
  dollars. A fact cites its own page or takes the vehicle's. A run fails
  if anything was skipped. Only the facts listed in `VEHICLE_FACTS` can be
  entered (seats, cameras, lidars, radars, battery, top speed, cost). Cost
  per vehicle is not in the first file: the estimates found disagree and
  the owner has not chosen. The six drawings the owner supplied are in
  `public/vehicles/` (16 greys, 1200 wide, 53 to 109 KB); nothing draws
  them until 66c.
- ON (lane 12, 2026-12-24): city statuses get their evidence from
  researched files in `data/cities/`, applied by
  `scripts/update-city-status-sources.ts` (workflow "Update city status
  sources", manual, dry run by default, no database key in a dry run).
  Rules in `lib/refresh/city-status.ts`. Each entry's quote is confirmed
  on the live page before any write. A status changes only when the entry
  is marked as a change. The page-fetching code both refresh scripts use
  is `lib/refresh/polite-fetch.ts`. First batch (six Waymo rows) written
  to the live database 2026-12-24 with the owner's yes. Second batch (ten
  Waymo rows, from Waymo's FAQ list and its Uber page) uses `list_item`:
  a city named only as an entry of a list must be in the list directly
  after the quoted sentence.
- ON (lane 13, 2026-12-24): `/fleet` (`lib/fleet-page.ts`,
  `components/fleet/FleetView.tsx`). The scoreboard's fleet figure per
  ranked operator, then every `disclosed_metrics` fleet row on file with
  date, source, tier, scope and note. Company and regulator figures are
  ordered by size; press and community figures follow, labeled; "not
  disclosed" is last. No regulator column: the owner skipped regulator
  data for launch (plans/lane-4-source-check.md).
- OPEN (lane 10): the interpreted figure shown beside an approved quote
  on `/earnings` (`TableReading`) comes from one model's reading when the
  quote was approved by rule. The quote itself is verbatim. Part 3
  (proposer auto-apply) is not built.
- ON (lane 10 part 4, 2026-12-24): `/admin/auto-published`
  (`lib/auto-published.ts`) lists every mention with `auto_approved_at`
  set and still approved, for 7, 30 or 90 days: figures first, then quotes
  grouped by document. Undo (`undoAutoApproval`) rejects the mention and
  clears the mark; it deletes a figure only when the rule created it
  (`gate.created_figure`) and no other approved mention cites it. When a
  document ends with nothing pending, `gateMentions` marks the event
  reviewed, as the review page does. Not yet seen rendered against real
  data.
- ON (lane 3 part C step 2, 2026-12-23, owner's "build and turn on"):
  after an event is read under the wide scope, `gateMentions`
  (`lib/extraction/auto-publish.ts`) has the second model read each
  passage that produced a figure, stores the decision in
  `waymo_mentions.extracted_metric.gate`, and on "publish" with
  `AUTO_PUBLISH=on` calls `promoteMetric` (the approve click's own
  function) and marks the mention approved. Publishes only: weekly rides
  that say "paid", or cumulative trips; a company's own figure or its
  owner's (`statementTier`); a figure both models read as covering the
  operator's whole service (`coverage`), never one city or one partner's
  app; a figure both models read as already achieved, never a target;
  an event with a source record; both models agreeing; high confidence.
  The wide reading is extraction version 3 from this change (20 events
  were read at version 2, without coverage or achieved). Every
  failure leaves the mention pending. Auto-published figures are named in
  the Slack line. Kill switch: remove `AUTO_PUBLISH: on` from
  `extract-earnings.yml`.
- OPEN (lane 3 part C): the gate runs when a document is read. The 20
  events read before it existed were not gated; their mentions wait for
  review as usual.
- RESOLVED 2026-12-23: approving by hand no longer publishes a partner's
  statement as the operator's own, a figure for part of the service as a
  worldwide total, or a target as achieved. The quote is approved; the
  figure is not promoted, and the card says why
  (`lib/review/mention-flags.ts` `promotionBlock`, used by both approve
  paths). Mentions without those fields (Alphabet's) behave as before.
- RESOLVED 2026-12-23: the review queue shows which operator a mention is
  about, the gate's reasons in plain words, and the second model's
  reading (`reviewerNotes`).
- OPEN: a partner's figure the owner does want published has to be entered
  by hand under Disclosed metrics, because `attribution` has no value for
  "another company said it" (allowed: company, investor, media, analyst).
  A schema question for later.
- OPEN (lane 3): the wide schema can now record cumulative driverless
  miles (`autonomous_miles_cumulative`, company's qualifier verbatim in
  `unit`), but the promotion path cannot publish it: the slug is not in
  `PROMOTABLE_METRICS`, so approving such a mention writes no
  `disclosed_metrics` row. The metric scope vocabulary differs by version
  (`waymo` / `other_bets` in v1, `operator` / `parent_segment` in v2);
  nothing reads it today.
- DONE 2026-12-23 (lane 3): `scripts/seed-earnings-companies.ts` (workflow "Seed
  earnings companies", manual, dry run by default) adds Amazon, Lyft and
  Baidu the filer to `companies`. Run with write 2026-12-23: 3 inserted.
- RESOLVED (lane 7, 2026-12-22): the scoreboard is the homepage. `/` renders
  `components/scoreboard/WhoIsAhead.tsx`; the former Waymo-first homepage is
  at `/waymo` with the same sections and anchors; `/scoreboard` redirects to
  `/` (307). Navigation: Scoreboard, Waymo, Landscape, Earnings,
  Methodology. `revalidateOperatorPages()` refreshes `/` and `/waymo`.
- OPEN (lane 7): the homepage reads the database when it renders and
  throws if a read fails, as `/scoreboard` did. A failed rebuild keeps the
  last good page; a failed first build fails the deploy. Deliberate: a
  scoreboard built from a failed read would show an empty table as fact.
- DONE (lane 15): for the eight-company reading, lines broken
  mid-sentence are joined before the model reads a filing
  (`joinWrappedLines`, `lib/extraction/text.ts`); `EXTRACTION_VERSION_ALL`
  is 5. Quotes are still verified against the passages as stored, and a
  joined passage never spans more lines than `findQuote` searches.
- DONE (lane 10 part 3): a refresh proposal is published by rule when
  `AUTO_APPLY_REFRESH` is `on` (set in `propose-refresh.yml`), the figure
  is company-disclosed, from the operator's own page or SEC filing, new,
  not converted, not rejected before, and the second model
  (`makeOpenAIReader`) reads the same figure from the quote's passage
  with every wording guard of `gateFigure` passing
  (`lib/refresh/auto-apply.ts`). It is written pending, marked
  (`gate_decision = 'publish'`), published through
  `approve_proposed_metric`, then renamed `auto_applied`.
  `/admin/auto-published` lists these under "Scoreboard figures from
  research" with an undo (`undoAutoApplied` in `lib/auto-published.ts`).
  Public pages show the figure at their next hourly rebuild; the script
  cannot revalidate a page.
- DONE (owner's decision 2026-12-25): an approved mention whose quote is
  a bare table fragment or heading is not shown on the public pages,
  unless a published figure rests on it or it is a labelled table row
  (which renders as a table reading, module 4.6a, unchanged). `lib/prose.ts` holds
  `readsAsProse` (moved from `lib/extraction/auto-publish.ts`, which
  re-exports it for the rule-approval gate) and `shownAsQuote`. Applied in
  the three public reads of approved mentions: `getEarningsEvents` and the
  single-event read in `lib/earnings-public.ts`, and the profile read in
  `lib/operators.ts`. A display rule only: the rows stay approved and
  stay listed in the admin screens.

- DONE (lane 17): `cities.human_driver` (0022). A `data/cities/` entry
  may set it (`human_driver: true`, with a quote that says a human drives;
  `saysHumanDrives`) and may create a missing row (`create.metro_like`),
  both only after its quote is confirmed. City pages show "Human driver on
  board" and count such a row in `humanDriven`, never in `carrying`
  (`lib/city-pages.ts`); the operator profile marks it in its city list.
  The scoreboard's cities figure and the "Testing in N more" line do not
  read the column.


- DONE (lane 20): `report-review-inbox.yml` (manual) prints what waits in
  the two review queues with a recommendation for each
  (`lib/review/triage.ts`, `scripts/report-review-inbox.ts`) and posts the
  counts to Slack. Reads only. It approves and rejects nothing.
  Since lane 29 (2026-12-26) it also checks every published table reading
  with `readingColumnProblem` (`lib/review/reading-audit.ts`): a figure
  that sits under another period's column than its label says is named in
  the log and counted in the Slack line. `verifyQuote` cannot see this,
  because the row is verbatim either way. OPEN: WeRide's Q3 2026 revenue
  reading (99,539, the nine-month column, labeled three months) is still
  published until the owner rejects it.


- DONE (2026-12-26): a map that cannot start (WebGL off) no longer takes
  the page down. Both map components make their map through `startMap`
  (`lib/map-unavailable.ts`), which catches the error and writes a plain
  sentence into the map's box. Found on `/waymo` in a browser without
  WebGL; the site check reads HTML and cannot see a crash in the browser.

- DONE (2026-12-26): a 6-K permalink is company, period, type, date and
  the first six characters of the event id (`eventSlug`,
  `lib/earnings-slug.ts`), since a foreign filer can furnish two on one
  day. 8-Ks carry the date only; other types neither.

- DONE (lane 22): copy written before the rebuild gives way to a code
  draft until the owner edits its `site_content` row (`ownerTextOrDraft`,
  `lib/methodology.ts`): `thesis_paragraphs` on `/waymo`, and
  `landscape_intro`, `landscape_china`, `landscape_regulatory`. No row is
  written. The drafts are in `lib/copy-drafts.ts`; the admin editor shows
  the same draft in its box until the row is saved (`editorText`), so a
  save never republishes the older text. `landscape_methodology` and both
  earnings intros are unchanged.
- DONE (2026-12-26): US city pages end with a credited link out to
  Robotaxi Tracker's map (`OUTSIDE_MAP`, `components/cities/CityViews.tsx`).
  A link only. Nothing of the tracker's is fetched or stored. The owner
  decided on 2026-12-26 that the link is enough for launch; drawn service
  areas are after launch (`plans/rebuild-2026-12.md`).
- OPEN (found 2026-12-26): money readings are stored under `revenue_usd`,
  `operating_loss_usd`, `capex_usd` whatever the filer's currency, and the
  extraction prompt says "dollars as dollars". Baidu and WeRide report in
  renminbi. The display no longer assumes dollars (`figureCurrency`,
  `lib/earnings-mentions.ts`: stated unit, then the quote, no sign when a
  table carries two currencies), but the reading itself should record its
  currency. Backend lane; no money figure is published to the scoreboard.


  A link only. Nothing of the tracker's is fetched or stored. The launch
  scope item "Robotaxi Tracker service areas, with visible credit" is NOT
  built: no way to obtain the areas as data has been found, and the owner
  has not been asked to drop or keep the item.
- DONE (lane 28): a money reading from extraction version 6 on records
  its `currency` (ISO code) inside `extracted_metric`, and the pages use
  it (`storedUnit`, `lib/earnings-mentions.ts`). Older readings fall back
  to the unit and the quote (`figureCurrency`). The measures are still
  named `revenue_usd`, `operating_loss_usd`, `capex_usd`; read the
  currency, not the name.
- DONE (lane 24): the landscape table's Cities, Vehicles and Weekly rides
  are the scoreboard's cells where it has one (`landscapeFigure`,
  `lib/landscape-figures.ts`; the page reads `getScoreboardLiveInput`),
  dated beneath the number when newer than the row's snapshot. Unranked
  operators and the Cumulative column still read the snapshot.
- DONE (lane 26): the supervision strip also lists a first-band program
  under "Supervised, or not yet public" for each city marked
  `cities.human_driver` (`supervisionBands`, `lib/landscape-types.ts`).
  OPEN: the third band, "Human is the legal driver", still reads "none".
  Nothing on file records what the law calls the person in the seat in a
  given city; the mark is also set for safety operators. Recording it
  needs a column, so a migration and the owner's merge.
- DONE (2026-12-26): a refresh candidate has two note fields. `notes`
  becomes the figure's public note; `review_note` is for the reviewer and
  is never stored. `buildProposal` refuses a candidate whose public note
  speaks to the reviewer (`REVIEWER_LANGUAGE`, `lib/refresh/propose.ts`),
  and a test holds every candidate on file to it. Still open: the site
  check reads HTML and cannot see hover text.
- DONE (lane 25): the fix route has `add_snapshot`, which inserts a new
  dated `competitor_snapshots` row (`decideSnapshot`, `lib/data-fixes.ts`)
  and never edits one. A figure left null in the newest row reads "not
  disclosed" everywhere; that is how Tesla's stale fleet estimate of 21
  was retired (owner's decision, 2026-12-26). The August row is history.

- DONE (lane 27): the site check ends with a browser pass
  (`browserSample`, `browserFindings`, `lib/checks/live-site.ts`): about
  ten pages in the runner's headless Chrome with WebGL off, failing on
  the framework's error screen or an empty `<main>`. On when
  `BROWSER_CHECK=on` (set in `check-live-site.yml`). Hover text is still
  unread.
- DONE (lane 18): `check-live-site.yml` reads the deployed site's public
  pages on demand and daily as the `site-check` job of `scrape-edgar.yml`
  (it has no schedule of its own, so it needs no job-health expectation), following links from seven fixed
  pages, and fails with a Slack message if a reader would see a page that
  does not load, a broken value, a placeholder, a note to the reviewer, or
  a scoreboard or fleet figure without a source link
  (`lib/checks/live-site.ts`, `scripts/check-live-site.ts`). Reads over
  HTTP only; no database key. A run that reaches fewer than 20 pages fails.
- DONE (lane 14): owner-directed corrections. A reviewed file in
  `data/fixes/` is applied by `scripts/apply-data-fixes.ts` from the manual
  workflow `apply-data-fixes.yml` (dry run by default, no database key in
  the dry run). It can replace a `disclosed_metrics` note or a company's
  `status_summary`, or approve one pending proposal through
  `approve_proposed_metric`. Rules in `lib/data-fixes.ts`: exactly one row,
  still holding the expected text, or the operation is refused and the run
  fails. First file: `data/fixes/2026-12-25.json` (three reviewer notes
  that showed as public caveats, Zoox's summary, Waymo's 925,000 rides).
  The route has grown since, each time on the owner's decision and each
  with its own pure decision function: `complete_mention_quote` (lane 15),
  `add_snapshot` (lane 25), `add_milestone` (lane 35), `add_partner`
  (lane 37: one `operator_program_roles` row, citing a page already on
  file, since that table has no source column). The test that pins
  what the script may write (`scripts/test-data-fixes.ts`) is the list of
  record; widen it only with a reason in the pull request.
- STANDING RULE: a candidate's `notes` (`data/refresh/`) are published as
  the figure's caveat. Write them for readers.
- DONE (lane 8): "Testing in N more" under a cities figure on the
  homepage. Part 1 (migration 0018) gave `cities` a source and a date for
  its status. Part 2: `lib/testing-cities.ts` counts a program's cities
  with status `employee` only when the row has a source link, a date and a
  known tier, and the date is within the scoreboard's 100 days; the rest
  are named in a server log line (`[scoreboard] test cities on file but
  not counted`). `getScoreboardLiveInput()` returns them as `testing`;
  `components/scoreboard/TestingLine.tsx` renders the line through
  `CellBody`'s `below` slot, under a figure, under "Not disclosed" and
  under a withheld figure. The count is not an input to `buildScoreboard`,
  so it cannot move a rank. The line's tier is the weakest among its
  cities and is printed beside it. Not on the operator profile yet.
- OPEN (owner decision 2026-12-22, not yet enforced in code): a cities
  figure that includes test cities must not be shown as a cities count.
  Today that is kept by not approving such a figure (Apollo Go's 30).
  `disclosed_metrics` has no field that marks a figure as off-definition.
- RESOLVED (lane 3 A2, 2026-12-22): the public earnings pages no longer
  assume every mention is about Waymo. Each mention carries its resolved
  subject (its own, else its event's); titles, descriptions, the share
  card and search use the event's real subjects; on a document about more
  than one operator every mention is tagged. With today's data (all
  mentions about Waymo) nothing visible changes.
- OPEN (lane 3 A, first half merged 2026-12-22): figures are promoted
  under each mention's own subject and deduplicated by subject, and the
  passage filter has a wider scope (`EXTRACTION_SCOPE=all`,
  `lib/extraction/subjects.ts`) that is OFF: unset, extraction is today's,
  character for character. Not done: the prompt and schema still ask only
  about Waymo and write no subject on a mention, so turning the scope on
  now would send robotaxi passages to a prompt that ignores them. The
  second half (prompt, schema, version bump, persisting the subject, the
  company seed script) needs real non-Alphabet documents to tune against.
  The wider filter's word list is untested on real documents.
- OPEN (lane 6): the December 2026 refresh is waiting in the review inbox.
  The proposer ran for real on 2026-12-22 (run 51223351760): 11 of 11
  candidates verified word for word and written as pending proposals. A
  second pass then replaced three of Waymo's candidates (miles, cities,
  fleet) with figures from Waymo's own year in review, so the inbox holds
  both for those; the owner approves the company ones and rejects the
  three earlier ones. Waymo's new rides figure is for all rides, so the
  paid-rides proposal stays the March one. Tesla
  paid rides and fleet, and 13 other cells, are explained gaps in
  `data/refresh/2026-12-candidates.json`.
- OPEN (lane 1): the scoreboard's figures are the August 2026 snapshots
  (Apollo Go and Pony later). `/scoreboard` marks every figure over 120
  days old and states the date range, but it must not become the homepage
  until `plans/lane-6-data-refresh.md` is done.
- OPEN (lane 1, owner decision): the locked measure "driverless miles" is
  stored as `autonomous_miles_cumulative`, each operator's own definition.
  `/scoreboard` labels the row "Autonomous miles" and notes supervision
  per cell. Whether to keep that label, or find a true driverless-only
  figure, is the owner's call (scoreboard measures are on the owner-yes
  list).
- OPEN (0014): `waymo_mentions.subject_company_id` is nullable and no
  writer sets it. Extraction must write it for every new mention, then a
  follow-up migration makes it not null. Until then a null means "same as
  the event's subject", and readers must coalesce to the event.
- OPEN (0014): nothing reads `source_tier` or `proposed_changes` yet. The
  admin form and promotion write only `attribution` and rely on the trigger.
- RESOLVED (lane 5A, 2026-12-22): the four scheduled jobs write `job_runs`
  and the daily health check reads it.
- OPEN (lane 5A): the heartbeat's database write (`createJobRunStore`) has
  not run against a real database; the build session holds no keys and the
  tests use a fake store. The first scheduled run after merge proves it: a
  failed write does not stop the job and sends a Slack WARN. Check that
  `job_runs` has rows within an hour of merge (extraction is hourly).
- OPEN (lane 5C): `/admin/review` approves proposals for
  `disclosed_metrics` only. Proposals for the other four tables
  `proposed_changes` accepts (cities, milestones, competitor_snapshots,
  waymo_mentions) are shown and can be rejected, not approved: each needs
  its own apply function and validation. The plan asked for all of them;
  this is part 1, scoped to what the data refresh (lane 6) needs.
- OPEN (lane 5C): the approval's database function is tested on staging
  (`scripts/test-0016.sql`), and the decision logic by unit tests. The app
  code between them (the reads, the Storage download, the call) has not run
  against a database. Nothing writes `proposed_changes` yet, so the first
  real proposal is the test: approve one and check the public page before
  approving the rest.
- OPEN (lane 5C, binds lane 6): whatever writes a proposal must also store
  the source page in Storage and set `sources.storage_key`, or the
  proposal can never be approved.
- OPEN (lane 5C): the hand-entry forms under `/admin/disclosed-metrics`
  still write with no validation beyond the browser's. The inbox validates
  more strictly than they do; the forms were not changed.
- OPEN (lane 5B): `/admin/health` (admin nav: Health) was checked on
  fixture data and for the unauthenticated redirect only. The signed-in
  page against the database has not been seen by anyone; the build session
  cannot sign in. The owner's first visit is that check.
- OPEN (found 2026-12-22): GitHub disabled all four scheduled workflows
  for repository inactivity around 2026-12-01 (state `disabled_inactivity`).
  Nothing has scraped or extracted since. Re-enabling them is the owner's
  call: Actions tab, each workflow, "Enable workflow".
- OPEN (lane 5A): a new scheduled workflow must be added to
  `JOB_EXPECTATIONS` in `lib/job-health.ts`; a test fails until it is.
  `ingest-ir-transcript.ts` is manual and records no heartbeat.
- OPEN (0014): `lib/supabase/types.ts` was extended by hand for 0014 (no
  staging credentials in the build session). Regenerate from the database
  at the next schema change and diff.
- OPEN (4.13): scrape-transcripts green on all 6 runs while logging "Alphabet
  Q2 2026: no transcript listed in sitemaps 2026-07, 2026-08" every week
  (also Q3 2024, Q1 2025). The 16-green-no-op pattern again; already scoped
  as 4.13 (the call from Alphabet IR).
  Update 2026-12-22: the 4.13 parser and manual ingest are merged
  (`transcripts-ir.ts`), written 2026-10-01 and left uncommitted until the
  December rebuild. STILL OPEN: no IR page has been ingested. The owner
  saves each of the three event pages from a browser, then the ingest and
  extraction run; until then those three calls are absent from `/earnings`,
  and the weekly "no transcript listed" log line continues.
- OK: scrape-edgar green on 42 runs, 26 filings known, nothing new (next
  Alphabet filing late October). Review queue: 0 pending mentions across 33
  events.
- OPEN: the Q2 2024 8-K (`ca2f6511`) is stuck at `extracted` with 1 chunk and
  0 mentions. `settleEventStatus` only runs on a review action, and an event
  with no mentions never gets one, so it reads as awaiting review publicly
  forever. Reprocessed 2026-10-01 (run 36810296472): 18/265 passages
  relevant, 1 chunk, 0 mentions, 0 dropped, so the model reads nothing
  Waymo-specific in it and re-running will not unstick it. Needs either an
  "extracted with 0 mentions settles to reviewed" rule or a manual settle
  control. Code; candidate for 4.14.
- OPEN: extract-earnings ran 336 times in ~41 days on an hourly schedule,
  about 8 a day: GitHub drops scheduled runs. Harmless while nothing is
  pending; worst case a new filing waits a few hours.
- OPEN: **an expired `ANTHROPIC_API_KEY` is invisible.** The key expired
  during the hiatus; `runExtraction` checks only that the variable exists,
  so a bad key fails inside the per-event catch, marks the event `failed`
  and leaves the run green. 336 "nothing to process" runs never called the
  model, so nothing noticed. Key rotated 2026-09-30 (Actions secret and
  .env.local) and proven by a real model call on the reprocess run
  (3,847 in / 35 out, about $0.01). Fix candidate: a one-token model call inside the credential
  check so a bad key is fatal. Code; not yet decided.
- OPEN: `weekly_rides 500000` is still linked from a REJECTED mention via
  `disclosed_metric_id` (alongside an approved one). Most likely a rejection
  that predates `withdrawPromotion`. Display is unaffected; the audit counts
  approved citations only. (`cities_count 11` had the same issue until its
  re-cite.)
- FIXED: Waymo roster, 6 cities, via `scripts/update-city-roster-2026-09.ts`.
  Houston open to all 2026-08-20; Denver, San Diego, Tampa invitation riders
  2026-09-01; Las Vegas 2026-09-14 (all now 'waitlist', launch_date = first
  public riders). San Antonio was PAUSED from about 2026-04-21 to 2026-09-17
  after a flood incident while the roster read 'waitlist' throughout:
  staleness that predates the hiatus, found only because someone looked.
  Roster checks stay manual until 5.4 (roster scraper).
- FIXED: Apollo Go and Pony.ai Q2 snapshots (2026-08-18) via
  `scripts/update-competitor-snapshots-2026-q2.ts`, re-verified against the
  releases and calls. Apollo Go Q2 weekly rides not disclosed (about 1M rides
  in the quarter, down from 3.2M) and left null by decision; Pony city count
  left null because management framed 20 cities as a year-end goal.
- OPEN: snapshot freshness. Didi (2026-04-15) is past a quarter old.
  Avride, May Mobility, Motional (2026-08-01) rest on a secondary tracker.
  Waymo One, Zoox, Tesla (2026-08-15) are inside a quarter but their content
  is behind: Waymo now 15 rider cities (snapshot 11) and ~4,000 vehicles per
  TechCrunch (snapshot 3,000); Zoox airport service; Tesla Cybercab in public
  service in Austin from 2026-09-04. The Pony Q1 row's `cities_serving_public
  20` looks overstated given the Q2 call. Apollo Go's Dubai city row says
  2026-03-30, while Robin Li dated fully driverless commercial service to
  July. All unverified against primaries; recorded, not changed.

---

## Parking lot

- Robotaxi Tracker as corroborating signal. (State-level map fill done
  2026-08-19 as a supervision-aware tier ramp, not a density fill.)

---

## Appendix: file structure quick map

Directories only; the Routes and Components sections above enumerate what is
inside each, and repeating them here is what pushed this file over budget.

```
app/
  page.tsx, layout.tsx, globals.css   landing composition, root layout, @theme
  (public)/                  layout.tsx wraps in PageShell; milestones/,
                             methodology/, landscape/, earnings/ (4.6a:
                             page.tsx timeline, [slug]/ permalink).
                             financials/, outlook/, safety/ exist but are
                             EMPTY placeholder dirs, no page.tsx yet
  admin/                     layout.tsx passthrough; login/; (protected)/
                             auth-gate layout + one dir per CRUD table,
                             plus earnings/ (list, [id] review queue,
                             [id]/source stored-source viewer)
  api/cron/scraper-health/   daily CPUC freshness report
  api/og/[kind]/[id]/        social card route (4.6b); _fonts/ vendored woff

components/                  sections/, charts/, ui/, operations/,
                             milestones/, landscape/, admin/, earnings/

lib/
  cohorts, state-tiers (client-safe), state-fill-layer, disclosed-metrics,
  site-content, notify, last-updated, publish-gate,
  cpuc-calendar, landscape (server), landscape-types (client-safe),
  earnings-review, earnings-promote, earnings-public (server),
  earnings-mentions, earnings-slug, earnings-types, earnings-table,
  earnings-card, earnings-posture, earnings-search (client-safe)
  glossary/, milestones/tags, scrapers/{cpuc,cpuc-xlsx,sec-edgar,transcripts}
  scrapers/__fixtures__/     CPUC AV_Month and EDGAR submissions samples
  utils/                     EMPTY directory, nothing imports it
  extraction/{schema,text,extract,drop-log,run}
  supabase/                  server, admin, browser, public, types

public/                      us-states.json (51 features, ~66KB, also the
                             fixture for test-state-tiers)
supabase/                    migrations/ 0001-0013; seed.sql (6 companies)
scripts/                     run-scraper-*, run-extraction, run-tests.mjs,
                             test-* (including test-publish-gate.ts), and
                             idempotent seed-*/update-*/fix-* one-offs
.github/workflows/           scheduled: scrape-{cpuc,transcripts} weekly,
                             scrape-edgar daily (also runs the live site
                             check), extract-earnings hourly.
                             on pull requests: ci. after merge: production-db.
                             manual only: apply-data-fixes, audit-6k-events,
                             check-live-site, eval-wide-extraction,
                             propose-refresh, report-review-inbox,
                             seed-earnings-companies,
                             update-city-status-sources,
                             update-vehicles (manual; lane 66b)
```
