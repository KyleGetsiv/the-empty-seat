# Lane 5: job heartbeat, health page, review inbox

Written 2026-12-22. Three pull requests. Part A is backend (Codex). Parts B and C are front end under the admin gate (Claude) and need browser verification. Depends on: migration 0014 (applied).

## Goal

The owner can see in one place whether every scheduled job is alive, and can clear everything waiting for him from one page. The project went stale twice because nothing made a silent failure visible.

## Part A: heartbeat (backend)

- `lib/job-runs.ts`: `recordRun(job, fn)` wraps a job. It inserts a `running` row, runs `fn`, and finishes the row as `ok`, `empty` or `failed` with `rows_fetched`, `rows_changed` and a short `detail`. `fn` returns the two counts. A run that fetched zero rows is `empty`, not `ok`, unless the job declares that zero is expected for this run (a quarter not yet due) and says why in `detail`.
- If the insert itself fails, the job still runs and the failure is logged and sent to Slack: the heartbeat must never be the reason a scrape did not happen.
- Wrap the four existing entry points: `run-scraper-cpuc`, `run-scraper-edgar`, `run-scraper-transcripts`, `run-extraction`. Their exit codes and Slack messages do not change.
- `lib/job-health.ts`: a pure `assessJobs(runs, expectations, now)` returning, per job, `healthy`, `late`, `empty_streak` or `failing`, from an expectations table in code (job name, expected cadence, how many consecutive `empty` runs are tolerated). `now` is a parameter.
- The daily `scraper-health` cron calls it and sends one Slack WARN listing every job that is not healthy.

Acceptance (fixtures, no database): a job with no run inside its cadence is `late`; two tolerated empties then a third is `empty_streak`; a latest `failed` is `failing`; a `running` row older than the timeout is `failing`; an unknown job in the data is reported; `recordRun` finishes the row as `failed` and rethrows when `fn` throws.

## Part B: `/admin/health`

A table, one row per expected job: status, last run, last successful run, rows fetched and changed, and the detail line. Unhealthy rows first. A second block shows data freshness computed from the data itself: newest CPUC quarter, newest snapshot per program, newest reviewed earnings event, count of pending mentions and pending proposed changes.

Acceptance: browser-verified under the admin gate; an unauthenticated visit redirects to login; a job with no rows at all shows as "never run", not as healthy.

## Part C: review inbox at `/admin/review`

One list of everything waiting: pending `proposed_changes` (with the gate's reasons in plain words and the quote), and earnings events with pending mentions (one row per event, linking to the existing queue). Approve, edit then approve, reject. Approving a proposal applies it to its live table through one apply function per whitelisted table, using the same validation the admin forms use; an update re-reads its target and refuses if the row changed since the proposal was drafted.

Acceptance: browser-verified end to end; an approved proposal appears on the public site after revalidation; a proposal against a table outside the whitelist is refused; nothing in `proposed_changes` is readable by anon (already enforced and tested by 0014).
