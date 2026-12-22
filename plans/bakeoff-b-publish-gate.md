# Bake-off B: the publish gate

Written 2026-12-22. Built twice, once by Claude Code and once by Codex, from this file alone. See `plans/bakeoff-rules.md`. Backend lane, no database, no migration, no network.

## Goal

One pure function that decides whether a model-extracted, company-disclosed fact may go live without the owner, or must wait in the review inbox. It encodes the rule decided 2026-12-21: a fact publishes when Claude and an OpenAI model independently agree and the quote verifies against the stored source. This workstream delivers the decision function and its tests only. Calling it from the extraction pipeline is a later workstream.

## What the owner should see

Nothing on the site. This is logic with tests.

## Files

- `lib/publish-gate.ts`: types and `decidePublish`.
- `scripts/test-publish-gate.ts`: the tests below. Raise `MIN_TEST_FILES` in `scripts/run-tests.mjs` by one.

## Input

- `primary`: the first model's reading: `metric` (slug), `value` (number), `unit` (string), `asOf` (ISO date), `quote` (string).
- `secondary`: the second model family's independent reading of the same passage, same shape, or null if there is none.
- `quoteVerified`: boolean, the result of `verifyQuote` for the primary quote against the stored source.
- `tier`: `company_disclosed`, `regulatory`, `press_reported` or `community_tracked`.
- `published`: facts already live for the same company and metric, each with `value`, `unit` and `asOf`. May be empty.
- `cumulative`: boolean, true when the metric can only grow over time (cumulative trips, cumulative miles).

## Output

`{ decision: "publish" | "inbox" | "noop", reasons: string[] }`

`reasons` lists every reason that applies, in the order below, not only the first. It is empty only for `publish`.

## Rules

Send to `inbox` when any of these holds, adding the reason code:

1. `quote_unverified`: `quoteVerified` is false.
2. `tier_requires_review`: `tier` is not `company_disclosed`.
3. `no_second_reading`: `secondary` is null.
4. `metric_mismatch`: the two readings name different metrics.
5. `value_mismatch`: the two values are not exactly equal. No tolerance: 500000 and 500,000 written as the same number agree; 500000 and 499999 do not.
6. `unit_mismatch`: the two units differ after trimming and lowercasing.
7. `as_of_mismatch`: the two `asOf` dates differ.
8. `conflicts_with_published`: a published fact has the same `asOf` and a different value or unit.
9. `cumulative_decreased`: `cumulative` is true and the primary value is lower than a published value with an earlier `asOf`, or higher than a published value with a later `asOf`.

Rules 4 to 7 are skipped when `secondary` is null. Rules 8 and 9 use the primary reading.

`noop` with reason `already_published` when no inbox reason applies and a published fact has the same `asOf`, value and unit.

`publish` otherwise.

The function is pure: no I/O, no clock, input not mutated. A non-finite `value` (NaN, Infinity) in either reading is `inbox` with reason `value_mismatch`.

## Acceptance tests (in `scripts/test-publish-gate.ts`)

1. Agreement, verified quote, company-disclosed, nothing published: `publish`, no reasons.
2. Each of rules 1 to 9 alone yields `inbox` with exactly that one reason.
3. Several failures at once list every reason, in rule order (for example unverified quote plus value mismatch plus conflict).
4. `secondary` null yields `no_second_reading` and none of the mismatch reasons.
5. Units "Rides" and " rides " agree; "rides" and "miles" do not.
6. Identical to a published fact: `noop` with `already_published`.
7. Same `asOf` as a published fact with a different value: `inbox` with `conflicts_with_published`, never `noop`.
8. Cumulative: a value below an earlier published value is `cumulative_decreased`; a value above an earlier one publishes; with `cumulative` false neither triggers.
9. NaN or Infinity in either reading is `inbox` with `value_mismatch`.
10. The input objects and the `published` array are unchanged after the call.

## Must not change

`lib/extraction/`, `lib/earnings-promote.ts`, the review queue, and any database table. Do not call this function from anywhere yet.

## What to click

Nothing. The pull request's checks show the new test file passing.
