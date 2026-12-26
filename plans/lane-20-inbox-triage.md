# Lane 20: a triage report for the review inbox

Written 2026-12-26 by the planner (Claude). Backend lane.

## Goal

The owner's review queues hold figures the rules would not publish and quotes waiting for a click. He asked on 2026-12-26 for a report that lists what is waiting with a recommendation for each, so his review takes minutes. The report advises. It approves and rejects nothing.

## What the owner should see

A Slack line with the counts ("12 approve, 6 approve the quote only, 2 reject, 6 need your eye"), and in the run's log each waiting item under its recommendation with one line saying why.

## Design

- `lib/review/triage.ts` (pure): `recommendMention` and `recommendProposal`. Approve: a verified quote with no figure; a figure both models agreed on; a company figure held only for a mild reason (read from a copy of the release, or converted). Approve the quote only: a partner's statement, part of the service, a target, a number that is not one of the four measures. Reject: a table fragment, an unverified quote, a figure rejected before. Needs your eye: any disagreement between the models, a clash with a published figure, unclear wording, a press or community figure, a figure no second model confirmed.
- `scripts/report-review-inbox.ts`: reads the two queues and prints. No write, no database function, no storage.
- `.github/workflows/report-review-inbox.yml`: manual only.

The log of a public repository's workflow is public. The log shows quotes from public filings and the number a model read from each, which the evaluation workflow's log already shows. It shows nothing that is not derived from a public document.

## What must not change

Nothing is approved, rejected or written.

## Acceptance tests

1. A verified quote with no figure is "approve"; a table fragment is "reject".
2. A partner's statement, part of the service, a target, and an "other" number are "approve the quote only".
3. A previous rejection or an unverified quote is "reject".
4. No disagreement, clash, or unclear wording is ever "approve".
5. A press or community proposal is "needs your eye".
6. The script contains no write and no database function call.
