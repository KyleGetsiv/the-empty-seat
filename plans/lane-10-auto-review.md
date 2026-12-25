# Lane 10: the review queue reviews itself

Written 2026-12-24. Backend, one schema step, one admin page.

## Why

The owner's words, 2026-12-24: "The last few times you have asked me to work the review queue I approved basically everything, so think about ways we can automate some of this." The queue held about 475 pending earnings quotes that morning. The site's rule is that the owner's weekly inbox takes under 15 minutes.

## The owner's decisions (2026-12-24, by question card)

These change what may publish without review (owner-yes item 3). Each is his answer, quoted.

1. Quotes: "Every verified quote" publishes without his click.
2. Volume, for filers whose whole business is robotaxis (Pony AI, WeRide): keep "Figures and guidance", drop general commentary.
3. Scoreboard figures: "Auto for all four rows". This replaces his 2026-12-23 decision that cities and fleet counts always go to the inbox. The recommendation put to him was rides, trips and miles only, with the Apollo Go error named in the question; he chose all four.
4. Oversight: "Weekly admin page", listing everything that published on its own, each with an undo.

## What does not change

Every check that protects a number stays. A figure publishes on its own only when all hold: the quote verifies against the stored source; it is the operator's own statement or its owner's; both models agree on operator, quantity, value, unit, period and scope; both read it as covering the whole service; both read it as already achieved; first-reading confidence is high; it is not a segment figure; not in kilometers; no conflict with a published figure; the owner has not rejected it before; the event has a source record. The wording guards stay and gain one for fleet: a cities count that speaks of a footprint, presence, operating or testing, and a fleet count that speaks of production, capacity, deliveries, orders or plans, go to the inbox whatever the models say.

A quote is different in kind. It is the company's words, verified character for character, shown with its source and its speaker. Publishing it asserts only that the company said it.

## Part 1: schema (migration 0021)

`waymo_mentions.auto_approved_at timestamptz`, nullable, no backfill. Set when a mention is approved by rule, never by the owner's click. It is how the weekly page finds them and how an undo is told from an ordinary rejection. Adds one column; changes nothing existing.

## Part 2: extraction

- After an event is read, every mention whose quote verified is approved with `auto_approved_at` set. Extraction stores only verified quotes, so that is every stored mention.
- A mention with a figure the site could publish (a promotable quantity, the operator's own statement, the whole service, already achieved): if the gate says publish, the figure is published and the mention approved. If not, the mention stays `pending` with the gate's reasons on its card. Quote and figure are decided together, by the owner.
- A mention with a figure the site would not publish anyway (a quantity with no home on the site such as revenue, a partner's statement, part of the service, a target): the quote is approved and the figure is not published, which is exactly what the owner's approve click does for such a mention since 2026-12-23.
- Pure-play filers (a flag on the filer, set for Pony AI and WeRide): a mention is kept only if it states a figure or is forward guidance. Decided in code after the model answers, so the rule is exact and testable; the prompt is told too, to save tokens. Dropped mentions are counted in the drop log as `commentary_not_kept`.
- The gate's auto-publishable quantities become weekly rides, cumulative trips, fleet size, cities, and cumulative driverless miles. Miles become promotable.
- The wide reading becomes extraction version 4. The 34 events read at version 3 are re-read once, which applies all of this to the backlog. Alphabet's version 1 events and their 162 approved mentions are not touched.

### What is left for the owner

Only mentions carrying a publishable figure that the two models did not agree on, or that tripped a wording guard, a conflict or low confidence. Each card says why.

### Periods

The two models rarely word a period identically ("now" against nothing, "Q3 2026" against "third quarter of 2026"), and a figure is dated by its document, not by that wording. Periods now disagree only when both models state one and they name different years, quarters, halves or months. This replaces exact text comparison, which sent almost every agreed figure to the inbox.

## Part 3: scoreboard proposals

`scripts/propose-refresh.ts`: after a candidate's quote is verified against its page, a second model reads the passage around the quote. If the tier is company disclosed or regulatory, the second model gives the same quantity and value, and the wording guards pass, the proposal is applied through the same database function the owner's approve button calls (`approve_proposed_metric`) and recorded with status `auto_applied`. Anything else is a pending proposal, as today.

## Part 4: the weekly page

`/admin/auto-published`: everything approved by rule in the last 7, 30 or 90 days, newest first. Quotes with their operator, filer and source link; figures with what was published; applied proposals. Each quote has "Undo", which rejects the mention and withdraws any figure it published. Linked from the admin navigation. The Slack extraction message already names any figure published automatically.

## Must not change

Alphabet's approved mentions. The manual approve and reject paths. The proposer's quote verification. `verifyQuote`.

## Acceptance tests

1. A verified mention with no figure is stored approved with `auto_approved_at` set.
2. A mention whose figure clears the gate is approved, linked to its published figure, and marked.
3. A mention whose publishable figure does not clear the gate stays pending, with the gate's reasons stored. A mention whose figure the site would not publish anyway (revenue, a partner's statement, part of the service, a target) is approved as a quote and publishes no figure.
3a. Periods: "Q3 2026" and "third quarter of 2026" agree; a stated period and none agree; Q2 against Q3, or 2025 against 2026, disagree.
4. For a pure-play filer, commentary without a figure is dropped and counted; a figure and a guidance mention are kept. For any other filer nothing is dropped by this rule.
5. With automatic approval off (`AUTO_APPROVE_QUOTES` not `on`), every mention is pending, as before.
6. Fleet and cities figures publish when every condition holds, and go to the inbox on the wording guards.
7. A miles figure in miles publishes when every condition holds; in kilometers it never does.
8. A proposal is auto-applied only for a company or regulator tier with the second model's agreement; a press-tier proposal is always pending.
9. Undo rejects the mention, clears the mark, and withdraws a figure only that mention supported.
10. The weekly page lists only rows marked as approved by rule.

## What to click

`/admin/auto-published` after the re-read. `/admin/earnings` should hold only mentions with a figure waiting on a decision.

## Part 3 as built (2026-12-24)

Built and switched on with the owner's yes of 2026-12-24 (`AUTO_APPLY_REFRESH: on` in `propose-refresh.yml`). Narrower than the text above in three ways, each on the cautious side:

- Company-disclosed only. The publish gate sends a regulator-tier figure to review, and regulator figures are meant to arrive through a parser of the regulator's own file. Acceptance test 8 holds for the company tier; a regulator-tier proposal waits.
- Only a new figure. A proposal that would change a published figure always waits.
- A converted figure (kilometers to miles) always waits: the second model reads the stated unit.
- The source has to be the operator's or its owner's own page, or their own filing on the SEC's site (`sourceIsOperatorsOwn`). A partner's release, a news site, or a third party's copy of a release (Finviz) waits, whatever tier the candidate claims.
- The candidate's date has to agree with the quote's own dates and with the period the second model reads.
- A figure the owner rejected before, in the earnings queue or the proposal inbox, waits. If that history cannot be read to its end, nothing is published by rule in that run.

The second model reads the quote's paragraph with one paragraph either side. The proposal is written as pending, marked (`gate_decision` set to `publish`) while still pending, and then published through `approve_proposed_metric`, so a failure before publication leaves it in the inbox and there is no moment when a rule-published figure is missing from the owner's page. A published proposal is renamed `auto_applied` and listed on `/admin/auto-published` with an undo that removes the figure, unless an approved earnings statement also cites it. A rule-published or undone figure counts as decided, so a rerun of the same file does not publish it again. Never applies in a dry run. Public pages pick the figure up at their next hourly rebuild.

Also added: nothing about a candidate's `notes` changed, but a lesson from the first look at the live site is recorded here. A candidate's `notes` are published beside the figure as its caveat. They must be written for readers, not as remarks to the reviewer.
