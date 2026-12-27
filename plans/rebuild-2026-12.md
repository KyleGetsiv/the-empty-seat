# Rebuild plan, December 2026

Adopted 2026-12-21. Overrides `dev-plan.md` v3 wherever the two disagree. Amended 2026-12-27 by `plans/roadmap-2027-01.md`, which wins on launch date, launch additions and the order of work after launch. The working copy with the day-by-day schedule lives with the owner; this file holds what an agent needs in the repo: the locked decisions, the launch scope and the order of work.

## Locked decisions

| Decision | Answer |
|---|---|
| Site focus | Equal multi-operator. "Who is ahead" is the homepage. |
| Scoreboard measures | Fleet size, cities live, driverless miles, paid rides |
| Scoreboard layout | Operators as columns, measures as rows, the best value in each row bold. No blended score. |
| Left column | The operator that leads the most rows, with a thick border. Ties broken by paid rides. |
| Tesla | Ranked like the others, with a disclosure grade. Undisclosed figures show as "not disclosed". |
| Earnings coverage | Build all eight speaker companies: Alphabet, Tesla, Amazon, Uber, Lyft, Baidu, Pony.ai, WeRide. Launch with those fully verified by the content freeze; the rest ship the week after. |
| Publishing without review | A company-disclosed fact publishes when Claude and an OpenAI model agree and `verifyQuote` passes. Disagreements go to the inbox. |
| Robotaxi Tracker | Service-area data now, with credit. Fleet counts only after its owner gives permission. |
| Hosting | Free Vercel and Supabase plans to start. Upgrade if agent commits get no preview, or if a staging database is not possible on the free plan. |
| Code review | The owner reads no code. CI plus review by the other model family gate every change. |
| Launch | Sunday 2027-01-10 (moved from Monday 2027-01-04 by the owner on 2026-12-27, to carry the launch additions in `plans/roadmap-2027-01.md`). Content freeze Friday 2027-01-08. |

## Launch scope

In on launch day:

- Scoreboard homepage with six ranked operators: Waymo, Tesla, Zoox, Baidu Apollo Go, Pony.ai, WeRide. Each cell carries a source tier and a disclosure grade.
- Emerging list, unranked: Nuro, Motional, Avride, May Mobility.
- Six operator profiles: status by city, disclosed metrics over time, earnings mentions, disclosure grade.
- Cross-company earnings mentions, last four quarters per verified company.
- Fleet comparison with company-disclosed and regulator-registered figures in separate columns.
- City pages for the top five cities.
- A credited link out to Robotaxi Tracker's map from US city pages. (Changed by the owner on 2026-12-26: the link is enough for launch. Drawn service areas move to after launch.)
- `/admin/health` and a single review inbox.
- Added 2026-12-27, detail in `plans/roadmap-2027-01.md`: a public changelog, a data download with a license and a citation block, a machine-readable layer (sitemap, robots, `llms.txt`, every figure in server-rendered HTML), and a subscribe box. The subscribe box ships at launch only if the custom domain and mailing address are in place by the freeze; otherwise in week 1.

After launch: the order of work is in `plans/roadmap-2027-01.md` (adopted 2026-12-27), which replaces the list that stood here. In short: feed and data-freshness page; remaining earnings companies, the monthly dispatch and the Texas DMV series; a disclosed unit economics table; the Waymo downloadable model and a guidance ledger. The interactive calculator, the valuation builder and a public API are cut.

## Order of work

1. **Setup.** This file, `AGENTS.md`, CI. A staging database, with `STAGING_SUPABASE_URL` and `STAGING_SUPABASE_ANON_KEY` set as GitHub Actions secrets so the RLS test runs on every pull request; this must exist before the schema lane starts. Then the job heartbeat (`job_runs`), a watchdog and `/admin/health`, because the project went stale twice from silent failures.
2. **Bake-off.** Done 2026-12-22, a tie; see `plans/bakeoff-rules.md` and `build-log.md`. Codex builds backend lanes, Claude builds front-end lanes and writes plan files.
3. **Schema lane, serial.** Done 2026-12-22 as migrations 0014 and 0015, in a smaller additive form the owner approved: `waymo_mentions.subject_company_id`, `disclosed_metrics.source_tier`, `proposed_changes`, `job_runs`. Applied to staging and production.
4. **Feature lanes, parallel.** Each has a plan file: `lane-1-scoreboard-live.md`, `lane-2-operator-profiles.md`, `lane-3-earnings-eight-companies.md`, `lane-4-regulator-data.md`, `lane-5-heartbeat-health-inbox.md`, and `lane-6-data-refresh.md` (added 2026-12-22: the snapshots behind the scoreboard date from August and must be refreshed through review before launch). Codex builds the backend lanes and Claude the front-end lanes, per the bake-off.
5. **Then** fleet comparison, city pages, two-model verification of mentions.
6. **Hardening and content freeze** two days before launch.

## Launch criteria

- Every data invariant is green on the live database for 48 hours.
- Every scoreboard number has a source tier and a stored source document.
- `/admin/health` shows every scheduled job ran on time for 48 hours.
- No serious review finding is open.
- The owner has clicked every page on the checklist.

## What carries forward from the existing build

`verifyQuote`, the extraction pipeline and its `ModelCaller` seam, the EDGAR and transcript scrapers, the 162 approved Alphabet mentions, the review queue, the CPUC series and the competitive landscape data. The uncommitted Q2 2026 Alphabet IR ingest (dev plan 4.13) is preserved on the `rescue/q2-2026` branch and still needs its ingest run and review.

## Known risks

- The earnings backfill: disagreements between the two models need the owner's eyes. Minimum launch set is Alphabet and Tesla.
- The Texas DMV file format is unknown until parsed. Fallback is CA DMV only.
- Free hosting may not give previews for agent commits or a staging database.
