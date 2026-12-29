# Lane 54: the obvious quotes in the review inbox

Date: 2026-12-28

## Why

41 quotes were waiting in the review inbox. Until now only Kyle could decide
one, in Admin. On 2026-12-28 he said: "If there are obvious approvals and
rejections in the inbox, you can do them." This is a change to what may
publish without his review, which is on the owner-yes list in AGENTS.md. His
sentence is the yes, and this lane keeps it narrow.

## What "obvious" means here

Not an agent's opinion. The inbox report (`lib/review/triage.ts`) already
sorts every waiting quote into approve, approve the quote only, reject, and
needs your eye. The new fix operation `review_mention` works that advice out
again from the row at the moment of the write, and then:

- approves a quote only where the report says approve or approve the quote
  only, and only where approving puts no figure on the scoreboard
  (`approvalPublishesFigure`, the admin page's own test);
- rejects a quote only where the report says reject;
- refuses anything marked needs your eye, anything already decided, anything
  a published figure rests on, and any row whose opening words have changed.

It writes the quote's status and nothing else, except that an approval also
carries the mark of a decision made by rule (`auto_approved_at`). That puts
it on `/admin/auto-published`, where Kyle can see it and undo it. Where a
document has nothing left waiting it is marked reviewed, as Admin does.

## What is decided in this lane, and what is left

Eight of the 41, in `data/fixes/2026-12-28-inbox-obvious.json`: seven
approvals of Alphabet Q3 2026 quotes (four sentences describing Other Bets,
the Other Bets revenue and operating loss rows, and Waymo's $5.0 billion
term loan) and one rejection (a two-word table heading).

Seven the report also sorted are left for Kyle, because each takes a
judgment:

- Four fragments the report would reject carry a figure ("20 million.",
  "22 million.", "400 vehicles.", a Pony.ai revenue row). A rejection is
  remembered by measure and value (`wasRejected`), so rejecting the fragment
  would also hold back the same figure when a fuller quote states it.
- Two readings store the size of an increase in the Other Bets operating
  loss under the measure "operating loss".
- One sentence is about GFiber, not Waymo.

The 26 marked needs your eye are untouched.

## Checks

- `scripts/test-data-fixes.ts`: the file's rules, every branch of
  `decideMentionReview`, and the guard on what the script may write, widened
  on purpose with the reason.
- `scripts/test-triage.ts`: `approvalPublishesFigure` against the admin rule.
- Dry run from the Action, then the write, then the report again.
