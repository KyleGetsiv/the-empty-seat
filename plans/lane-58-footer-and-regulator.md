# Lane 58: the author in the footer, and a regulator paragraph that cannot go stale

Date: 2026-12-28

## The footer names who runs the site

Kyle's choice on 2026-12-28, before a preview goes to readers in the
industry: "Name in the footer". Every page now reads "By Kyle Getsiv" above
the contact link (`SITE_AUTHOR`, `lib/site.ts`). The line "independent
research project, not affiliated with any company it covers" is unchanged.

## The regulator paragraph on the landscape page

Its second paragraph gave Waymo's and Zoox's California trip counts for the
first quarter of 2026 in fixed text. The third quarter is on file. Kyle
chose "Fix the stale regulator text".

The fix follows the deep dives (lane 34): fixed text is framing only, and
counts are written from the rows. `regulatorLatest` (`lib/landscape-types.ts`)
gives the newest quarter each carrier has filed, with the filing's own count
to the last digit, one sentence per carrier. Each count links to the filing
it was read from. A carrier whose newest row names no filing gets no
sentence: a row can be typed into Admin without a source, and such a row is
never called a filing (Codex review). The sentences show under the paragraph
whether the paragraph is the draft or Kyle's own text.

Dropped from the draft with the stale counts: "Zoox's level is small and
its growth is fast" and the January to March 2026 monthly figures. They
described one quarter and nothing computes them today.

## Checks

`scripts/test-landscape-figures.ts`: the sentence in every shape (same
quarter, a carrier behind, one carrier, three, none), that the draft states
no count, and the footer line.
