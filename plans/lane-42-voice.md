# Lane 42: the voice pass

Asked for by the owner on 2026-12-27: rewrite the site's wording with Ben Thompson as the writing coach, short and concise, because this is a data site and not a place for essays. The guide is `plans/voice.md`.

## The owner's choices

- Takeaway first on every page: the first sentence says what the data shows.
- No speaker: no "I", no "we".
- Scope: page intros and headings, deep dives and landscape, small print, reference pages.
- Ship it page by page; he reads it live and gets one before and after list at the end.

## What the owner should see

- Each public page opens with one or two sentences that state what its table shows, and they change when the data does.
- Under them, one short line on how to read the page.
- No sentence on the site speaks as "I" or "we".
- Anything he wrote himself in Admin, Site content is untouched.

## Three pull requests

**42a: the guide, the check, and the page openings.** `plans/voice.md`, `lib/voice.ts` (the mechanical rules as a checker), `lib/takeaways.ts` (first sentences computed from data), `lib/page-copy.ts` (fixed page wording in one file), and the openings of the homepage, fleet, cities, earnings, deep dives index, data and changelog pages.

**42b: deep dives, landscape and small print.** The drafts in `lib/copy-drafts.ts` for the Tesla and Zoox deep dives and the landscape page; section headings; tooltips, notes, labels and empty states. Stated facts are kept. Two drafts are out of date since the Texas series landed and are corrected.

**42c: reference pages.** The methodology draft, the data page's reading rules, changelog labels, and the subscribe wording (still hidden).

## Rules for the rewrite

- No fact is added. A sentence that carries a number keeps its number, date and source.
- A computed sentence names nobody in code: it reads the leader from the data.
- The owner's own text in `site_content` is never overwritten. Only fallback drafts change.
- No change to measures, grades, column order, or what may publish.

## Tests

`scripts/test-voice.ts`: the checker catches each rule and passes plain sentences; every string in `lib/page-copy.ts` passes by its kind; each computed sentence is pinned for the live shape and its edge cases; a grid of more than 500 inputs stays inside the budget; each page renders its computed sentence from the same data as its table.

## After

Live site check, a browser look at each changed page, and one before and after list for the owner.
