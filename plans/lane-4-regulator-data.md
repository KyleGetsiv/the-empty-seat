# Lane 4: regulator fleet data (Texas DMV, California DMV)

Written 2026-12-22. Backend lane, in two steps: a source check (Claude, needs the web) and parsers (Codex, from saved fixtures). No migration expected.

## Goal

A regulator-registered fleet figure per operator, from the regulators themselves, to sit beside the company-disclosed figure in the fleet comparison. Robotaxi Tracker relays some of this data; this lane goes to the upstream source.

## Step 1: source check (no code)

For each candidate, record in `plans/lane-4-source-check.md`, shown to the owner before any parser is written: the exact URL, who publishes it, the file format, how often it updates, the robots.txt verdict, whether the page needs JavaScript, and what a row means. Candidates:

- Texas DMV: autonomous vehicle authorizations or registrations by company.
- California DMV: autonomous vehicle permit holders (testing with a driver, driverless testing, deployment) and any vehicle counts published with them.
- California DMV: annual disengagement and mileage reports, for a later lane.

Save one real copy of each file as a fixture under `lib/scrapers/__fixtures__/`.

Stop and report if a source needs a login, forbids automated access, or does not say what its counts mean. A registration is not proof a vehicle is in service, and the page must say so wherever these figures appear.

## Step 2: parsers (after the owner sees step 1)

- One parser per source, pure, tested on the saved fixture: file in, rows of (operator, count, as-of date, what the count means) out.
- A zero-row parse is an error, never "no changes".
- Results are written as `competitor_snapshots`-compatible readings with `disclosure_quality = 'regulatory'`, or to `disclosed_metrics` with `source_tier = 'regulatory'`; the choice is made in step 1 once the shape of the data is known.
- Regulator files parsed by code publish on arrival (AGENTS.md), each with a `sources` row and the raw file in Storage.
- Each run writes a `job_runs` row.

## Acceptance tests

Written with step 2, once the fixtures exist. At minimum: the fixture parses to the expected operators and counts; a truncated or empty file fails; an unknown operator name is reported, not dropped silently.
