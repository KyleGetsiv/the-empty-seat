# Lane 37: a partner row through the fix route

The owner's yes of 2026-12-27: list Uber as a partner of Zoox. The Zoox profile says "No partner companies on record" while Amazon's quoted filings on the same page name Uber, and Zoox robotaxis have been in the Uber app in Las Vegas since 2026-11-16.

## How

`add_partner` in the fix route: inserts one row in `operator_program_roles` for a program, a company already on file and a known role. Insert only. It creates no company and no source. The table has no source column, so the fix must cite a page that is already a source on this site; the script refuses otherwise.

`data/fixes/2026-12-27-zoox-partner.json`: Zoox, Uber, network, citing the KSNV report already on file.

## What the owner should see

`/operators/zoox` and `/zoox`: Partners, "Uber (Network)". `/landscape`: "Uber (network)" under Zoox.

## Must not change

Any other program's partners. Any figure.

## Acceptance tests

In `scripts/test-data-fixes.ts`: a valid fix passes; a non-slug company, an unknown role and a non-https source are refused; the branch creates no company or source, returns "already" before it inserts, and nothing updates or deletes a role; the pinned write list gains `operator_program_roles.insert` only; the data file is valid.
