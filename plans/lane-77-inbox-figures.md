# Lane 77: figures the inbox approval published

The owner, 2026-12-31. He cleared the review inbox in Admin before a
preview goes to a few industry readers, then asked for a deep audit.

## What the audit found

Approve, and "Approve all pending", publish a quote's number with the
quote. Fourteen figures went up in one sitting. The live site check, clean
the night before, failed with six problems (run 53030781097), all Baidu
quotes approved that day. Four of the fourteen reached the scoreboard:

- Baidu, paid rides per week, 350,000. The filing says weekly rides
  "peaking at over 350,000 in March": one peak week, not called paid.
- Baidu, miles, 242,000,000 dated to the filing: a second copy of the
  October 31 figure, without the floor mark.
- Zoox, miles, 2,000,000 (April). Amazon wrote "nearly 2 million". It took
  the place of the newer press figure of 3,000,000+.
- Tesla, cities live, 7 (July). Tesla's own "live in seven major metros".

Lower down: Baidu's May mileage is 220 million kilometers entered as miles;
its February and August rows are the fully driverless part, not the total;
a second peak week (300,000, February); Zoox's 350,000 riders published as
trips; and two cumulative trip rows that rest on "20 million." and
"22 million." shown as quotes.

## His answers (a card, 12:35pm PT)

- How they come off: "Claude withdraws them". This is the owner's yes for
  a new power on the fix route.
- Tesla's cell: "Keep Tesla's 7".
- Approve in Admin: "Yes, add the guard".

## 77a: a route that withdraws a figure published from a quote

`withdraw_earnings_figure` in `lib/data-fixes.ts`. A fix names the figure
exactly (program, measure, value, date), the UTC day the public log says it
was added, and words from a quote it rests on. `decideWithdrawFigure`
refuses unless exactly one row matches, the log's "added" entry for that
row is of the day named, and an approved earnings quote containing those
words is linked to it. A link alone is not proof of origin: approval links to a figure already on
file and adds a "Reaffirmed" line (Codex review, pull request 206). So the
row must also be what approving one of its own quotes writes: the
document's date, its source, its "6-K, Q1 2026" stated-by line and a note
that opens with the first-disclosure line (`rowIsPromotionOf`, compared
with the approve path's own `insertPayload`), and the row itself must have
been created on the day named. A figure entered by hand, read from a
regulator's file or applied by the refresh route cannot be removed here,
even after a quote cites it, and neither can anything older than the log.

The script unlinks the quotes first (the row cannot be deleted while a
quote points at it), rejecting them only where the fix says `reject`, then
deletes the one row, held to its value and date. The database's own trigger
writes "Removed" to the public changelog. This is the fix route's first
delete; the write-list test is widened with a comment.

`data/fixes/2026-12-31-withdraw-inbox-figures.json`: ten figures. Kept from
that day: Tesla's 7 (his word), WeRide's fleet 1,800, Pony.ai's fleet
1,400, Waymo's 300 million miles (plain, older, off the scoreboard; not
checked word for word).

What the owner should see after the write: Baidu back to "Not disclosed"
for paid rides and 242,000,000+ for miles; Zoox's miles back to the press
3,000,000+; ten "Removed" lines on the changelog; the site check clean.

## 77b: Approve publishes a number only when the rules pass it

The inbox report already sorts every waiting quote (`recommendMention`,
`lib/review/triage.ts`): approve, approve the quote only, reject, needs
your eye. The Admin page ignored that advice. Each figure withdrawn in 77a
had been marked for a closer look or a rejection, and Approve published it
anyway.

- `figureHold` (same file): for a quote whose approval would publish a
  number, the reason the number is held, or null when the advice is a plain
  approve (both models agreed on every point).
- One quote, `updateMention`: Approve publishes the number only with no
  hold. A held number shows an amber box on the card with the reason and a
  box, "Publish the number as well". Ticking it is the owner's deliberate
  yes for that one quote.
- "Approve all pending", `bulkApprove`: the hold always stands, and a quote
  the report would reject (a table cell, a heading, an unverified quote, a
  figure rejected before) stays waiting. A line under the button says how
  many of each.

This tightens what a click in Admin publishes. It does not change what is
published by rule with no person looking.

Also in this pull request, found in the same audit:

- The homepage's "Latest from earnings filings" showed one Pony.ai sentence
  twice, as a clause and as the full sentence. `latestDisclosures` drops a
  quote that a longer quote of the same document contains.
- `/llms.txt` described `/data` as explaining "how to read a row", a list
  removed in lane 70.

What the owner should see: in Admin, Earnings, a waiting quote whose number
the rules doubt shows the amber box. Approving it leaves the scoreboard
alone. No agent can open Admin; this is checked by tests only.
