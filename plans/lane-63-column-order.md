# Lane 63: Waymo, Tesla and Zoox in the first three columns

Date: 2026-12-29

The owner, 2026-12-29: "I want Tesla and then Zoox to be just to the right
of Waymo on the opening page scorecard. I know they may not be ahead of
Baidu or Pony or WeRide. I do not care."

A change to the column-order rule is on the owner-yes list in `AGENTS.md`.
This is that yes.

## The rule now

- `FIRST_COLUMNS` (`lib/scoreboard.ts`): Waymo, Tesla, Zoox, in that order,
  take the first columns wherever the old rule would put them. They are the
  three operators with a deep dive.
- Every other column follows by the old rule: rows led, then paid rides,
  then name.
- The order is placement and ranks no one. Bold still marks each row's
  leader. Rows led is still counted for every column. The overall leader's
  mark goes to the operator that leads the most rows, whichever column it
  sits in. Today that is Waymo, so nothing about the mark changes.

## Where it shows

Everything built by `buildScoreboard`: the homepage scoreboard and the two
data files (`/data/scoreboard.csv`, `/data/scoreboard.json`), whose columns
follow the homepage's. The fleet page, the landscape table and the
takeaway sentences do not read column order and are unchanged.

## Wording

- The methodology draft's sentence on column order says the new rule.
- Methodology version 1.5 records it under "Rule changes".
- `AGENTS.md`, Data principles, Scoreboard: the sentence on the left column
  is replaced with the new rule and its date.

## What the owner should see

Homepage: columns read Waymo, Tesla, Zoox, then the other three in the
order the rule gives them. Bold cells are where they were.

## Tests

`scripts/test-scoreboard.ts`: a new test with the six real slugs. The
three come first in the owner's order; counts and bold cells do not move;
the leader's mark follows rows led into a later column; an absent first
column leaves no gap; with none present the rule alone decides. The ten
existing tests use made-up slugs and are unchanged.
