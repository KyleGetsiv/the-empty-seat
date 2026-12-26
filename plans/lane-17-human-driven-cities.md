# Lane 17: human-driven cities

Written 2026-12-25 by the planner (Claude). Schema lane first (part 1), then backend and front end (part 2).

## Goal

Owner's decision, 2026-12-24: Tesla's San Francisco Bay Area service has a human driver in every car. It stays listed as open to the public, is visibly marked as human-driven, and is not counted as a driverless city. A city row cannot say this today. The status scale says who may ride. It does not say who drives.

## Part 1: schema (this pull request)

Migration 0022 adds `cities.human_driver boolean not null default false`. No backfill. Additive, so it is not on the owner-yes list, but a migration is merged by the owner.

## Part 2: after the migration merges

- `lib/supabase/types.ts` regenerated.
- `data/cities/` entries may carry `human_driver: true`, with the same source, date, tier and quote rules; the quote must show a human driver or safety driver in the car. `planCityUpdate` sets the column only from such an entry. The script may also create a row for an operator and city that has none, only from a confirmed entry (owner's yes of 2026-12-24 for Tesla in San Antonio and Fort Worth).
- City pages: a human-driven row is shown with "Human driver on board" and is left out of the count of operators confirmed in a city. Operator profile: the same mark in the city list.
- "Testing in N more" and the scoreboard's cities figure do not read the column: the cities figure is a disclosed number, not a count of rows.

## What the owner should see

After part 2 and its data run: on `/cities` and on Tesla's profile, the Bay Area row reads as public with "Human driver on board", and the Bay Area page's count of confirmed driverless operators does not include Tesla.

## What must not change

- No existing row is marked by the migration.
- A row is marked only by a sourced, dated, tiered entry whose quote says a human is driving or supervising from the driver's seat.
- The status of a human-driven row is still its rider-access status.

## Acceptance tests

Part 1 (`scripts/test-0022.sql`, run on staging by CI):
1. The column exists, boolean, not null.
2. No existing row is true.
3. A new row defaults to false; the mark can be set and cleared; null is refused.

Part 2:
4. An entry with `human_driver: true` and a quote that does not mention a driver is rejected.
5. A human-driven row is not counted among a city's confirmed operators, and is shown with its mark.
6. A row is created only from a confirmed entry, never from a skipped or failed one.
