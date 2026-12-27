# Lane 32: simpler scoreboard cells

Asked for by the owner on 2026-12-27, with a screenshot of the homepage table: "simplify all of the text below the highlighted number". His answers to the four questions that followed:

- Labels: **mark press only.** No label on a company figure. A figure that is not the company's keeps one small word.
- Under the number: **the date only.** The date is the link to the source. A floor is written 7,000+, a rounded figure ~2,000,000. The sentences move to a tap.
- Stale figures: **keep, shorter.** No extra line; the date carries the mark.
- Footer: "Not ranked yet: Uber premium robotaxi (Nuro + Lucid), Motional, Avride, May Mobility."
- Tesla's fleet cell gets a partial figure under "Not disclosed". That needs a stored, sourced row and is a separate lane.

This changes how a scoreboard figure is labeled, which is on the owner-yes list. The owner asked for it.

## The rule this must still meet

`AGENTS.md`: a published number has a source, a date and a tier, and a comparison that mixes tiers carries a visible label. After this lane every figure still shows its date, links its source, and a figure that is not company-disclosed still shows its tier as a word in the cell. A company figure shows no tier word: on this table "no word" means the company said it, and the sentence above the table says so.

## How

`CellBody` gains `compact`. The scoreboard passes it; the operator profile does not, and keeps every sentence.

A compact cell is two lines:

1. The number: `~` before it when the reviewed note says the source rounded, `+` after it when the note says it is a floor (`figureBound`, read from the note's own "A floor:" and "Approximate:" openings, which the refresh route writes). Tapping or hovering the number opens what used to be printed: what kind of evidence it is, what the date means, the reviewed note, the scope or supervision note, and the stale sentence.
2. The date, as a link to the source. Then "· press" (or regulator, community) when the figure is not the company's, and "· old" when it is more than 100 days old.

The line under a cell that is its own fact ("Testing in 2 more") stays.

The paragraph above the table loses its account of "as of" and "recorded", which no longer appear, and gains one sentence on reading a cell.

The live site check: a figure cell is now recognized with `~` or `+` (otherwise the check for an unsourced figure would silently skip those cells), and the stale count reads the new mark.

## What the owner should see

`/`: each cell is a number and a date. Tesla's cities cell reads "8 / Nov 9, 2026 · press". Baidu's reads "28 / Aug 18, 2026 · old". Waymo's fleet reads "7,000+". The line under the table is the short one.

## Must not change

Values, order, bolding, the leader column, "Not disclosed", "Withheld", the disclosure counts, the operator profile's cells.

## Acceptance tests

`scripts/test-scoreboard-cells.ts`, rendering `CellBody`:
1. Compact company figure: the number, the date as a link to the source, and none of "Company", "as of", "source", the caveat sentence.
2. Compact press figure shows "press"; community shows "community"; regulator shows "regulator".
3. A floor renders `7,000+`, an approximation `~2,000,000`, both `~300+` never (a note cannot be both; floor wins), no note renders the bare number.
4. A stale compact cell shows "old" and not "May be out of date".
5. Without `compact` the cell is as before (the profile).
6. A compact figure with no source URL shows the date as text; the site check's unsourced-figure rule flags it.
7. `unsourcedFigures` treats "7,000+" and "~2,000,000" cells as figures.
8. The footer sentence is the short one.
