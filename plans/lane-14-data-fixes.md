# Lane 14: owner-directed data fixes

Written 2026-12-25 by the planner (Claude). Backend lane.

## Goal

The owner reviews the site, not the code, and asked on 2026-12-25 that text errors he approves be fixed for him and reported. Agents hold no production key, so a correction needs a checked route: a reviewed file, a script with narrow powers, and a manual workflow.

## What the owner should see

After a run: the corrected text on the public page at its next hourly rebuild, and a Slack line saying how many operations applied, were already in place, or were refused.

## What it may do

Three operations, each naming its row by facts (program, measure, value, date):

1. `set_metric_note`: replace the note on one `disclosed_metrics` row.
2. `set_program_summary`: replace the lead company's `status_summary`.
3. `approve_proposal`: call `approve_proposed_metric` for one pending proposal, with the proposal's own stored payload. The owner's approve button, pressed at his request.

## What must not change

- No operation changes a value, a date, a tier or a source. There is no such operation.
- An operation applies only if exactly one row matches and it still holds the text the file expects. Otherwise it is refused and the run fails.
- The dry run reads and writes nothing and is given no database key.
- The file records the date of the owner's yes and, for each operation, why.

## Acceptance tests

1. Every file in `data/fixes/` passes validation.
2. A fix without its expected text, its reason, or its facts is rejected; an unknown operation is rejected.
3. New text with an em dash or a remark to the reviewer is rejected.
4. Text is written only when exactly one row matches and holds the expected text; an edited row is refused; an applied fix reports "already".
5. A refused operation fails the run.
6. The script writes only `disclosed_metrics.notes` and `companies.status_summary`, calls only `approve_proposed_metric`, and the workflow's dry run step has no database secret.

## Added 2026-12-26: completing a quote cut at a line break

A fourth operation, `complete_mention_quote`. Some approved quotes stop mid-sentence because the model once read line-wrapped filings a line at a time; a re-read never touches a quote a person approved or a figure rests on. The operation names a quote by how it ends. The script finds the approved mention, opens the stored filing, and extends the quote to the end of its sentence in the filing's own words (`completeQuote`). The result must verify with `findQuote` like any new quote. It refuses when the quote is not found, already ends a sentence, has no sentence end within the lines a quote may span, or appears in two places with different endings.

Acceptance tests added: the Pony AI lines seen live complete correctly; completion does not stop at "U.S."; each refusal case; the write happens only after completion and verification, on a row still approved and unchanged.
