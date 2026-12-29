# Lane 49: latest disclosures and latest changes on the homepage

From Grok's second review (2026-12-28). Kyle: "Yeah, get working", on the first two of the three builds proposed: the latest disclosures list and the homepage "what changed" strip. A direct download link beside the table goes with them.

## Latest disclosures

The newest figures companies have stated, each as the verified quote it was read from, with who it is about, the document's date, and a link to the document's page.

- Built from the earnings timeline the site already loads. No new query, no new fact.
- A disclosure is an approved quote from which a number was read. A statement with no number stays on the earnings pages.
- Newest document first. At most two from one document, so one long filing does not fill the list. Five in all.
- Within a document, a figure that is published on the scoreboard comes first.
- Drawn by the earnings pages' own quote component, so a row read from a financial table is still shown as a reading and not as a quotation.

## Latest changes

The five newest lines of the changelog, each with its day, and a link to the full log with how many more it holds.

- Built from the changelog read the changelog page uses. The same line component.
- When the read was capped, the oldest day may be cut short, so it is not used and no count is given.

## Download

"Download the table: CSV · JSON" under the scoreboard, straight to the two files on `/data`.

## Rules kept

- Both lists sit under the scoreboard and its notes. Neither changes the table.
- A failed read throws, like every other read on the homepage. The last good render stays up.
- The wording is in `PAGE_COPY` and passes the voice check.
- The rendered sections pass the live site check's page rules for `/`, in a test.

Not in this lane: the "how to use this" note (Kyle's voice), utilization and empty miles (the larger build), anything from Robotaxi Tracker.

## Tests

`scripts/test-home-latest.ts`; `MIN_TEST_FILES` 64.

## Tightened after the first live look (lane 49b)

Seen on the live homepage an hour after the merge:

- Two of the five disclosures were a company's total revenue and its capital expenditure. The list now holds operating figures only: fleet, cities, rides and miles, the kinds the scoreboard measures. Other stated figures stay on the document's page.
- The newest disclosure anywhere, Waymo's year-in-review of Dec 22, is a blog post and not an earnings document, so it can never be in this list. The heading said "Latest disclosures", which claimed more than the list holds. It now reads "Latest from earnings filings". A figure stated elsewhere shows under "Latest changes" when it reaches the scoreboard.
- All five changes were five of the fourteen cities Waymo's page listed as announced that day. Cities that took the same status on one day, for the same operator and from the same source, are now one line that names three and counts the rest. The changelog page still lists each.

## 49c: targets (2026-12-28)

The list showed Pony.ai's "pipeline of over 4,000 Robotaxi vehicles" beside its fleet of 2,768. A target read as a fleet. The owner chose to keep targets off the list. A quote filed as guidance is no longer an operating figure for this list; it stays on its document's page under the Guidance label. The intro line says so.
