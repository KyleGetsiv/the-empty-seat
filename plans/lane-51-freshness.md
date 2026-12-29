# Lane 51: a public data-freshness page

From `plans/roadmap-2027-01.md`, week 1: "A public data-freshness page built from `job_runs`, listing each source and its last successful check." The owner asked for it on 2026-12-28 and agreed to merge its migration the same evening.

## Goal

A reader can see, on one page, when each outside source was last read successfully and how recent the newest record from it is. A site that claims to be current should show its own evidence.

## What the owner should see

`/data/freshness`, linked from `/data`, the footer's "Last updated" line and `llms.txt`. One row per source:

- California Public Utilities Commission quarterly reports
- SEC filings
- Earnings call transcripts
- Texas DMV authorized vehicles
- Earnings extraction (the reading of filings into quotes)

For each: the last successful check, how often it is checked, and the newest record on file from it (the newest quarter, the newest report date, the newest document date). A source whose last successful check is older than its schedule allows is marked "late", in words, with the date. A source never checked successfully says so. Nothing is green or red: it is a table of dates.

## The one schema change (51a)

`job_runs` is closed to the public and stays closed: its `detail` column holds error text and internal messages. The page needs one fact per job, the time of its last successful run.

Migration 0026 adds one function, `public_source_checks()`. It returns, per job: the job's name, when its last run with status `ok` finished, and when its first run on record started. Nothing else. It runs with its owner's rights (security definer), so it can read the closed table, and `anon` may call it. The table's policies are untouched.

What this exposes that was not public before: the names of five scheduled jobs and, for each, two timestamps. It does not expose a run's detail text, row counts, failures or any other row.

## 51b: the page

- `lib/source-checks.ts` (pure): joins the function's rows to `JOB_EXPECTATIONS` (label, cadence) and decides "late" from the cadence already used on `/admin/health`. No second list of jobs.
- Newest record per source, from tables the public can already read.
- A computed first sentence in the site's voice.
- The live site check reads the page.

## Tests

- 51a: `scripts/test-0026.sql` on staging: the function exists, is security definer with a fixed search path, returns exactly three columns, one row per job, counts only `ok` runs; as `anon` it can be called and `job_runs` itself still returns nothing; a run's detail text appears nowhere in its output.
- 51b: pure tests for late and never; the page test; the apartness of `detail`.

## Not in scope

Showing failed runs, row counts or run history. Alerting (Slack already does it for the owner).
