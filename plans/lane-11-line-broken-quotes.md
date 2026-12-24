# Lane 11: quotes that run across line-broken paragraphs

Written 2026-12-24 by Claude (planner). Backend lane: `lib/extraction/`.

## Goal

Stop losing true quotes from filings that put each line of a sentence in its own block. Baidu, Pony AI and WeRide file in the Hong Kong format, where one sentence is three or four "paragraphs". The extraction model quotes the sentence; the check looks for it inside one paragraph and does not find it. On 2026-12-24 the re-read of 34 documents lost 34 quotes this way, including WeRide's fleet of about 4,100 vehicles.

## The rule

A quote verifies if it is word for word in one passage (today's rule, unchanged), or word for word across up to six filing paragraphs that are next to each other in the source document, joined by single spaces. Next to each other means consecutive paragraph numbers, so no text between them was skipped. The quote must start in the first paragraph and end in the last. Transcript turns are never joined.

The quote is still the document's own words in the document's own order. Nothing is paraphrased, reordered or stitched from separate places.

## What the owner should see

- More quotes and figures from Baidu, Pony AI and WeRide, in the review queue and on `/admin/auto-published`.
- Fewer "not found verbatim" entries in a document's drop log.
- No change to Alphabet's approved mentions or to any document already read, until it is read again.

## Data

`waymo_mentions.page_or_timestamp` holds the paragraph the quote starts in. The second model is given the same joined text the quote was verified in.

## Must not change

`normalizeForMatch`. Single-passage verification. Proposal approval (`lib/review`), which verifies against the stored page as a whole. The Waymo-only prompt.

## Acceptance tests

1. A sentence split across four consecutive paragraphs verifies, at the paragraph it starts in, whichever paragraph the model cited.
2. A paraphrase, a quote with a middle line left out, a quote with lines reordered, and a quote across paragraphs that are not consecutive in the source all fail.
3. Transcript turns, and filing paragraphs carrying a speaker, are never joined.
4. Seven paragraphs is too many; six verifies.
5. A quote inside one passage behaves exactly as before.
6. The gate gives the second model the joined text.

## Needs the owner's yes

Verified quotes now publish by rule, so widening what verifies is a change to what may publish without review. Asked in plain language before merge.

## What to click

After the next extraction run on a Baidu, Pony AI or WeRide release: open that document under Admin, Earnings. The drop log should list few or no "not found verbatim" quotes, and fleet figures appear in the queue or on Auto-published.
