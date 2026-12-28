# Fix: source titles that are placeholders

Found 2026-12-27 while checking `/methodology/sources` and the data files. Eleven sources are listed as their publisher and a date in database form ("GCN, 2026-11-12", "Waymo, 2026-12-22") where the page's own headline belongs. The same text is the `source_title` in the data files and the title in every citation of those sources.

## Goal

Each of those sources is listed under its real headline. Nothing else about a source changes.

## What the owner should see

On `/methodology/sources`, in `/data/scoreboard.json` and in "Cite" blocks: headlines in place of "Publisher, date" for ten sources.

## Needs the owner's yes

Given. The owner approved this on 2026-12-27: the project handoff lists "real titles for the sources that read Publisher, date; needs a `set_source_title` op" under work he approved. It widens what the data fix route (`apply-data-fixes.yml`) may write by one thing, the title a source is listed under, and each earlier widening of that route was likewise his decision.

It cannot change a source's address, publisher or date, which source a figure cites, or any figure.

## How

- A new fix operation, `set_source_title`: names the source by its address and by the exact title expected on file, and gives the new title. If the title on file is anything else, nothing is written for that source and the run fails.
- `data/fixes/2026-12-27-source-titles.json`: ten titles. Each was read from the page itself on 2026-12-27. Where a source is a wire release carried by another site, or a filing exhibit, the words in brackets from the old title are kept.
- One is left alone: the Drive Tesla Canada article of 2026-10-21 could not be opened, so its headline was not read. It keeps its placeholder until someone can read it. A headline is not guessed from an address.

## Must not change

No figure, date, tier or citation. No source row is added or removed.

## Acceptance tests

`scripts/test-data-fixes.ts`:
1. The operation's rules: an https address, the whole old title, a new title of 8 to 300 characters that is not a placeholder (no date in database form), no em dash, no note to a reviewer. It needs no program; every other fix still does.
2. The decision: written only over the expected title, on every row at that address; already done is reported and skipped; a title someone has edited since is refused; an exact match, not a substring.
3. The script's branch updates `title` and nothing else, only while the row still holds the old title; no other code in the script edits or removes a source.
4. The file: ten operations, all titles, no source twice, every old title a placeholder, no new title one; the unread source is named in the note and absent from the fixes.

## After merge

Dry run the workflow on the file, then run it with write on. Check `/methodology/sources` after the next hourly rebuild.
