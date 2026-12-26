# Lane 15: whole sentences from line-wrapped filings

Written 2026-12-25 by the planner (Claude). Backend lane. Follows lane 11.

## Goal

The live earnings page shows half sentences from some foreign filings: "In September 2026, Baidu's autonomous ride-hailing service, Apollo Go, was selected as a". Those filings are saved with a hard break at the end of each printed line, so each line is its own passage. Lane 11 let a quote be verified across lines. It did not change what the model reads, and a write-nothing trial on 2026-12-24 (run 51744259763) showed the model still quotes one line at a time. The model should read whole sentences.

## What the owner should see

After the re-read: on `/earnings`, quotes from Baidu's, Pony AI's and WeRide's filings end where their sentences end.

## Design

- `joinWrappedLines(passages)` in `lib/extraction/text.ts`: join a passage to the next when it is at least 40 characters, does not end a sentence, and either the next starts in lower case or this one ends on a comma or a word that cannot end a sentence. The joined passage keeps its first line's id. At most `MAX_QUOTE_SPAN` lines are joined, so every quote from a joined passage still verifies with `findQuote` against the stored lines.
- Used only for the eight-company reading, before the relevance filter. The Alphabet-only reading is unchanged.
- `EXTRACTION_VERSION_ALL` 4 to 5.
- Stored documents, passage numbering and quote verification are unchanged.

## What must not change

- A quote is still verified word for word against the document as stored.
- Table rows and headings are not joined into prose.
- Speaker turns in transcripts are never joined.
- The Alphabet reading and its 162 approved mentions.

## Acceptance tests

1. The Baidu lines seen live join into whole sentences.
2. A heading, a table row, a line that ends a sentence, and a short line are not joined.
3. Never more than `MAX_QUOTE_SPAN` lines in one passage; the line after that starts a new one.
4. Transcript turns are never joined.
5. A sentence quoted from a joined passage verifies with `findQuote` against the original lines.
6. The eight-company reading joins and the Alphabet reading does not.
