# Lane 35: milestones for Tesla and Zoox

The owner's answer of 2026-12-27 to "may I research milestones and write them to the live site while you are away?": **"Yes, sourced, live."** Until now milestones were text he wrote himself.

Depends on lane 34, which makes every milestone read filter by company. This lane's rows must not be written before lane 34 is deployed, or they appear on Waymo's page.

## Goal

The Tesla and Zoox deep dives each show a dated history, every entry with a source that states it.

## How

- `add_milestone` in the fix route (`lib/data-fixes.ts`, `scripts/apply-data-fixes.ts`). Insert only. The row goes to the program's lead company, published, with its source found or created by address. A milestone with the same date and headline already on file means the fix has run and nothing is written. The route never edits or deletes a milestone.
- Validation: a date that is not in the future; a headline of 12 to 140 characters; a body of 40 to 700; one to three known tags; an https source with publisher, title and date; a source not dated before the event it is cited for; no em dash; nothing that reads as a note to the reviewer.
- `data/fixes/2026-12-27-milestones.json`: eight for Tesla, six for Zoox.

## What was and was not written

Each entry is one event that its one source states. Where the best source for an event was a fan site or an aggregator, the event was left out: Tesla's Florida launches in July 2026, Zoox's San Francisco waitlist, and Zoox's testing in Austin, Miami, Houston and San Diego. They are in the companies' own quotes on the same pages.

Zoox's first paid rides were on August 10, 2026. The source on file is dated August 5 and announces them, so the milestone is dated August 5 and says what was announced.

## Evidence (added after Codex review of pull request 122)

The milestones table has no column for an evidence tier, and adding one is a migration the owner must merge. Until then a milestone that states a figure says in its own words who reported it ("The Motley Fool reported Tesla's statement that..."), and every card on a deep dive shows the publisher of its source (lane 34). A tier column is listed in `architecture.md` as open.

## What the owner should see

`/tesla` and `/zoox`: a Milestones section, newest first, each entry opening to its source. `/waymo`: unchanged.

## Must not change

Any existing milestone. Any figure.

## Acceptance tests

In `scripts/test-data-fixes.ts`:
1. A well-formed `add_milestone` passes; each rule above refuses its violation.
2. `decideMilestone`: insert when new; already when the date and headline match, whatever the case or spacing; insert for another headline on the same date.
3. The script's branch decides before it writes, inserts, and no code path updates, upserts or deletes a milestone.
4. The pinned list of what the script may write gains `milestones.insert` and nothing else.
5. The data file is valid, holds only `add_milestone`, and no two entries share a program, date and headline.
