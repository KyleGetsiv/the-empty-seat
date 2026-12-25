# Lane 12: evidence for city statuses

Written 2026-12-24 by Claude (planner). Backend lane: `scripts/`, `lib/refresh/`, `data/cities/`. No schema change.

## Goal

City pages (lane 9) count an operator in a city only when its status has a source, a date and a tier. No row has them, so every city page says "no count is given". The owner chose on 2026-12-24 to source the top metros first. This lane is the way sourced statuses get onto rows, and its first batch.

## How it works

1. A researched file in `data/cities/` lists entries: operator, city, status, the date the status held, the tier, the page, and a sentence on that page that says so.
2. `scripts/update-city-status-sources.ts` checks each entry, fetches the page (robots.txt, two seconds per host, https, redirects by hand), and confirms the sentence is on it with the same check proposals use (`quoteInPage`).
3. On a write run it stores the page, finds or creates the `sources` row by URL, and sets `status_source_id`, `status_as_of` and `status_source_tier` on the city row.
4. A status is changed only when the entry is marked `changes_status`. Otherwise a status that differs from the one on file is reported and left alone.

The owner says yes to the list before a write run. The workflow starts as a dry run and a dry run is given no database key.

## First batch (`data/cities/2026-12-status.json`)

Six Waymo rows, each resting on Waymo's own announcement:

| City | Status | As of | Change |
|---|---|---|---|
| Dallas | public | 2026-08-04 | evidence only |
| Houston | public | 2026-08-20 | evidence only |
| San Antonio | public | 2026-10-14 | waitlist to public |
| San Diego | public | 2026-10-14 | waitlist to public |
| Tampa | public | 2026-10-14 | waitlist to public |
| Denver | waitlist | 2026-09-01 | evidence only |

Later batches: the rest of Waymo, then Tesla and Zoox. Tesla's own page listing its cities could not be read by the research tool, and a company's "serving riders in" page does not say whether a city is open to all or by invitation, so several of those rows will rest on press reports, which the city pages label and do not count.

## Second batch (`data/cities/2026-12-status-2.json`), added 2026-12-24

The rest of Waymo's roster, from two living pages on waymo.com read on 2026-12-24: the FAQ ("Anyone can take a fully autonomous ride in the following cities", then a list) and the Waymo on Uber page. These pages carry no date, so each status is dated to the day it was read.

| City | Status | Change |
|---|---|---|
| Los Angeles, Phoenix, San Francisco, Miami, Orlando, Nashville | public | evidence only |
| Austin, Atlanta (on Uber) | public | evidence only |
| Las Vegas | waitlist | evidence only |
| Denver | public | waitlist to public; the opening day is not established, so no public access date is set |

A sentence that introduces a list does not name the cities on it. So an entry may give `list_item`, the city exactly as the page writes it, and the script requires that item in the list directly after the quote, on the live page and in the stored copy. An entry whose quote does not name its city and gives no list item is refused.

## What the owner should see

After a write run: on `/cities`, the Dallas and Houston pages count Waymo as carrying public riders, with the source, date and "company disclosed" beside it. San Antonio, San Diego and Tampa show as public. Admin, Cities shows the source, date and tier filled in on those six rows.

## Must not change

No city is created or deleted. No field other than status, public access date, notes and the three evidence fields is written. Newer evidence is never replaced by older. `scripts/propose-refresh.ts` behaves as before; its fetch code moves to `lib/refresh/polite-fetch.ts` unchanged so both scripts share it.

## Acceptance tests

1. A well-formed entry passes; a bad status, tier, date, link or short quote is refused before any fetch.
2. Evidence attaches to a row whose status matches and changes nothing else.
3. A differing status is left alone unless the entry is marked as a change.
4. A marked change sets status, public access date and note together; the note is not added twice.
5. A missing city is skipped, never created. Newer evidence is kept.
6. A second run changes nothing.
7. A run that applies nothing fails.
8. Every committed file is well-formed, has no duplicate rows, and a company-tier Waymo entry cites Waymo's own site.
9. The script writes only after the quote check, and a dry run has no database client or key.
10. A list item counts only in the list directly following the quote: not a city elsewhere on the page, not part of an item, not a city named in the sentence that ends the list.
11. The evidence must name the city, in the quote or as a list item.
12. The moved fetch code still checks robots before every request, never auto-follows redirects, and is the only place either script fetches.
