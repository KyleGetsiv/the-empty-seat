# Lane 18: a daily check of the live site

Written 2026-12-25 by the planner (Claude). Backend lane.

## Goal

The launch criteria ask for 48 clean hours of data checks. The checks that exist watch scrapers and jobs. Nothing watches what a reader sees. On 2026-12-24 the first read of the live site found a reviewer's note shown as a caveat, a sentence cut at an abbreviation, and table cells shown as quotes; none of them was a failed job. This lane reads the public pages once a day and fails loudly when a reader would see something broken or internal.

## What the owner should see

A Slack message only when something is wrong, naming the page and the text. A green run each day in the Actions tab otherwise.

## Design

- `lib/checks/live-site.ts` (pure): for one page's HTML, errors (page did not load; nearly empty page; "undefined", "NaN", "Invalid Date"; placeholder text; a note written to the reviewer; an error page; a sentence cut at an abbreviation; a blockquote that is table cells or half a sentence; on the scoreboard and fleet tables, a figure with no source link) and notes (figures marked stale, raw ISO dates, em dashes).
- `scripts/check-live-site.ts`: starts from seven fixed pages, follows links within the site (never `/admin`), up to 80 pages, half a second apart.
- `.github/workflows/check-live-site.yml`: on demand, and once a day as a job of the daily EDGAR workflow. It has no schedule of its own: a scheduled workflow must record its runs in the database for the health check, and this job holds no database key. No database key.

## What must not change

Nothing is written anywhere. The job has no secret beyond the user agent and the Slack webhook.

## Acceptance tests

1. A clean page yields no findings; text inside a script tag is not read.
2. Each problem seen on 2026-12-24 is caught by its check.
3. A page that returns anything but 200 is an error.
4. Scoreboard: a figure cell without its own source link is an error; "Not disclosed" is not.
5. Fleet page: a figure row with no source link is an error; a link to another page of the site does not count as a source.
6. Stale marks, raw dates and em dashes are notes and do not fail the run.
7. A run that reached fewer than 20 pages fails.
8. The workflow holds no database key.
