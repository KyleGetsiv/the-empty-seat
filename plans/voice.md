# Voice

Adopted 2026-12-27 by the owner. Coach: Ben Thompson (Stratechery), from five pieces the owner supplied: "Aggregation Theory", "Amazon Just Walk Out, Waymo Raises $2.25 Billion", "Taking Waymo, Uber and Waymo", "The Agentic Web and Original Sin", "The Benefits of Bubbles".

This site is data. It takes his habits of mind and leaves his length. A page here is a few sentences around a table, and the sentences exist to make the table easier to read.

## The owner's choices (2026-12-27)

- **Takeaway first**, on every page. The first sentence says what the data shows.
- **No speaker.** No "I", no "we". The site states facts and says plainly what it does not know.
- Scope: page intros and headings, the deep dives and landscape, the small print, the reference pages.
- Text the owner wrote himself in Admin is never overwritten. The site shows his text when it exists; this pass changes the fallback drafts.

## Seven rules

1. **The point comes first.** Thompson opens with the claim or the news and supports it afterwards. Here, the first sentence of a page says what its data shows: who leads, how many, since when. That sentence is computed from the data (`lib/takeaways.ts`), so it is true by construction and changes when a figure does. A page whose subject is a rule (methodology, data) opens with the rule.
2. **A number travels with its yardstick.** He never leaves a figure alone: a deal size comes with the revenue it should be compared to. Here every number is next to its date, who stated it, and the thing to compare it with (the leader, the period before, the total).
3. **One name per thing.** He names an idea once and uses the same word every time after. Here: *disclosed*, *not disclosed*, *withheld*, *authorized*, *company*, *regulator*, *press*, *community*, *as of*, *recorded*. No synonyms for variety.
4. **The same frame for each operator.** His comparisons repeat one sentence shape per company so the eye can run down them. Lines about operators use one shape per page.
5. **One consequence, then stop.** He ties a fact to what it means in a clause. A section gets at most one such sentence. The rest of the argument is the table.
6. **Say what is not known, flatly.** He writes that he was wrong, or that he does not know, in those words. Here: "Not disclosed." "Not verified." "No source on file." No hedge words around a fact.
7. **Short, in plain words.** Concrete nouns (cars, cities, filings), common verbs. Budgets below.

## Budgets

| Where | Limit |
|---|---|
| A page's first sentences (the takeaway) | 3 sentences, 40 words |
| The line under them, and any other short page wording | 3 sentences, 40 words |
| Any sentence in site copy | 28 words |
| Page heading | 6 words |
| Search description | 160 characters |

Long reference text (the methodology body, the deep dive notes) is held to the sentence limit and the word rules, with no limit on its length. Shorter is still better.

## Left out on purpose

- **His length, his history tours, his first person.** This is a scoreboard.
- **The reversal.** "It was not X, it was Y" is his signature move and the owner's standing dislike. Say Y. A negation that prevents a misreading stays ("authorized, not in service"): that is a label doing its job.
- **Em dashes**, which he uses constantly and this site never does.
- **Questions to the reader**, asides in brackets, and adverbs that only add emphasis.

## Words

Not used in site copy: very, really, simply, actually, indeed, of course, in fact, arguably, somewhat, quite, perhaps, might, robust, leverage, journey, delve, unlock, "it is worth noting", "needless to say", "not only", "not just".

"May" is used only for permission ("may carry passengers") and the month.

## What holds this

`lib/voice.ts` is the checker and `scripts/test-voice.ts` runs it over every string in `lib/page-copy.ts` and the sentences `lib/takeaways.ts` produces across a grid of inputs. The drafts in `lib/copy-drafts.ts` join the check in the pull request that rewrites them (lane 42b). It fails on: a speaker, a listed word, a reversal, an em dash, a question, a sentence over the limit, an introduction over its budget. It cannot judge whether a sentence is good. It keeps the mechanical rules from eroding.

## Where the words live

- `lib/takeaways.ts`: sentences computed from data.
- `lib/page-copy.ts`: fixed wording for page introductions, headings and search descriptions.
- `lib/copy-drafts.ts`: the longer drafts the owner can replace in Admin, Site content.
- Wording inside a component stays there when it is one label or one tooltip. When it is a sentence a reader would quote, it moves to one of the files above.

## No section explains its neighbor (the owner, 2026-12-29)

No section or paragraph exists to explain the figure, table or map beside
it. So many data points carry a source that a "how to read it" block adds
little. A caveat a reader needs stays as small print under the thing it
qualifies, one to three short sentences. Spec: `plans/lane-70-trim-explanations.md`.

