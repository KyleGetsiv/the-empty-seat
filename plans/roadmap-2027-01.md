# Roadmap, January 2027

Adopted 2026-12-27 by the owner. This file adds to `plans/rebuild-2026-12.md` and replaces its "After launch, in order" line. Where the two disagree on launch date, launch scope or the order of work after launch, this file wins. The locked decisions in the rebuild plan (scoreboard measures, layout, publishing gates, code review) are unchanged.

This is a roadmap, not a lane plan. Each workstream below still needs its own plan file in `plans/` with acceptance tests before any code. The notes under each item are the starting point for that file.

## Why the plan changed

On 2026-12-27 the owner had an outside review of the site done, then a research pass that checked every suggestion against the code, the roadmap and the competitive field. Four findings drive this file.

1. **Official figures alone are no longer a moat.** robotaxistats.com already runs a primary-source-only tracker under CC BY 4.0 with a changelog and Atom feeds. A changelog, a data download and feeds are table stakes for this site, so they ship early and cheaply.
2. **The durable edge is three things:** quote-verified earnings and SEC extraction across companies, the China operators, and investor-grade work on what the disclosures imply. Work that builds those goes first. Work that copies what trackers already do goes last or is cut.
3. **US operators disclose almost no unit economics.** Pony.ai, WeRide and Baidu Apollo Go disclose unit-level figures. Waymo, Tesla and Zoox disclose none. A model for a US operator is therefore mostly assumptions, and must say so cell by cell.
4. **Robotaxi Tracker's data is owned, apart from service areas.** Its service-area repository is CC BY 4.0. Its terms claim ownership of fleet counts, fares and wait times, and forbid scraping. The existing rule (credited link only, nothing ingested without its owner's yes) stands.

## The owner's goals (2026-12-27)

These decide ties between workstreams.

- A win in a year: the site opens career doors, gets cited, builds an audience and sharpens the owner's own investing.
- Audiences weighted most: investors, and people judging the owner's judgment.
- The site is free, always. No paid tier is planned, so data is given away under an open license.
- Voice: a neutral record, plus labeled models. The owner wants a downloadable financial model that marks every figure as company reported, regulator reported, press reported or an assumption.
- The site must be easy for language models to read.
- After launch the owner is mostly on autopilot: 10 to 15 minutes a week. Anything that adds a recurring manual chore is expensive, however cheap the build.

## Decisions taken 2026-12-27

| Decision | Answer |
|---|---|
| Launch date | Sunday 2027-01-10. Content freeze Friday 2027-01-08. No fallback date is set. |
| Added to launch scope | Public changelog; data download with license and citation block; machine-readable layer; subscribe box. Detail below. |
| Subscribe at launch | Yes, if the custom domain and a mailing address are in place by the freeze. If either slips, subscribe ships in week 1 and launch does not wait for it. |
| Hosting | Stay on the free Vercel and Supabase plans. Upgrade only if something breaks. |
| Data license | CC BY 4.0 on the site's own compilation. Quoted text stays the property of its publisher, and the download says so. |
| First downloadable model | Waymo only. |
| Public API | Not built. Static files cover the need with no new failure mode. |
| Robotaxi Tracker | Assume no permission. Credited link only. A yes from its owner would unlock a separate, labeled "community observed" panel, never a scoreboard cell or a rank. |

## Launch additions (by the January 8 freeze)

Four workstreams. None changes a scoreboard measure, a disclosure grade or a publishing gate.

### A. Public changelog

**Goal**: a reader can see what changed on the site, when, and from which source. This is the strongest signal that the site is maintained, which matters after two stale periods in 2026.

**What the owner should see**: `/changelog`, newest first. Each entry gives the operator, the figure or city, the old value, the new value, the as-of date, the source tier and a source link. A corrected value is labeled a correction. Scoreboard cells that changed in the last 30 days carry a small mark.

**Notes for the plan file**:
- Only changes to a published value, a source or an as-of date appear. Typo fixes and edits that change nothing public are dropped.
- `audit_log` is admin-read only under RLS and must stay that way. The lane plan must choose how public entries are exposed (for example a narrow view or a small public table holding only whitelisted columns) and show the SQL. Any migration is merged by the owner.
- Earnings mentions are not on the audit trigger; they need their own read (approval time), as dev plan v3 6.3 already noted.
- The methodology page gets a version number, a date and a short log of rule changes in the same workstream.

**Acceptance**: a known change made through the fix route appears on `/changelog` with the right old and new values; an edit to a note field alone does not; anon cannot read `audit_log` (RLS test extended).

### B. Data download and citation

**Goal**: an investor can paste the scoreboard into a model or a memo with sources attached, and cite it.

**What the owner should see**: a `/data` page with `scoreboard.csv` and `scoreboard.json`, a license line and a "cite this" block. Each figure on the scoreboard and each earnings permalink offers a copyable plain-text citation with the as-of date and a permalink.

**Notes for the plan file**:
- Every row carries: operator, measure, value, unit, as-of date, source tier, source URL, source title, notes, and the date the file was generated.
- Files regenerate whenever published data changes. No hand step.
- Values in the files must match the page. An undisclosed figure is "not disclosed" in the file, never blank and never zero.
- No migration expected.

**Acceptance**: a test compares every scoreboard cell on the page with the same cell in both files; the files carry the license and generation date.

### C. Machine-readable layer

**Goal**: a language model or a crawler reading the site gets every figure, its date and its source without running JavaScript.

**What the owner should see**: nothing new on the pages. Behind them: `sitemap.xml`, `robots.txt`, `llms.txt` pointing at the key pages and the data files, and Schema.org Dataset markup on data pages.

**Notes for the plan file**:
- This pulls dev plan v3 7.1 (sitemap, robots, structured data) forward and adds `llms.txt`.
- Rule: every published figure is present in the server-rendered HTML as text. A chart that draws client-side (the disclosed rides chart is one) needs a plain table of the same values on the page.
- `robots.txt` and the sitemap must follow `SITE_PUBLIC`: closed until launch day.
- How reliably crawlers read `llms.txt` is unverified. The server-rendered HTML and the static files are the part that counts.

**Acceptance**: fetching `/` and one operator profile without JavaScript returns every scoreboard number with its date; the sitemap lists every public route; with `SITE_PUBLIC` off, robots still blocks indexing.

### D. Subscribe box

**Goal**: launch traffic is a one-time spike. A visitor can leave an email address on launch day.

**What the owner should see**: a subscribe form in the footer, a confirmation email, and a working one-click unsubscribe. No dispatch is sent yet.

**Notes for the plan file**:
- This is dev plan v3 6.1 (domain and sending identity) and 6.2 (subscribers), nothing more. The generator, archive and analytics stay after launch.
- Needs the owner: a custom domain, a physical mailing address for the email footer, and a Resend key set as a secret by the owner. Secrets never pass through a chat.
- Needs a migration (`subscribers`, the first table holding personal data). The owner merges it.
- Double opt-in. An unconfirmed address never receives anything.

**Acceptance**: browser-verified signup, confirm and unsubscribe on the custom domain; anon cannot read the table.

## After launch, in order

The owner goes to autopilot once this list is done. Target: about six weeks.

1. **Week 1.** Atom feed generated from the changelog (done 2026-12-27, lane 40c). A public data-freshness page built from `job_runs`, listing each source and its last successful check (done 2026-12-28, lane 51, at `/data/freshness`). The subscribe box, if it missed launch.
2. **Weeks 2 to 3.** Remaining earnings companies (dropped: on 2026-12-28 the owner chose to add none beyond the eight). The monthly dispatch, assembled from the changelog by template, with the archive at `/dispatch`. Texas DMV authorized-vehicle counts as a regulator-tier series (lane 36, already approved), shown as authorized vehicles and never merged into fleet size.
3. **Weeks 3 to 4.** A disclosed unit economics table: each operator's own stated per-vehicle figures and breakeven claims, each beside the company's own definition. Pony.ai, WeRide and Baidu Apollo Go have entries. Waymo, Tesla and Zoox read "not disclosed". The blank US columns are the finding.
4. **Weeks 4 to 6.** The Waymo downloadable model (below). A guidance ledger: numeric, dated targets a company stated, beside what it later disclosed, with a status of met, missed, pending or withdrawn. Aspirations without a number and a date are out of scope, so that status stays mechanical.

### The Waymo downloadable model

This replaces the interactive unit-economics calculator from dev plan v3 Phase 8.

- It builds on dev plan v3 4.8 (Other Bets walk) and 4.9 (implied Waymo standalone P&L, with the `model_assumptions` table).
- The deliverable is a spreadsheet a reader downloads, with the same values on the page and in a CSV.
- Every input cell is tagged Company, Regulator, Press or Assumption, with a source link and an as-of date. An assumption carries the owner's rationale. A placeholder never ships.
- The file is generated from the database on each publish. A hand-maintained model would go stale once the owner is on autopilot.
- The owner provides the assumptions once, then re-checks them each quarter.
- Writing a spreadsheet file needs a package. Ask before adding one, per `AGENTS.md`.

## Later, not scheduled

- NHTSA crash-report data. Cheap to ingest, already processed by several other sites, so low on differentiation.
- Drawn service areas from Robotaxi Tracker's CC BY 4.0 repository, with visible credit.
- A "community observed" panel, only if Robotaxi Tracker's owner agrees.
- Models for the China operators, after the Waymo model has run for a quarter.

## Cut

- A public API.
- The interactive unit-economics calculator with presets.
- Bull and bear cases and the valuation scenario builder (dev plan v3 Phase 10), unless the owner reopens them.
- A larger ranked operator set. Operators that disclose too little stay in the "not ranked yet" line.
- A wider milestones feed, until the news monitor can keep it current without the owner.
- A "how we are being compared" view, and more historical charts for sparse series.
- Pre-written comparison snippets for journalists. The citation block covers the need.

## Open decisions for the owner

1. **Domain name**, and the **mailing address** for emails. Both are needed for workstream D.
2. **Dispatch sending.** Dev plan v3 says a send is a deliberate click, and `AGENTS.md` puts any email to subscribers on the owner-yes list. Autopilot argues for sending without a click once the fidelity check passes. Until the owner decides, the rule stands: nothing sends on its own.
3. **Whether and when to write to Robotaxi Tracker's owner.** The asymmetry is real: he has more reach and little to gain today. If the owner writes, the suggestion on file is to do it after launch, offer something first and ask for one small thing.
4. **The Texas count on the scoreboard** (carried from the handoff): whether an authorized-vehicle count replaces the press figure under Tesla's undisclosed fleet cell.
5. **Assumptions for the Waymo model**: average fare, the share of Other Bets cost allocated to Waymo, and how rides are filled in between disclosures (dev plan v3 open decision 6).

## What would change this plan

- A Waymo S-1, or Alphabet breaking out Waymo revenue: the model moves to the front and the calculator comes back.
- The changelog needing more than five minutes a week of hand curation: narrow what it shows before adding anything else.
- The guidance ledger producing many judgment calls each quarter: narrow it further or drop it behind the model.
- Robotaxi Tracker starting to publish earnings or disclosure content: treat it as a direct competitor and bring the earnings work forward.
