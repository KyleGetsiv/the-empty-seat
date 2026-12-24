# Lane 9: city pages

Written 2026-12-23. Front-end lane. Launch scope item: "City pages for the top five cities". Owner, 2026-12-23: the five are picked by data.

## Goal

A reader can see, for the cities where the most robotaxi operators run, who is there and at what stage.

## What the owner should see

- `/cities`: every city on file, ranked by how many operators carry public riders there. The top five link to their own pages. The rest are listed without pages.
- `/cities/<city>`: one table. A row per operator: its status there (open to the public, waitlist, employees only, announced, paused), its dates, and the source for the status with its date, or "source not on file".
- "Cities" in the navigation.

## Data

No table changes. Reads `cities` with its company, its program, the status source and date added in migration 0018, and the tier added in migration 0020.

## Rules

- Which five: derived on every build from the data, never a hardcoded list. Rank: operators carrying public riders on a sourced, dated status (public or waitlist), then operators on record at any stage, then name.
- Counts are published only from statuses with a source and a date (amended after review, 2026-12-23). An operator the site has on record without a source is listed and marked, said separately in the summary as the site's own record, and never added into a count. "None sourced yet" must never read as "no service".
- Tiers (amended after review, 2026-12-24, with migration 0020): a status is sourced only with a source, a date and a tier. Only statuses whose evidence is the company's own statement or a regulator's record are counted and ranked. A press report or a community tracker is shown with its tier named, said separately in the summary, and never added into the count, so no count or ranking mixes kinds of evidence. Every source line names its tier.
- When an operator has several rows in one metro, the row that speaks for it is chosen by evidence first (confirmed, then reported, then none), then the most advanced status, then the newest date, then place name. Never by the order rows come back in.
- Service area is not shown: `cities.service_area_sq_mi` has no source or date of its own.
- A city is grouped by its metro area where one is recorded, otherwise by its name, within a country.
- Nothing is invented. A missing date reads "date not on record"; a missing source reads "source not on file".
- A status with no source is shown and is visibly marked as unsourced. It is not counted into any published figure (lane 8).
- No live maps, wait times or fares (AGENTS.md).

## Must not change

Operator profiles, the scoreboard, `/landscape`.

## Known limits, stated on the page where they bite

The city list is thorough for Waymo and thin for other operators (architecture.md). A city page can therefore under-count operators until more cities are entered. The index says how many cities and operators are on file.

Robotaxi Tracker service-area maps are not used. On 2026-12-23 its terms, methodology and machine-readable index were read and none states a license or offers boundary files, so the earlier belief that its service areas are CC BY 4.0 could not be confirmed. Until it is, nothing from it is shown.

## Acceptance tests

1. Grouping: two operators in one metro are one city; the same name in two countries is two.
2. Ranking: by operators carrying public riders, then by operators present, then by name; exactly five get pages, fewer if fewer exist.
3. Within a city, operators are ordered by status (public first), then by launch date.
4. A city page for a slug outside the top five is a 404.
5. The summary sentence is derived from the rows and matches them for zero, one and several operators.
6. An unsourced status renders "source not on file"; a sourced one renders the publisher, the date, the tier and a link.
7. A status with no tier, or an unknown one, is not counted.
8. Press and community statuses are labeled, said separately, and never counted or ranked; two press reports never outrank one regulator record.
9. In one metro a sourced row speaks for the operator over an unsourced one, in either row order.

## What to click

`/cities`, then each of the five linked cities.
