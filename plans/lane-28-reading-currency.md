# Lane 28: a money reading records its currency

Owner's pick, 2026-12-26 ("Store currency on readings").

## Problem

Money readings are stored under `revenue_usd`, `operating_loss_usd` and `capex_usd` because the pipeline was built on Alphabet. Baidu and WeRide report in renminbi. Until 2026-12-26 their figures were displayed with a dollar sign. The display fix of that day guesses the currency from the free-text unit and from the quote. A guess is not a record.

## Goal

A money reading states its own currency, and the pages use it.

## How

- The eight-company reading's figure gains `currency`: a three-letter ISO code, or null. Optional, so every reading on file still validates. No migration: `extracted_metric` is JSON.
- The prompt's metric rule asks for it, in one added sentence. The measure names do not change.
- Extraction version 6. A version bump re-reads nothing by itself; documents read from now on carry the field.
- Display: `storedUnit` uses the stored code as the figure's unit when there is one, and otherwise falls back to the unit and the quote as today.

## What the owner should see

Nothing changes on the site today. The next Baidu or WeRide results filing shows its money figures in renminbi because the reading says so.

## Not done here

Existing Baidu and WeRide readings are not re-read. They display correctly through the fallback, and a re-read would replace reviewed mentions. The measure names keep their `_usd` suffix; renaming them would touch stored rows.

## Must not change

Quotes, verification, the publish gate, which figures may publish (no money figure is a scoreboard measure), the Alphabet-only reading (version 1).

## Check before merge

The write-nothing evaluation ("Evaluate wide extraction") on one WeRide 6-K, one Baidu 6-K and one Tesla 8-K: money figures carry CNY, CNY and USD, non-money figures carry null, and the number of mentions and verified quotes is in line with the same filings read at version 5.

## Acceptance tests (`scripts/test-methodology.ts`)

1. `storedUnit` returns the code (CNY shown as RMB) when one is stored, the unit otherwise, and ignores anything that is not a three-letter code.
2. A stored code decides the display where unit and quote say nothing, in both currencies.
3. The schema accepts a reading with no currency, a code, or null, and rejects anything else.
4. The version is 6 and the prompt carries the sentence.
